import assert from 'node:assert/strict';
import {test} from 'node:test';
import {compileSchemaBundle, extensionSchemaBundle, sourceTextBinding} from '../dist/schema.js';

const context = {consumerId: 'owner', nowMs: 0, settings: null};
const bundle = document => extensionSchemaBundle({ownerId: 'turbowarp-owner', contractId: 'props', document,
  ownerSource: {path: 'src/props.ts', symbol: 'parseProps'}});
const schemaBundle = bundle({type: 'object', properties: {size: {type: 'number'}}});
const binding = options => sourceTextBinding({argument: 'PROPS', schemaBundle, read: JSON.parse, ...options});
const resultOf = (target, source) => {
  const checked = target.validateSource(source, context);
  assert.equal(checked.source, source);
  return checked.result;
};

test('a bundle names the schema file and the code of the extension', () => {
  const source = {repository: 'turbowarp-owner', path: 'schemas/props.schema.json'};
  assert.deepEqual(schemaBundle, {
    identity: {ownerId: 'turbowarp-owner', contractId: 'props', revision: 'source-forms-v1', variantId: 'default'},
    dialect: '2020-12',
    root: {retrievalUri: 'https://kubohiroya.github.io/turbowarp-owner/schemas/props.schema.json',
      document: {type: 'object', properties: {size: {type: 'number'}}}, artifact: {role: 'canonical-schema', source}},
    resources: [],
    provenance: {canonicalSources: [source, {repository: 'turbowarp-owner', path: 'src/props.ts', symbol: 'parseProps'}],
      generatedFiles: [], referenceSchemas: [], generationSources: []}
  });
  assert.equal(compileSchemaBundle(schemaBundle).kind, 'compiled');
});

test('a binding keeps the source and describes its one variant', () => {
  const uiSchema = {size: {'ui:enum': [1, 2]}};
  assert.deepEqual(binding().variants, [{variantId: 'default', format: 'json', schemaBundle}]);
  assert.deepEqual(binding({format: 'yaml', uiSchema}).variants, [{variantId: 'default', format: 'yaml', schemaBundle, uiSchema}]);
  assert.deepEqual(binding().decode(' {"size": 1} '), {source: ' {"size": 1} ', format: 'json', variantId: 'default', data: {size: 1}});
  assert.throws(() => binding().decode('{'));
});

test('a source must be readable, fit the schema and pass the check of the extension', () => {
  const secret = 'secret detail';
  const seen = [];
  const checked = binding({check: source => {
    seen.push(source);
    if (source.includes('9')) throw new Error(secret);
  }});
  assert.deepEqual(resultOf(checked, ' {"size": 1}'), {kind: 'valid', diagnostics: []});
  assert.deepEqual(seen, [' {"size": 1}']);
  assert.deepEqual(resultOf(checked, '{'), {kind: 'invalid', diagnostics: [{code: 'source-decode-invalid'}]});
  const misfit = resultOf(checked, '{"size": "1"}');
  assert.equal(misfit.kind, 'invalid');
  assert.equal(misfit.diagnostics[0].code, 'schema-data-invalid');
  assert.equal(misfit.diagnostics[0].dataPath, '/size');
  const refused = resultOf(checked, '{"size": 9}');
  assert.equal(refused.kind, 'invalid');
  assert.equal(refused.diagnostics[0].code, 'owner-input-invalid');
  assert.equal(refused.diagnostics[0].ruleId, 'source-owner-invalid');
  assert.equal(JSON.stringify(refused).includes(secret), false);
});

test('without a check, reading is the check', () => {
  let reads = 0;
  const target = binding({read: source => {
    reads++;
    return JSON.parse(source);
  }});
  assert.equal(resultOf(target, '{}').kind, 'valid');
  assert.equal(reads, 2);
});

test('a schema that does not compile refuses every source', () => {
  const target = binding({schemaBundle: bundle({type: 'unknown'})});
  assert.deepEqual(resultOf(target, '{}'), {kind: 'schema-error', diagnostics: [{code: 'source-schema-invalid'}]});
});
