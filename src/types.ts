import type {ValidationIssue} from './schema-types.js';
export type {ValidationIssue} from './schema-types.js';
import type {DescendantEditorHost} from './descendant-types.js';
import type {FixedInputEditorHost, FixedInputViewDescription} from './fixed-input-types.js';

export const EDITOR_API_VERSION = 1 as const;

export type LiteralValue = string | number | boolean;
export type JsonValue = null | LiteralValue | JsonObject | JsonValue[];
export interface JsonObject {
  [key: string]: JsonValue;
}

export interface BlockReference {
  readonly targetId: string;
  readonly blockId: string;
}

export type ArgumentSlot =
  | {readonly kind: 'literal'; readonly value: LiteralValue}
  | {readonly kind: 'reporter'};

export interface BlockSnapshot extends BlockReference {
  readonly opcode: string;
  /** An opaque host token that changes when identity, editability or relevant data changes. */
  readonly revision: string;
  readonly arguments: Readonly<Record<string, ArgumentSlot>>;
  /**
   * Each input's value when the block is placed from the palette, read by the host from the
   * extension's block definition. Absent when the host cannot tell.
   */
  readonly defaults?: Readonly<Record<string, LiteralValue>>;
  /**
   * The read-only arguments the editor declared in `contextArguments`. A menu's value is its stored
   * value, as a string. Absent when none are declared or the host does not support them.
   */
  readonly contextArguments?: Readonly<Record<string, ArgumentSlot>>;
}

/** Old and new names. Each old name occurs once; names may be exchanged. */
export type Renames = readonly (readonly [from: string, to: string])[];

export interface LiteralArgumentChange {
  readonly argument: string;
  readonly value: LiteralValue;
  /** For a JSON Schema edited where names are followed: the properties that were renamed. Absent when unknown. */
  readonly renames?: Renames;
}

export interface CommitRequest {
  readonly expected: BlockSnapshot;
  readonly changes: readonly LiteralArgumentChange[];
}

export interface BlockEditorHost {
  /** Optional fixed-field capability; legacy hosts do not need this port. */
  readonly fixedInputs?: FixedInputEditorHost;
  /** Optional additional capability; the single-block contract remains unchanged. */
  readonly descendants?: DescendantEditorHost;
  /** Return null for missing, inactive or non-editable blocks. Never evaluate reporters. */
  readBlock(reference: BlockReference): BlockSnapshot | null;
  /**
   * Compare expected again at the actual write boundary, validate all changes, then
   * commit atomically with one undo step. On rejection, restore data and history.
   * Resolving means the full commit succeeded. A rejected promise must mean no change.
   */
  commit(request: CommitRequest): void | Promise<void>;
}

export type SessionStatus = 'editing' | 'saving' | 'saved' | 'cancelled' | 'disposed';

export interface SessionState {
  readonly status: SessionStatus;
  readonly canSave: boolean;
  readonly issues: readonly ValidationIssue[];
  readonly error: unknown;
  /**
   * Fixed input editors whose host reports the inputs' defaults: `save` while every input still
   * holds its default, `update` otherwise. Absent when the host cannot tell.
   */
  readonly saveMode?: 'save' | 'update';
  /** True when saving would write nothing. With `update`, Save is disabled until something changes. */
  readonly unchanged?: boolean;
}

export interface EditorViewContext {
  getSnapshot?(): BlockSnapshot;
  getDraft(): JsonObject;
  /** Fixed views obtain only safe presentation data, never live host objects. */
  getFixedInputView?(): FixedInputViewDescription | undefined;
  /**
   * Run the save-time fixed check (encode, schema and owner validateCandidate) on the current draft.
   * Unlike getFixedInputView, this calls owner callbacks, so views call it per edit, not per render.
   */
  checkFixedInput?(): readonly ValidationIssue[] | undefined;
  /** Updates are rejected after this view unmounts, even when its session stays open. */
  setDraft(draft: JsonObject): void;
  /** Report live UI validation; save() always independently validates again. */
  setValidationIssues(issues: readonly ValidationIssue[]): void;
  getState(): SessionState;
  /** The session releases view subscriptions on unmount, including failed mounts. */
  subscribe(listener: () => void): () => void;
}

export interface EditorDescriptor {
  readonly apiVersion: typeof EDITOR_API_VERSION;
  readonly extensionId: string;
  readonly editorId: string;
  readonly opcodes: readonly string[];
  readonly editableArguments: readonly string[];
  /**
   * Other arguments of the block the editor reads but never writes, such as the name that decides
   * what an edited value means. A reporter in one of them does not stop the editor from opening.
   */
  readonly contextArguments?: readonly string[];
}

/** Optional presentation companion. It shares the draft and lifetime of the existing form. */
/** What the dialog is showing: in a hierarchy, the node the reader selected in the tree. */
export interface BlockPreviewSelected {
  readonly snapshot: BlockSnapshot;
  /** The selected node's own editing context, or the dialog's when a node has no form. */
  readonly context: EditorViewContext;
  /** How deep the node sits under the opened block; 0 is the opened block itself. */
  readonly depth: number;
}
export interface BlockPreviewSelection {
  get(): BlockPreviewSelected;
  subscribe(listener: () => void): () => void;
}
export interface BlockPreviewDefinition {
  readonly extensionId: string;
  readonly opcodes: readonly string[];
  /**
   * `selection` follows the tree in a hierarchy, where one pane serves the whole dialog. A
   * preview that ignores it keeps showing the block the dialog was opened on.
   */
  mount(
    container: HTMLElement,
    context: EditorViewContext,
    snapshot: BlockSnapshot,
    selection?: BlockPreviewSelection
  ): () => void;
  hover?(anchor: HTMLElement | SVGElement, snapshot: BlockSnapshot): () => void;
}

export interface EditorDefinition extends EditorDescriptor {
  read(snapshot: BlockSnapshot): JsonObject;
  validate(
    draft: JsonObject,
    snapshot: BlockSnapshot
  ): readonly ValidationIssue[] | Promise<readonly ValidationIssue[]>;
  createPatch(draft: JsonObject, snapshot: BlockSnapshot): readonly LiteralArgumentChange[];
  /** Only mount the body. The host owns the modal, title, footer and focus handling. */
  mount?(container: HTMLElement, context: EditorViewContext): () => void;
}

export type SaveResult =
  | {readonly status: 'saved'; readonly changed: boolean}
  | {readonly status: 'invalid'; readonly issues: readonly ValidationIssue[]}
  | {readonly status: 'conflict'; readonly error: BlockEditorConflictError}
  | {readonly status: 'failed'; readonly error: unknown}
  | {readonly status: 'busy' | 'closed'};

export class BlockEditorConflictError extends Error {
  constructor(message = 'The block changed or is no longer editable.') {
    super(message);
    this.name = 'BlockEditorConflictError';
  }
}
