import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createFixedInputEditor, fixedChoiceBinding, fixedNumberAt, fixedNumberBinding, fixedTextAt, readFixedNumber} from '../dist/index.js';

const context = {consumerId: 'turbowarp-owner', nowMs: 0, settings: null};
const source = {repository: 'turbowarp-owner', path: 'schemas/fixed.json'};
const bundle = (argument, document) => ({
  identity: {ownerId: 'turbowarp-owner', contractId: argument, revision: '1', variantId: 'fixed'}, dialect: '2020-12',
  root: {retrievalUri: `https://example.invalid/${argument}.json`, document, artifact: {role: 'canonical-schema', source}},
  resources: [], provenance: {canonicalSources: [source], generatedFiles: [], referenceSchemas: [], generationSources: []}
});
const snapshotOf = values => ({arguments: Object.fromEntries(Object.entries(values).map(([name, value]) =>
  [name, value === undefined ? {kind: 'reporter'} : {kind: 'literal', value}]))});
const number = options => fixedNumberBinding({argument: 'MIN', schemaBundle: bundle('MIN', {type: 'number'}), ...options});
const choice = options => fixedChoiceBinding({argument: 'MODE', schemaBundle: bundle('MODE', {type: 'string', enum: ['lan', 'stun']}),
  choices: [{value: 'lan', label: 'LAN'}, {value: 'stun'}], ...options});

test('a number shows old spellings and writes only strict new numbers', () => {
  const binding = number({label: 'Minimum'});
  assert.deepEqual(binding.control, {kind: 'number', label: 'Minimum'});
  assert.deepEqual(number().control, {kind: 'number'});
  for (const value of ['0x10', '+1', '001', 7]) assert.equal(binding.read(value), Number(value));
  for (const value of ['', ' ', 'NaN', 'Infinity', true]) {
    assert.throws(() => binding.read(value), TypeError);
    assert.equal(binding.validateCandidate(value, context, snapshotOf({})).length, 1);
  }
  assert.equal(binding.encode('1e2', context), '1e2');
  assert.throws(() => binding.encode('0x10', context), TypeError);
  assert.deepEqual(binding.validateCandidate('1', context, snapshotOf({})), []);
});

test('a choice shows an old spelling as its choice, and an unknown value as it is', () => {
  const binding = choice({normalize: value => value.trim().toLowerCase()});
  assert.deepEqual(binding.control, {kind: 'enum', choices: [{value: 'lan', label: 'LAN'}, {value: 'stun'}]});
  assert.equal(binding.read(' STUN '), 'stun');
  assert.equal(binding.read(' Other '), ' Other ');
  assert.equal(choice().read(' STUN '), ' STUN ');
  assert.throws(() => binding.read(1), TypeError);
  assert.equal(binding.encode('lan', context), 'lan');
  for (const value of [' STUN ', 'other', 1]) assert.throws(() => binding.encode(value, context), TypeError);
  assert.deepEqual(binding.validateCandidate('lan', context, snapshotOf({})), []);
  assert.deepEqual(binding.validateCandidate('LAN', context, snapshotOf({})), [{path: 'MODE', message: 'Check this value before saving.'}]);
});

test('related inputs are read from the block, never from a reporter', () => {
  const snapshot = snapshotOf({MAX: ' 010 ', TEXT: 'abc', CODE: 5, REPORTER: undefined});
  assert.equal(fixedNumberAt(snapshot, 'MAX'), 10);
  assert.equal(fixedTextAt(snapshot, 'TEXT'), 'abc');
  assert.equal(fixedTextAt(snapshot, 'CODE'), '5');
  for (const argument of ['TEXT', 'REPORTER', 'MISSING']) assert.throws(() => fixedNumberAt(snapshot, argument), TypeError);
  for (const argument of ['REPORTER', 'MISSING']) assert.throws(() => fixedTextAt(snapshot, argument), TypeError);
});

test('a rule across inputs sees both new values, and a reporter beside it refuses the save', () => {
  const validate = (_candidate, snapshot) => fixedNumberAt(snapshot, 'MIN') < fixedNumberAt(snapshot, 'MAX');
  const editor = createFixedInputEditor({
    apiVersion: 1, extensionId: 'owner', editorId: 'range', opcodes: ['owner_range'], contractId: 'owner.range', contractRevision: '1',
    validationContext: () => context,
    bindings: ['MIN', 'MAX'].map(argument => fixedNumberBinding({argument, schemaBundle: bundle(argument, {type: 'number'}), validate}))
  });
  const save = (values, edits) => {
    const inputs = Object.fromEntries(['MIN', 'MAX'].map(argument => [argument, values[argument] === undefined
      ? {role: 'editable', source: 'reporter', identity: argument}
      : {role: 'editable', source: 'shadow', identity: argument, field: {blockId: argument, name: 'NUM', type: 'math_number'}}]));
    const snapshot = {targetId: 'sprite', blockId: 'block', opcode: 'owner_range', revision: '1', ...snapshotOf(values),
      fixedContext: {contractId: 'owner.range', contractRevision: '1', generation: '1', readOnlyArguments: [], dependencies: [], inputs}};
    const changed = Object.fromEntries(Object.entries(edits).map(([argument, value]) => [argument, {value, changed: true}]));
    return editor.prepareFixedSave({inputs: {...editor.readFixed(snapshot).inputs, ...changed}}, snapshot).kind;
  };
  assert.equal(save({MIN: '1', MAX: '5'}, {MIN: 7, MAX: 9}), 'ready');
  assert.equal(save({MIN: '1', MAX: '5'}, {MIN: 7}), 'invalid');
  assert.equal(save({MIN: '1', MAX: undefined}, {MIN: 2}), 'invalid');
});

test('reading a number never guesses', () => {
  assert.equal(readFixedNumber('1.'), 1);
  for (const value of [undefined, null, false, '', 'x', NaN]) assert.throws(() => readFixedNumber(value), TypeError);
});
