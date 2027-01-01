import {startRegistration, type Registration} from './block-editor-registration.js';
import {parseFixedNumberInput} from './fixed-input-schema.js';
import type {FixedInputBinding, FixedInputEditorOptions} from './fixed-input-editor.js';
import type {FixedBlockSnapshot} from './fixed-input-types.js';
import type {SchemaBundle} from './schema-types.js';
import type {LiteralValue} from './types.js';

/** One input of `schemas/block-editor-fixed-inputs.schema.json`: a number, or a closed list of strings. */
export interface FixedInputOwnerSchema {
  readonly type: string;
  readonly enum?: readonly (string | number)[];
  readonly minimum?: number;
  readonly maximum?: number;
  readonly exclusiveMinimum?: number;
}
export interface FixedInputOwner {
  readonly extensionId: string;
  readonly repository: string;
  /** The canonical schema document of the extension: `$defs[opcode].properties[argument]`. */
  readonly schemas: {
    readonly $id: string;
    readonly $defs: Readonly<Record<string, {readonly properties: Readonly<Record<string, FixedInputOwnerSchema>>}>>;
  };
  /** Shows a saved spelling as one of the choices. It never changes what is saved. */
  readonly projectChoice?: (opcode: string, argument: string, value: string) => string;
  /** A rule the schema cannot state. Called only with a candidate the schema accepts. */
  readonly validate?: (opcode: string, argument: string, candidate: LiteralValue, snapshot: FixedBlockSnapshot) => boolean;
}
export interface FixedInputOwnerEditors {
  readonly options: () => readonly FixedInputEditorOptions[];
  /**
   * Registers the editors of the visible blocks, whose opcodes have no extension ID. Returns
   * `undefined` when the GUI has no fixed-input editors. The returned dispose is final.
   */
  readonly register: (scratch: unknown, runtime: unknown, visibleBlocks: readonly unknown[]) => (() => void) | undefined;
}

const revision = 'fixed-inputs-v1';
const schemaPath = 'schemas/block-editor-fixed-inputs.schema.json';

const isNumeric = (schema: FixedInputOwnerSchema): boolean => schema.type === 'number' || schema.type === 'integer';

/** Saved spellings such as `001` are projections only. A blank or nonfinite field stays readonly. */
function readNumber(value: LiteralValue): number {
  if ((typeof value !== 'string' && typeof value !== 'number') ||
      (typeof value === 'string' && value.trim() === '')) throw new TypeError('Invalid numeric projection.');
  const number = Number(value);
  if (!Number.isFinite(number)) throw new TypeError('Invalid numeric projection.');
  return number;
}

function accepts(schema: FixedInputOwnerSchema, candidate: LiteralValue): boolean {
  if (!isNumeric(schema)) return typeof candidate === 'string' && schema.enum!.includes(candidate);
  let number: number;
  try {number = readNumber(candidate);} catch {return false;}
  return (schema.type !== 'integer' || Number.isInteger(number)) &&
    (schema.minimum === undefined || number >= schema.minimum) &&
    (schema.maximum === undefined || number <= schema.maximum) &&
    (schema.exclusiveMinimum === undefined || number > schema.exclusiveMinimum) &&
    (!schema.enum || schema.enum.includes(number));
}

function schemaBundle(owner: FixedInputOwner, opcode: string, argument: string, schema: FixedInputOwnerSchema): SchemaBundle {
  const {repository} = owner;
  const source = {repository, path: schemaPath, symbol: `/$defs/${opcode}/properties/${argument}`};
  return {
    identity: {ownerId: repository, contractId: `${opcode}.${argument}`, revision, variantId: 'fixed'},
    dialect: 'draft-07',
    root: {
      retrievalUri: `${owner.schemas.$id}?binding=${opcode}.${argument}`,
      document: schema as unknown as SchemaBundle['root']['document'],
      artifact: {role: 'canonical-schema', source}
    },
    resources: [],
    provenance: {
      canonicalSources: [source, {repository, path: 'src/block-definitions.json'},
        {repository, path: 'src/extension.ts', symbol: opcode}],
      generatedFiles: [], referenceSchemas: [], generationSources: []
    }
  };
}

