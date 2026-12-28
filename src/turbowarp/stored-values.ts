import type {FixedHostCommitRequest, FixedInputDeclaration, FixedInputEditorHost, FixedInputStore} from '../fixed-input-types.js';
import type {EditorRegistry} from '../registry.js';
import type {BlockReference, LiteralValue} from '../types.js';
import type {Identify, NativeBlock, NativeScratchBlocks, NativeVM, NativeWorkspace} from './native-types.js';
import {BlockEditorConflictError} from '../index.js';
import {captureFixedInputDeclaration, captureFixedSnapshot, sameFixedSnapshot} from '../fixed-input-snapshot.js';
import {validateFixedBranchChanges} from '../fixed-input-branches.js';
import {snapshotJson} from '../schema-json.js';
import {isLiteral} from '../data.js';

interface StoredPortOptions {
    fields: FixedInputEditorHost;
    ScratchBlocks: NativeScratchBlocks;
    workspace: NativeWorkspace;
    vm: NativeVM;
    registry: EditorRegistry;
    identify: Identify;
    getState(): {disposed: boolean; revision: number; generation: number};
    begin(): void;
    finish(succeeded: boolean): void;
    subscribeScope(listener: () => void): () => void;
}
// The parts of Blockly that only making a block again needs.
type Blockly = any;

const childrenOf = (element: Element, name: string) =>
    Array.from(element.children).filter(child => child.localName.toLowerCase() === name);

/**
 * Take the comment off a block, to put it on the one made in its place. As edits of their own here, undo and
 * redo bring it back: Blockly's record of a deleted block leaves its comment out.
 */
const takeComment = ({comment}: Blockly) => {
    if (!comment || typeof comment !== 'object') return () => {};
    const {id} = comment;
    const text = comment.getText();
    const minimized = comment.isMinimized();
    const {x, y} = comment.getXY();
    const {width, height} = comment.getHeightWidth();
    comment.dispose();
    return (block: Blockly) => {
        // Redoing the creation of a comment leaves its text out, so the text is a change after it.
        block.setCommentText('', id, x, y, minimized);
        block.comment.setText(text);
        block.comment.setSize(width, height);
    };
};

/**
 * Fixed inputs whose values a dynamic block keeps in its own `mutation.blockInfo`, not in fields.
 *
 * Blockly takes the shape of such a block only once, so saving makes the block again: the script under
 * it, its comment, its place and its ID stay, and one undo takes everything back. Blocks with a field for
 * every value go on to the ordinary port.
 */
