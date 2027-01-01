import type {FixedInputEditorOptions} from './fixed-input-editor.js';
import type {SourceEditorOptions} from './source-types.js';

/** What every editor definition has. `SchemaBundleEditorOptions` of `/rjsf` fits, without needing its React types here. */
export interface BlockEditorDefinition {
  readonly extensionId: string;
  readonly editorId: string;
  readonly opcodes: readonly string[];
}
/**
 * The editors of an extension, by the GUI method that takes them. Each function is called for every
 * registration, so labels follow the language of that moment.
 */
export interface BlockEditorDefinitions<Bundle extends BlockEditorDefinition = BlockEditorDefinition, Settings = null> {
  readonly fixedInputs?: () => readonly FixedInputEditorOptions[];
  readonly schemaBundles?: () => readonly Bundle[];
  readonly sourceEditors?: () => readonly SourceEditorOptions<Settings>[];
}
export interface BlockEditorRegistration {
  /**
   * Registers everything again, such as when the language changed. While a project is being replaced
   * it does nothing, since PROJECT_LOADED does it then. Throws when the GUI refuses, and then no
   * editor is registered until the next refresh or project.
   */
  readonly refresh: () => void;
  /** Final. */
  readonly dispose: () => void;
}

const methods = {
  fixedInputs: 'registerFixedInputEditor',
  schemaBundles: 'registerSchemaBundle',
  sourceEditors: 'registerSourceEditor'
} as const;
type Method = (typeof methods)[keyof typeof methods];
type Registrar = (definition: BlockEditorDefinition) => unknown;

interface RegistrationHost {
  readonly gui?: {readonly blockEditors?: {readonly apiVersion?: number} & {readonly [Name in Method]?: Registrar}};
}
interface RegistrationRuntime {
  on?(event: string, listener: () => void): void;
  off?(event: string, listener: () => void): void;
}
export interface Registration extends BlockEditorRegistration {
  /** Registers the editors unless they are registered now. */
  readonly register: () => void;
  /** Whether the runtime was disposed and the next project has not loaded yet. */
  readonly betweenProjects: () => boolean;
}

/** Registers at once, and again for each project until disposed. Kinds that the GUI lacks are left out. */
export function startRegistration<Settings = null>(
  scratch: unknown, runtime: unknown, definitions: BlockEditorDefinitions<BlockEditorDefinition, Settings>
): Registration | undefined {
  const {gui = {}} = (scratch || {}) as RegistrationHost;
  const api = gui.blockEditors;
  if (!api || api.apiVersion !== 1) return undefined;
  const kinds = (Object.keys(methods) as (keyof typeof methods)[])
    .filter(kind => definitions[kind] && typeof api[methods[kind]] === 'function');
  if (!kinds.length) return undefined;
  const events = (runtime || {}) as RegistrationRuntime;
  const removers: (() => void)[] = [];
  let registered = false;
  let disposed = false;
  let between = false;
  const release = () => {
    registered = false;
    for (const remove of removers.splice(0).reverse()) remove();
  };
  const read = () => kinds.map(kind => [methods[kind], definitions[kind]!()] as const);
  const add = (groups: ReturnType<typeof read>) => {
    registered = true;
    try {
      for (const [method, group] of groups) {
        for (const definition of group) {
          const remove = api[method]!(definition);
          if (typeof remove !== 'function') throw new TypeError('Invalid block editor registration disposer.');
          removers.push(remove as () => void);
        }
      }
    } catch (error) {
      release();
      throw error;
    }
  };
  const register = () => {
    if (!disposed && !registered) add(read());
  };
  const refresh = () => {
    if (disposed || between) return;
    // Read first: definitions that throw leave the present editors alone.
    const groups = read();
    release();
    add(groups);
  };
  // The VM emits PROJECT_LOADED while it loads the project, so throwing here would fail that load.
  const restore = () => {
    between = false;
    try {register();} catch (error) {console.error('Block editors were not registered again:', error);}
  };
  const suspend = () => {
    between = true;
    release();
  };
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    if (events.off) {
      events.off('RUNTIME_DISPOSED', suspend);
      events.off('PROJECT_LOADED', restore);
    }
    release();
  };
  try {
    register();
    if (events.on) {
      events.on('RUNTIME_DISPOSED', suspend);
      events.on('PROJECT_LOADED', restore);
    }
  } catch (error) {
    dispose();
    throw error;
  }
  return {register, refresh, betweenProjects: () => between, dispose};
}

/**
 * Registers fixed-input, JSON argument and source editors together, and again for each project,
 * until disposed. An extension that does this itself must stop, or its editors are registered
 * twice. Returns `undefined` when the GUI has none of the given kinds.
 */
export function registerBlockEditors<Bundle extends BlockEditorDefinition = BlockEditorDefinition, Settings = null>(
  scratch: unknown, runtime: unknown, definitions: BlockEditorDefinitions<Bundle, Settings>
): BlockEditorRegistration | undefined {
  const registration = startRegistration(scratch, runtime, definitions);
  return registration && {refresh: registration.refresh, dispose: registration.dispose};
}