function binding(owner: FixedInputOwner, opcode: string, argument: string, schema: FixedInputOwnerSchema): FixedInputBinding {
  const numeric = isNumeric(schema);
  const {projectChoice = (_opcode, _argument, value) => value, validate = () => true} = owner;
  return {
    argument, schemaBundle: schemaBundle(owner, opcode, argument, schema),
    control: numeric ? {kind: 'number'}
      : {kind: 'enum', choices: schema.enum!.map(value => ({value, label: String(value)}))},
    read(value) {
      if (numeric) return readNumber(value);
      if (typeof value !== 'string') throw new TypeError('Invalid string projection.');
      return projectChoice(opcode, argument, value);
    },
    encode(value) {
      if (numeric) {
        const parsed = parseFixedNumberInput(value);
        if (parsed.kind !== 'valid') throw new TypeError('Invalid new number.');
        return parsed.token;
      }
      if (typeof value !== 'string' || !schema.enum!.includes(value)) throw new TypeError('Invalid new enum value.');
      return value;
    },
    validateCandidate(candidate, _context, snapshot) {
      return accepts(schema, candidate) && validate(opcode, argument, candidate, snapshot) ? []
        : [{path: argument, message: 'Check this value before saving.'}];
    }
  };
}

interface RegistrationHost {
  readonly gui?: {readonly blockEditors?: unknown};
  readonly vm?: {readonly runtime?: unknown};
}

/**
 * Registers `definitions` again for each project, until disposed. An extension that does this itself
 * must stop, or its editors are registered twice. Returns `undefined` without GUI support.
 */
export function registerFixedInputDefinitions(
  scratch: unknown, runtime: unknown, definitions: readonly FixedInputEditorOptions[]
): (() => void) | undefined {
  const registration = startRegistration(scratch, runtime, {fixedInputs: () => definitions});
  return registration && registration.dispose;
}

export interface FixedInputRegistrationOptions {
  /**
   * While a project is being replaced, `ensure` waits for PROJECT_LOADED instead of registering at
   * once. If that load fails, the editors stay away until another project loads.
   */
  readonly waitForProject?: boolean;
}
export interface FixedInputRegistration {
  /** Registers the editors whose opcodes are all in `opcodes`, which include the extension ID. */
  readonly ensure: (opcodes: readonly string[]) => void;
  readonly dispose: () => void;
}

/**
 * For an extension whose blocks change: call `ensure` from each `getInfo`. It registers again only
 * when the blocks or the GUI changed, or when the editors are not registered now.
 */
export function createFixedInputRegistration(
  scratch: unknown, definitions: () => readonly FixedInputEditorOptions[], {waitForProject = false}: FixedInputRegistrationOptions = {}
): FixedInputRegistration {
  const host = (scratch || {}) as RegistrationHost;
  let current: Registration | undefined;
  let activeApi: unknown;
  let activeEditors = '';
  let disposed = false;
  const stop = () => {
    const previous = current;
    current = undefined;
    if (previous) previous.dispose();
  };
  return {
    ensure(opcodes) {
      if (disposed) return;
      const visible = definitions().filter(definition => definition.opcodes.every(opcode => opcodes.includes(opcode)));
      const {gui = {}, vm = {}} = host;
      const editors = visible.map(({editorId}) => editorId).join('\n');
      if (current && gui.blockEditors === activeApi && editors === activeEditors) {
        if (!waitForProject || !current.betweenProjects()) current.register();
        return;
      }
      stop();
      if (!visible.length) return;
      activeApi = gui.blockEditors;
      activeEditors = editors;
      current = startRegistration(scratch, vm.runtime, {fixedInputs: () => visible});
    },
    dispose() {
      disposed = true;
      stop();
    }
  };
}

/** Builds and registers the fixed-input editors of an extension from its ID, its schemas and its own rules. */
export function createFixedInputOwnerEditors(owner: FixedInputOwner): FixedInputOwnerEditors {
  const {extensionId, repository} = owner;
  const options = (): readonly FixedInputEditorOptions[] =>
    Object.entries(owner.schemas.$defs).map(([opcode, {properties}]) => ({
      apiVersion: 1, extensionId, editorId: `${extensionId}.fixed.${opcode}`, opcodes: [`${extensionId}_${opcode}`],
      contractId: `${repository}.${opcode}.fixed`, contractRevision: revision,
      validationContext: () => ({consumerId: repository, nowMs: 0, settings: null}),
      bindings: Object.entries(properties).map(([argument, schema]) => binding(owner, opcode, argument, schema))
    }));
  return {
    options,
    register(scratch, runtime, visibleBlocks) {
      const visible = new Set(visibleBlocks.map(block => `${extensionId}_${((block || {}) as {opcode?: unknown}).opcode}`));
      return registerFixedInputDefinitions(scratch, runtime,
        options().filter(({opcodes}) => opcodes.some(opcode => visible.has(opcode))));
    }
  };
}
