// A block that keeps its values in its own mutation, as a dynamic block does: its label and inputs are made
// from them once. The runtime has no factory for dynamic blocks (that is the GUI's), so this has a small one.
export const id = 'storedfixture';
const opcodes = {hat: `${id}_hat`, name: `${id}_name`, step: `${id}_step`};
const icon = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><path fill="white" d="M5 5h30v30H5z"/></svg>')}`;

// `broken` makes a label that Blockly refuses, to see that nothing is lost.
const infoOf = ({TITLE, NAMES}: any) => ({text: TITLE === 'broken' ? '%9' : `on ${TITLE}`, names: String(NAMES).split(',').filter(Boolean), stored: {TITLE, NAMES}});
const write = (_old: unknown, values: any) => {
    if (values.TITLE === 'unwritable') throw new Error('write failed');
    const blockInfo = infoOf(values);
    // A name in the script is written as the title says.
    const follow = (opcode: string, own: any) => opcode === opcodes.name ? {text: own.text, title: values.TITLE} : null;
    return {blockInfo, follow, shadows: blockInfo.names.map((text, index) => ({
        input: `ARG${index + 1}`, opcode: opcodes.name, blockInfo: {text}}))};
};

export const register = (Scratch: any) => {
    const canonical = {repository: 'turbowarp-extension-data-editor', path: 'test/runtime/stored-fixture.ts'};
    const text = (argument: string) => ({argument, control: {kind: 'text'}, read: value => value, encode: value => value,
        validateCandidate: () => [], schemaBundle: {
            identity: {ownerId: id, contractId: `${id}.hat`, revision: '1', variantId: argument}, dialect: 'draft-07',
            root: {retrievalUri: `https://fixture.invalid/${argument}`, document: {type: 'string'},
                artifact: {role: 'canonical-schema', source: canonical}}, resources: [],
            provenance: {canonicalSources: [canonical], generatedFiles: [], referenceSchemas: [], generationSources: []}}});
    Scratch.gui.blockEditors.registerFixedInputEditor({apiVersion: 1, extensionId: id, editorId: 'hat', opcodes: [opcodes.hat],
        contractId: `${id}.hat`, contractRevision: '1', bindings: [text('TITLE'), text('NAMES')],
        store: {read: (blockInfo: any) => blockInfo?.stored ?? null, write},
        validationContext: () => ({consumerId: id, nowMs: 0, settings: null})});
    Scratch.extensions.register(new class {
        getInfo () {
            return {id, name: 'Stored values fixture', blocks: [
                {opcode: 'hat', blockType: Scratch.BlockType.HAT, isEdgeActivated: false, text: 'hat'},
                {opcode: 'name', blockType: Scratch.BlockType.REPORTER, text: 'name'},
                {opcode: 'step', blockType: Scratch.BlockType.COMMAND, text: 'step [VALUE]',
                    arguments: {VALUE: {type: Scratch.ArgumentType.STRING, defaultValue: 'covered'}}}]};
        }
        hat () {return true;}
        name () {return '';}
        step () {}
    }());
    const Blockly = (globalThis as any).Blockly;
    const dynamic = (shape: (block: any) => void) => ({
        init () {this.blockInfoText = '{}';},
        mutationToDom () {
            const element = document.createElement('mutation');
            element.setAttribute('blockInfo', this.blockInfoText);
            return element;
        },
        domToMutation (element: Element) {
            if (this.blockInfoText !== '{}') throw new Error('Attempted to update block info twice');
            this.blockInfoText = element.getAttribute('blockInfo');
            const {text: label, names = []} = JSON.parse(this.blockInfoText);
            shape(this);
            const hat = this.type === opcodes.hat;
            this.interpolate_([...hat ? ['%1'] : [], label, ...names.map((_name: string, index: number) => `%${index + 2}`)].join(' '), [
                ...hat ? [{type: 'field_image', src: icon, width: 24, height: 24}] : [],
                ...names.map((_name: string, index: number) => ({type: 'input_value', name: `ARG${index + 1}`}))]);
            this.setInputsInline(true);
        }
    });
    // The runtime defines the extension's blocks once it is registered; keep these instead.
    const define = (opcode: string, definition: object) => Object.defineProperty(Blockly.Blocks, opcode,
        {get: () => definition, set: () => {}, enumerable: true, configurable: true});
    define(opcodes.hat, dynamic(block => block.setNextStatement(true)));
    define(opcodes.name, dynamic(block => block.setOutput(true)));
};

const mutation = (blockInfo: object) => ({tagName: 'mutation', children: [], blockInfo});
const block = (opcode: string, rest: object) => ({opcode, next: null, parent: null, topLevel: false, shadow: false, fields: {}, inputs: {}, ...rest});
export const projectJSON = () => ({targets: [{isStage: true, name: 'Stage', variables: {}, lists: {}, broadcasts: {},
    comments: {note: {blockId: 'hat', x: 400, y: 40, width: 200, height: 120, minimized: false, text: 'about the hat'}},
    blocks: {
        hat: block(opcodes.hat, {next: 'step', topLevel: true, x: 40, y: 60, comment: 'note',
            mutation: mutation(infoOf({TITLE: 'start', NAMES: 'a,b'})), inputs: {ARG1: [1, 'arg-a'], ARG2: [1, 'arg-b']}}),
        'arg-a': block(opcodes.name, {parent: 'hat', shadow: true, mutation: mutation({text: 'a'})}),
        'arg-b': block(opcodes.name, {parent: 'hat', shadow: true, mutation: mutation({text: 'b'})}),
        step: block(opcodes.step, {parent: 'hat', inputs: {VALUE: [3, 'used', [10, 'covered']]}}),
        used: block(opcodes.name, {parent: 'step', mutation: mutation({text: 'a', title: 'start'})})
    },
    currentCostume: 0, costumes: [], sounds: [], volume: 100, tempo: 60}],
    monitors: [], extensions: [id], meta: {semver: '3.0.0', agent: 'stored-values-fixture'}});