export default function createStoredValuesPort({fields, ScratchBlocks, workspace, vm, registry, identify, getState,
    begin, finish, subscribeScope}: StoredPortOptions): FixedInputEditorHost {
    const blockly = ScratchBlocks as Blockly;
    let saving = false;
    const storeOf = (reference: BlockReference) => {
        const block = workspace.getBlockById(reference.blockId);
        return block ? registry.resolveStore?.(block.type) : undefined;
    };

    const inspect = (reference: BlockReference, supplied: FixedInputDeclaration | undefined, store: FixedInputStore) => {
        const state = getState();
        const target = vm.editingTarget;
        if (state.disposed || !target || target.id !== reference.targetId || workspace.isFlyout ||
            workspace.options.readOnly || workspace.isDragging?.()) return null;
        const block = workspace.getBlockById(reference.blockId);
        const declaration = block && registry.resolveFixed(block.type);
        // Only a block at the top of a script can be made again without touching what it is plugged into.
        if (!block || !declaration || block.isInFlyout || block.isShadow() || !block.isEditable() || block.getParent() ||
            !supplied || JSON.stringify(captureFixedInputDeclaration(supplied)) !==
                JSON.stringify(captureFixedInputDeclaration(declaration))) return null;
        const vmBlock = target.blocks.getBlock(block.id);
        const next = block.nextConnection?.targetBlock();
        if (!vmBlock || vmBlock.opcode !== block.type || vmBlock.parent || (next?.id ?? null) !== (vmBlock.next || null)) return null;
        let blockInfo;
        let values: Record<string, LiteralValue> | null;
        try {
            // What Blockly draws and what the VM runs are two copies: do not open while they differ.
            const drawn = JSON.parse((block as Blockly).mutationToDom().getAttribute('blockInfo'));
            blockInfo = snapshotJson((vmBlock.mutation as {blockInfo?: unknown} | undefined)?.blockInfo);
            if (JSON.stringify(snapshotJson(drawn)) !== JSON.stringify(blockInfo)) return null;
            values = store.read(blockInfo as never);
        } catch {
            return null;
        }
        if (!values) return null;
        const arguments_ = Object.create(null);
        const inputs = Object.create(null);
        for (const [role, names] of [['editable', declaration.editableArguments], ['readonly', declaration.readOnlyArguments]] as const) {
            for (const name of names) {
                const value = Object.hasOwn(values, name) ? values[name] : undefined;
                if (!isLiteral(value)) return null;
                arguments_[name] = {kind: 'literal', value};
                inputs[name] = {role, source: 'field', identity: `${identify(vmBlock)}:${name}`,
                    field: {blockId: block.id, name, type: 'stored'}};
            }
        }
        const snapshot = captureFixedSnapshot({targetId: target.id, blockId: block.id, opcode: block.type,
            revision: JSON.stringify([state.revision, identify(target), identify(block), identify(vmBlock), identify(declaration), blockInfo]),
            arguments: arguments_, fixedContext: {contractId: declaration.contractId, contractRevision: declaration.contractRevision,
                generation: String(state.generation), readOnlyArguments: declaration.readOnlyArguments,
                dependencies: declaration.dependencies, inputs}}, reference, declaration);
        return {snapshot, declaration, block, target, blockInfo, values, generation: state.generation};
    };

    /** The XML of the block with other stored values, and the shadows that belong to them. */
    const rewrite = (xml: Element, written: ReturnType<FixedInputStore['write']>) => {
        const document = xml.ownerDocument;
        const mutation = (blockInfo: unknown) => {
            const element = document.createElement('mutation');
            element.setAttribute('blockInfo', JSON.stringify(snapshotJson(blockInfo)));
            return element;
        };
        const old = new Map(childrenOf(xml, 'value').map(value => [value.getAttribute('name'), childrenOf(value, 'shadow')[0]]));
        for (const name of ['mutation', 'value', 'next', 'comment']) for (const child of childrenOf(xml, name)) child.remove();
        xml.prepend(mutation(written.blockInfo));
        for (const {input, opcode, blockInfo} of written.shadows) {
            const value = document.createElement('value');
            value.setAttribute('name', input);
            const made = document.createElement('shadow');
            made.setAttribute('type', opcode);
            made.append(mutation(blockInfo));
            const kept = old.get(input);
            // The same shadow keeps its ID.
            const same = kept?.getAttribute('type') === opcode && childrenOf(kept, 'mutation')[0]?.getAttribute('blockInfo') ===
                childrenOf(made, 'mutation')[0]!.getAttribute('blockInfo');
            value.append(same ? kept.cloneNode(true) : made);
            xml.append(value);
        }
        return xml;
    };

    /** The blocks of the script under `block` that take on another shape with it. */
    const followers = (block: Blockly, {follow}: ReturnType<FixedInputStore['write']>): {id: string; xml: Element}[] => {
        const first = block.nextConnection?.targetBlock();
        if (!first || !follow) return [];
        return first.getDescendants(false).flatMap((item: Blockly) => {
            const text = item.isShadow() ? null : item.mutationToDom?.()?.getAttribute('blockInfo');
            if (!text || item.inputList.some(({connection}: Blockly) => connection)) return [];
            const blockInfo = follow(item.type, JSON.parse(text));
            if (!blockInfo || JSON.stringify(snapshotJson(blockInfo)) === text) return [];
            return [{id: item.id, xml: rewrite(blockly.Xml.blockToDom(item), {blockInfo, shadows: []})}];
        });
    };

    const commit = (request: FixedHostCommitRequest, store: FixedInputStore) => {
        const {signal} = request;
        const conflict = (): never => { throw new BlockEditorConflictError(); };
        const expected = captureFixedSnapshot(request.expected);
        const current = inspect(expected, registry.resolveFixed(expected.opcode), store) ?? conflict();
        if (signal.aborted || !sameFixedSnapshot(expected, current.snapshot)) conflict();
        const {declaration} = current;
        const changes = request.changes.map(({argument, value}) => ({argument, value}));
        if (new Set(changes.map(({argument}) => argument)).size !== changes.length ||
            changes.some(({argument, value}) => !declaration.editableArguments.includes(argument) || !isLiteral(value))) {
            throw new TypeError('Only distinct editable stored values may be changed.');
        }
        if (validateFixedBranchChanges(declaration, expected, changes).length) {
            throw new TypeError('Fixed branch changes require a valid canonical branch policy.');
        }
        const changed = changes.filter(({argument, value}) => !Object.is(value, current.values[argument]));
        if (!changed.length) return;
        const written = store.write(current.blockInfo as never,
            {...current.values, ...Object.fromEntries(changed.map(({argument, value}) => [argument, value]))},
            Object.fromEntries(request.changes.flatMap(({argument, renames}) => renames ? [[argument, renames]] : [])));
        const {Events, Xml} = blockly;
        if (!Events.isEnabled() || !Events.recordUndo || Events.getGroup()) {
            throw new Error('The workspace is busy or its undo API is unsupported.');
        }
        const block: Blockly = current.block;
        const xml = rewrite(Xml.blockToDom(block), written);
        const following = followers(block, written);
        // Try it out of sight first: a shape that cannot be made must not cost the user the block.
        const trial = new blockly.Workspace();
        Events.disable();
        try {
            for (const item of [xml, ...following.map(follower => follower.xml)]) Xml.domToBlock(item.cloneNode(true), trial);
        } finally {
            try { trial.dispose(); } finally { Events.enable(); }
        }
        // The callbacks above are the extension's: check that the block is still the one that was read.
        const latest = inspect(expected, declaration, store);
        if (signal.aborted || !latest || !sameFixedSnapshot(expected, latest.snapshot)) conflict();

        // Whatever is still to be sent came before this save.
        Events.fireNow_();
        saving = true;
        begin();
        Events.setGroup(true);
        try {
            const {x, y} = block.getRelativeToSurfaceXY();
            const next = block.nextConnection?.targetBlock();
            next?.unplug(false);
            for (const {connection} of block.inputList) {
                const plugged = connection?.targetBlock();
                // Not one of the block's own shadows, so it is the user's: leave it on the workspace.
                if (plugged && !plugged.isShadow()) plugged.unplug(false);
            }
            const putComment = takeComment(block);
            block.dispose(false);
            const made = Xml.domToBlock(xml, workspace);
            made.moveBy(x, y);
            if (next) made.nextConnection.connect(next.previousConnection);
            putComment(made);
            for (const {id, xml: follower} of following) {
                const old = workspace.getBlockById(id) as Blockly;
                const parent = old.outputConnection?.targetConnection;
                if (!parent) continue;
                const putBack = takeComment(old);
                // What the block covers stays covered: do not let it show up in between.
                const covered = parent.getShadowDom();
                parent.setShadowDom(null);
                old.dispose(false);
                const again = Xml.domToBlock(follower, workspace);
                parent.connect(again.outputConnection);
                parent.setShadowDom(covered);
                putBack(again);
            }
            // The VM and the undo history have the change before the save resolves.
            Events.fireNow_();
        } finally {
            Events.setGroup(false);
            finish(true);
            saving = false;
        }
    };

    return Object.freeze<FixedInputEditorHost>({
        capability: fields.capability,
        readBlock: (reference, declaration) => {
            const store = storeOf(reference);
            return store ? inspect(reference, declaration, store)?.snapshot ?? null : fields.readBlock(reference, declaration);
        },
        commit: request => {
            const store = storeOf(request.expected);
            return store ? commit(request, store) : fields.commit(request);
        },
        subscribeInvalidation: (reference, declaration, listener) => {
            const store = storeOf(reference);
            if (!store) return fields.subscribeInvalidation!(reference, declaration, listener);
            const captured = inspect(reference, declaration, store);
            if (!captured) {
                listener(new BlockEditorConflictError());
                return () => {};
            }
            let active = true;
            const unsubscribe = subscribeScope(() => {
                const state = getState();
                if (!active || saving || (!state.disposed && state.generation === captured.generation &&
                    vm.editingTarget === captured.target &&
                    (workspace.getBlockById(reference.blockId) as NativeBlock | null) === captured.block &&
                    registry.resolveFixed(captured.snapshot.opcode) === captured.declaration)) return;
                active = false;
                listener(new BlockEditorConflictError());
            });
            return () => { active = false; unsubscribe(); };
        }
    });
}
