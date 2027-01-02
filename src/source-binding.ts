import {validateSchemaInput} from './schema-compose.js';
import {compileSchemaBundle} from './schema-engine.js';
import type {SchemaBundle, SchemaDocument, SchemaJsonObject, SchemaJsonValue} from './schema-types.js';
import type {SourceBinding} from './source-types.js';

export interface ExtensionSchemaBundleOptions {
  /** The repository name of the extension. */
  readonly ownerId: string;
  /** The schema is `schemas/<contractId>.schema.json` in that repository. */
  readonly contractId: string;
  readonly document: SchemaDocument;
  /** The code that decides what the extension accepts. */
  readonly ownerSource: {readonly path: string; readonly symbol: string};
}

/** Describes a 2020-12 schema that an extension keeps in `schemas/`. */
export function extensionSchemaBundle({ownerId, contractId, document, ownerSource}: ExtensionSchemaBundleOptions): SchemaBundle {
  const source = {repository: ownerId, path: `schemas/${contractId}.schema.json`};
  return {
    identity: {ownerId, contractId, revision: 'source-forms-v1', variantId: 'default'},
    dialect: '2020-12',
    root: {
      retrievalUri: `https://kubohiroya.github.io/${ownerId}/${source.path}`,
      document, artifact: {role: 'canonical-schema', source}
    },
    resources: [],
    provenance: {
      canonicalSources: [source, {repository: ownerId, ...ownerSource}],
      generatedFiles: [], referenceSchemas: [], generationSources: []
    }
  };
}

export interface SourceTextBindingOptions {
  readonly argument: string;
  readonly schemaBundle: SchemaBundle;
  /** Reads the source as the extension does. Throws when it cannot be read. */
  readonly read: (source: string) => unknown;
  /** The extension's own rules for a source that fits the schema. Throws to refuse it. Default: `read`. */
  readonly check?: (source: string) => unknown;
  /** Default: `json`. */
  readonly format?: 'json' | 'yaml';
  readonly uiSchema?: SchemaJsonObject;
}

/**
 * A source argument of one format: it must be readable, fit the schema and pass the extension's own
 * check. What the extension throws never reaches the diagnostics.
 */
export function sourceTextBinding(options: SourceTextBindingOptions): SourceBinding {
  const {argument, schemaBundle, read, check = read, format = 'json', uiSchema} = options;
  const compiled = compileSchemaBundle(schemaBundle);
  const variantId = 'default';
  return {
    argument,
    variants: [{variantId, format, schemaBundle, ...(uiSchema ? {uiSchema} : {})}],
    decode: source => ({source, format, variantId, data: read(source) as SchemaJsonValue}),
    validateSource(source, context) {
      if (compiled.kind !== 'compiled') {
        return {source, result: {kind: 'schema-error', diagnostics: [{code: 'source-schema-invalid'}]}};
      }
      try {
        const data = read(source) as SchemaJsonValue;
        return {source, result: validateSchemaInput(compiled.validator, data, {
          context,
          ownerValidate: () => {
            try {
              check(source);
              return {kind: 'valid', issues: []};
            } catch {
              return {kind: 'invalid', issues: [{dataPath: '', ruleId: 'source-owner-invalid'}]};
            }
          }
        })};
      } catch {
        return {source, result: {kind: 'invalid', diagnostics: [{code: 'source-decode-invalid'}]}};
      }
    }
  };
}
