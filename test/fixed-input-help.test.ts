import assert from 'node:assert/strict';
import {test} from 'node:test';
import {domFixture} from './fixtures/fixed-form-dom.ts';
import {binding} from './fixtures/fixed-form-fixture.ts';
import {createFixedInputEditor, createFixedInputOwnerEditors, fixedChoiceBinding, fixedNumberBinding} from '../dist/index.js';
import {describeFixedInputRange, fixedInputRange} from '../dist/fixed-input-range.js';
import {setDisplayLanguage} from '../dist/language.js';

const options = bindings => ({apiVersion: 1, extensionId: 'commonfixture', editorId: 'fixed', opcodes: ['commonfixture_fixed'],
  contractId: 'common-fixture.ui', contractRevision: '1',
  validationContext: () => ({consumerId: 'common-fixture', nowMs: 0, settings: null}), bindings});
const number = (argument, document, control = {}) =>
  binding(argument, {kind: 'number', ...control}, document, {read: Number, encode: value => String(value)});
const described = (f, label) => f.byLabel(label).getAttribute('aria-describedby').split(' ')
  .map(id => f.container.querySelector(`[id="${id}"]`).textContent);

for (const [schema, ja, en] of [
  [{type: 'integer', minimum: 3, maximum: 20}, '3以上20以下の整数', 'An integer from 3 to 20'],
  [{type: 'number', exclusiveMinimum: 0, maximum: 1}, '0より大きく1以下の数値', 'A number greater than 0 and at most 1'],
  [{type: 'number', exclusiveMinimum: 0}, '0より大きい数値', 'A number greater than 0'],
  [{type: 'number', maximum: 60}, '60以下の数値', 'A number at most 60'],
  [{type: 'number', minimum: 0, exclusiveMaximum: 1}, '0以上1未満の数値', 'A number at least 0 and less than 1'],
  [{type: 'integer', multipleOf: 4}, '整数（4の倍数）', 'An integer (a multiple of 4)'],
  [{type: 'integer', minimum: 1, maximum: Number.MAX_SAFE_INTEGER}, '1以上の整数', 'An integer at least 1'],
  [{type: 'integer'}, '整数', 'An integer']
]) test(`the limits of ${JSON.stringify(schema)} read as one sentence`, t => {
  t.after(() => setDisplayLanguage(undefined));
  const range = fixedInputRange(schema);
  setDisplayLanguage('ja');assert.equal(describeFixedInputRange(range), ja);
  setDisplayLanguage('en');assert.equal(describeFixedInputRange(range), en);
});

test('schemas without numeric limits have no range', () => {
  // A boolean exclusiveMinimum is the draft-04 spelling, which says nothing by itself.
  for (const schema of [undefined, true, [], {}, {type: 'number'}, {type: 'string', minimum: 1}, {type: 'number', exclusiveMinimum: true}]) {
    assert.equal(fixedInputRange(schema), undefined);
  }
});

test('a number input shows its schema limits and help, and keeps them beside an error', async t => {
  setDisplayLanguage('ja');t.after(() => setDisplayLanguage(undefined));
  const f = await domFixture(t, 'common-only', {SIZE: {literal: '5'}, PLAIN: {literal: '1'}}, {options: options([
    number('SIZE', {type: 'integer', minimum: 3, maximum: 20}, {label: '列の数', help: '行の数と違う値にします。'}), number('PLAIN', {type: 'number'})
  ])});
  assert.equal(f.container.querySelector('legend').textContent, '列の数');
  assert.deepEqual(described(f, '列の数'), ['3以上20以下の整数行の数と違う値にします。']);
  assert.equal(f.byLabel('PLAIN').hasAttribute('aria-describedby'), false);
  await f.change('列の数', '2');
  assert.deepEqual(described(f, '列の数'), ['Check this value before saving.', '3以上20以下の整数行の数と違う値にします。']);
  assert.equal((await f.save()).status, 'invalid');
  await f.change('列の数', '20');
  assert.equal((await f.save()).status, 'saved');assert.equal(f.live.arguments.SIZE.value, '20');
});

test('help is shown for text and JSON inputs, as text and only while editable', async t => {
  const seed = {TEXT: {literal: 'a'}, DATA: {literal: '{}'}, SIZE: {reporter: {identity: 'never-evaluate'}}};
  const f = await domFixture(t, 'common-only', seed, {options: options([
    binding('TEXT', {kind: 'text', help: '<b>Any</b> name'}),
    binding('DATA', {kind: 'json', help: 'A JSON object'}, {type: 'object'}, {read: JSON.parse, encode: JSON.stringify}),
    number('SIZE', {type: 'integer', minimum: 3}, {help: 'Not shown'})
  ])});
  assert.deepEqual(described(f, 'TEXT'), ['<b>Any</b> name']);assert.equal(f.container.querySelector('b'), null);
  assert.ok(f.container.querySelector('details').textContent.includes('A JSON object'));
  assert.equal(f.byLabel('SIZE').tagName, 'OUTPUT');assert.ok(!f.container.textContent.includes('Not shown'));
});

test('bindings and owners pass labels and help on, and nothing when they have none', () => {
  const schemas = {$id: 'https://example.invalid/fixed.json', $defs: {
    wait: {properties: {SECONDS: {type: 'number', maximum: 60}, MODE: {type: 'string', enum: ['lan']}}}}};
  const read = owner => createFixedInputOwnerEditors({extensionId: 'owner', repository: 'turbowarp-owner', schemas, ...owner}).options()[0];
  const calls = [];
  const option = read({describe: (opcode, argument) => {
    calls.push([opcode, argument]);
    return argument === 'SECONDS' ? {label: '秒数', help: '説明'} : undefined;
  }});
  assert.deepEqual(calls, [['wait', 'SECONDS'], ['wait', 'MODE']]);
  assert.deepEqual(option.bindings.map(({control}) => control), [
    {kind: 'number', label: '秒数', help: '説明'}, {kind: 'enum', choices: [{value: 'lan', label: 'lan'}]}]);
  assert.equal(createFixedInputEditor(option).saveContract, 'prepared-fixed-v1');
  assert.deepEqual(read({}).bindings[0].control, {kind: 'number'});
  const {schemaBundle} = option.bindings[0];
  assert.deepEqual(fixedNumberBinding({argument: 'A', schemaBundle, help: 'h'}).control, {kind: 'number', help: 'h'});
  assert.deepEqual(fixedChoiceBinding({argument: 'A', schemaBundle, help: 'h', choices: []}).control, {kind: 'enum', help: 'h', choices: []});
});

test('help must be text', () => {
  assert.throws(() => createFixedInputEditor(options([number('SIZE', {type: 'number'}, {help: 1})])), /Invalid fixed editor declaration/);
});
