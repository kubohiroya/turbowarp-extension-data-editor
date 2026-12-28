import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createRequire} from 'node:module';
import {domFixture} from './fixtures/fixed-form-dom.ts';
import {createFixedInputEditor} from '../dist/fixed-input-editor.js';
import {setDisplayLanguage} from '../dist/language.js';
const {act, Simulate} = createRequire(import.meta.url)('react-dom/test-utils');
import {binding} from './fixtures/fixed-form-fixture.ts';

// A JSON input that holds either a schema name (plain text) or a JSON Schema (JSON text).
const readSchema = value => {
  if (typeof value !== 'string') throw new TypeError();
  try {return JSON.parse(value);} catch {return value;}
};
const encodeSchema = value => typeof value === 'string' ? value : JSON.stringify(value);
const schemaBinding = (extra = {}) => binding('SCHEMA', {kind: 'json', basic: 'json-schema'},
  {anyOf: [{type: 'string', minLength: 1}, {type: 'object'}]},
  {read: readSchema, encode: encodeSchema, listNames: () => ['Player', 'Scored'], ...extra});
const options = (extra = {}) => ({apiVersion: 1, extensionId: 'commonfixture', editorId: 'fixed', opcodes: ['commonfixture_fixed'],
  contractId: 'common-fixture.ui', contractRevision: '1', readOnlyArguments: ['CONDITION'],
  validationContext: () => ({consumerId: 'common-fixture', nowMs: 0, settings: null}),
  bindings: [binding('EXPORT', {kind: 'enum', choices: [{value: 'none'}, {value: 'tool'}]}, {type: 'string', enum: ['none', 'tool']}),
    schemaBinding(extra)]});
const seed = schema => ({EXPORT: {literal: 'none'}, SCHEMA: {literal: schema}, CONDITION: {literal: 'ready'}});
const BASIC = '{"type":"object","properties":{"a":{"type":"number"}},"required":["a"]}';

const status = f => f.container.querySelector('[data-fixed-json-status]').getAttribute('data-fixed-json-status');
const mode = f => f.container.querySelector('[data-fixed-json-mode]').getAttribute('data-fixed-json-mode');
const tab = (f, name) => [...f.container.querySelectorAll('[role="tab"]')].find(item => item.textContent === name);
const typeExpert = async (f, text) => {
  const area = f.container.querySelector('.block-editor-fixed-json textarea');
  await act(async () => Simulate.change(area, {target: {value: text}}));
};

test('a json control opens in the mode its value fits and shows a ready mark', async t => {
  const basic = await domFixture(t, 'common-only', seed(BASIC), {options: options()});
  assert.equal(mode(basic), 'table');assert.equal(status(basic), 'ready');
  await act(async () => Simulate.click(tab(basic, 'Basic')));
  assert.ok(basic.container.querySelector('.block-editor-fixed-json [id^="block-editor-json-"]'), 'the basic form is rendered');
  const named = await domFixture(t, 'common-only', seed('Scored'), {options: options()});
  assert.equal(mode(named), 'name');
  const expert = await domFixture(t, 'common-only', seed('{"type":"object","properties":{"a":{"oneOf":[]}}}'), {options: options()});
  assert.equal(mode(expert), 'expert');
});

test('expert text saves as one literal, and unparsable text blocks saving', async t => {
  const f = await domFixture(t, 'common-only', seed(BASIC), {options: options()});
  await act(async () => Simulate.click(tab(f, 'Expert')));assert.equal(mode(f), 'expert');
  await typeExpert(f, '{"type": "object", "properties": {');
  assert.equal(status(f), 'attention');assert.equal(f.session.getState().canSave, false);
  assert.equal((await f.save()).status, 'invalid');assert.equal(f.requests.length, 0);
  await typeExpert(f, '{"type": "object"}');
  assert.equal(status(f), 'ready');assert.equal(f.session.getState().canSave, true);
  assert.deepEqual(await f.save(), {status: 'saved', changed: true});
  assert.deepEqual(f.requests[0].changes, [{argument: 'SCHEMA', value: '{"type":"object"}'}]);
});

test('the name mode lists the owner names and saves the name as plain text', async t => {
  const f = await domFixture(t, 'common-only', seed('Scored'), {options: options()});
  const select = f.container.querySelector('.block-editor-fixed-json select');
  assert.deepEqual([...select.options].map(option => option.value), ['Player', 'Scored']);
  await act(async () => Simulate.change(select, {target: {value: 'Player'}}));
  assert.deepEqual(await f.save(), {status: 'saved', changed: true});
  assert.deepEqual(f.requests[0].changes, [{argument: 'SCHEMA', value: 'Player'}]);
});

test('a value the basic form cannot hold is shown read-only there', async t => {
  const f = await domFixture(t, 'common-only', seed('{"type":"object","properties":{"a":{"oneOf":[]}}}'), {options: options()});
  await act(async () => Simulate.click(tab(f, 'Basic')));
  assert.ok(f.container.querySelector('.block-editor-fixed-json-unfit'));
  assert.equal(f.session.getDraft().inputs.SCHEMA.changed, false);
});

test('listNames and basic are refused on controls that are not json', () => {
  const base = options();
  assert.throws(() => createFixedInputEditor({...base, bindings: [binding('X', {kind: 'text'}, {type: 'string'}, {listNames: () => []})]}));
  assert.throws(() => createFixedInputEditor({...base, bindings: [binding('X', {kind: 'text', basic: 'json-schema'})]}));
});

test('every button of the basic form shows what it does without an icon font', async t => {
  const f = await domFixture(t, 'common-only',
    seed('{"type":"object","properties":{"a":{"type":"number"},"b":{"type":"string"}},"required":["a","b"]}'), {options: options()});
  await act(async () => Simulate.click(tab(f, 'Basic')));
  const panel = f.container.querySelector('.block-editor-fixed-json [role="tabpanel"]');
  const blank = [...panel.querySelectorAll('button')].filter(button => !button.textContent.trim());
  assert.deepEqual(blank.map(button => button.className), []);
  assert.equal(panel.querySelector('.glyphicon'), null);
  const click = async button => {assert.ok(button);await act(async () => Simulate.click(button));};
  const schema = () => f.session.getDraft().inputs.SCHEMA.value;

  await click(panel.querySelector('button[aria-label="Move item down"]'));
  assert.deepEqual(schema().required, ['b', 'a']);

  const item = [...panel.querySelectorAll('[data-block-editor-item]')].find(node => node.querySelector('input')?.value === 'b' &&
    node.querySelector('[data-block-editor-item-actions]'));
  await click(item.querySelector('button[aria-label="Item menu"]'));
  await click(item.querySelector('[role="menuitem"]'));
  assert.deepEqual(schema().required, ['a']);

  const count = Object.keys(schema().properties).length;
  await click(panel.querySelector('.object-property-expand button, button.object-property-expand'));
  assert.equal(Object.keys(schema().properties).length, count + 1);
});

test('the basic form has Japanese titles and still edits the same schema', async t => {
  setDisplayLanguage('ja');t.after(() => setDisplayLanguage(undefined));
  const f = await domFixture(t, 'common-only',
    seed('{"type":"object","properties":{"a":{"type":"string","minLength":1,"enum":["x"]}},"required":["a"],"additionalProperties":false}'), {options: options()});
  await act(async () => Simulate.click(tab(f, 'Basic')));
  const panel = f.container.querySelector('.block-editor-fixed-json [role="tabpanel"]');
  for (const title of ['オブジェクトの Schema', '説明', 'プロパティ', '必須のプロパティ', '宣言していないプロパティを許可する',
    '型', '許可する値', '最小の文字数']) assert.ok(panel.textContent.includes(title), title);
  assert.doesNotMatch(panel.textContent, /Object schema|Description|Properties|Required|Allow|minLength/);
  assert.equal(status(f), 'ready');
  const ids = [...panel.querySelectorAll('[id]')].map(node => node.id);
  assert.equal(new Set(ids).size, ids.length, 'ids are unique');
  const type = [...panel.querySelectorAll('select')].find(node => [...node.options].some(option => option.textContent === 'integer'));
  await act(async () => Simulate.change(type, {target: {value: [...type.options].find(option => option.textContent === 'integer').value}}));
  assert.equal(f.session.getDraft().inputs.SCHEMA.value.properties.a.type, 'integer');
});

const rows = f => [...f.container.querySelectorAll('[data-schema-row]')].map(row => {
  const [name, type, required, remove] = row.querySelectorAll('input[type="text"], select, input[type="checkbox"], button');
  return {row, name, type, required, remove};
});
const view = f => rows(f).map(row => [row.name.value, row.type.value, row.required.checked]);
const set = (element, target) => act(async () => Simulate.change(element, {target}));
const add = f => act(async () => Simulate.click(f.container.querySelector('[data-schema-add]')));
const schemaOf = f => f.session.getDraft().inputs.SCHEMA.value;

test('the table edits name, type and required and keeps every other keyword', async t => {
  const f = await domFixture(t, 'common-only', seed(JSON.stringify({type: 'object', description: 'd', properties: {
    a: {type: 'string', minLength: 1, description: 'first'}, b: {type: 'number'}, c: {type: 'boolean'}
  }, required: ['c', 'a'], additionalProperties: false})), {options: options()});
  assert.deepEqual(view(f), [['a', 'string', true], ['b', 'number', false], ['c', 'boolean', true]]);
  assert.match(rows(f)[0].row.textContent, /minLength, Description/);
  await set(rows(f)[0].name, {value: 'first'});
  await set(rows(f)[1].type, {value: 'integer'});
  await set(rows(f)[1].required, {checked: true});
  await act(async () => Simulate.click(rows(f)[2].remove));
  assert.deepEqual(await f.save(), {status: 'saved', changed: true});
  assert.deepEqual(JSON.parse(f.requests[0].changes[0].value), {type: 'object', description: 'd', additionalProperties: false,
    properties: {first: {type: 'string', minLength: 1, description: 'first'}, b: {type: 'integer'}}, required: ['first', 'b']});
});

test('a new row blocks saving until it has a name of its own', async t => {
  const f = await domFixture(t, 'common-only', seed(BASIC), {options: options()});
  await add(f);
  assert.equal(document.activeElement, rows(f)[1].name);
  for (const [name, message] of [['', 'Enter a name.'], ['a', 'This name is already used.']]) {
    await set(rows(f)[1].name, {value: name});
    assert.ok(rows(f)[1].row.textContent.includes(message));
    assert.equal(status(f), 'attention');assert.equal(f.session.getState().canSave, false);
    assert.equal((await f.save()).status, 'invalid');
  }
  await f.unmount();await f.mount();
  assert.deepEqual(view(f), [['a', 'number', true], ['a', 'string', true]], 'the unfinished row survives a remount');
  await set(rows(f)[1].name, {value: 'ab'});
  assert.equal(status(f), 'ready');
  assert.deepEqual(schemaOf(f), {type: 'object', properties: {a: {type: 'number'}, ab: {type: 'string'}}, required: ['a', 'ab']});
});

test('leaving the table with an unfinished row continues from the last valid schema', async t => {
  const f = await domFixture(t, 'common-only', seed(BASIC), {options: options()});
  await add(f);
  await act(async () => Simulate.click(tab(f, 'Expert')));
  assert.deepEqual(JSON.parse(f.container.querySelector('.block-editor-fixed-json textarea').value), JSON.parse(BASIC));
  assert.equal(status(f), 'ready');
});

test('rows keep their place when a name looks like a number, and an array gets its items back', async t => {
  const f = await domFixture(t, 'common-only',
    seed('{"type":"object","properties":{"a":{"type":"array","items":{"type":"number"}},"b":{"type":"string"}}}'), {options: options()});
  await set(rows(f)[1].name, {value: '1'});
  assert.deepEqual(view(f).map(row => row[0]), ['a', '1']);
  await set(rows(f)[0].type, {value: 'string'});
  assert.deepEqual(schemaOf(f).properties.a, {type: 'string'});
  await set(rows(f)[0].type, {value: 'array'});
  assert.deepEqual(schemaOf(f).properties.a, {type: 'array', items: {type: 'number'}});
});

test('a schema the table cannot show in full opens in Basic', async t => {
  const f = await domFixture(t, 'common-only', seed('{"type":"object","properties":{},"required":["ghost"]}'), {options: options()});
  assert.equal(mode(f), 'basic');
  await act(async () => Simulate.click(tab(f, 'Table')));
  assert.equal(f.container.querySelector('.block-editor-schema-table'), null);
  assert.ok(f.container.querySelector('.block-editor-fixed-json-unfit'));
  assert.equal(f.session.getDraft().inputs.SCHEMA.changed, false);
});

test('the table reports which property took which name, also when two names are exchanged', async t => {
  const open = () => domFixture(t, 'common-only', seed('{"type":"object","properties":{"a":{"type":"number"},"b":{"type":"string"}}}'), {options: options()});
  const names = async (f, ...values) => {for (const [index, value] of values.entries()) await set(rows(f)[index].name, {value});};
  const renamesOf = async f => {await f.save();return f.requests[0].changes[0].renames;};

  const swapped = await open();
  await names(swapped, 'b', 'a');
  assert.deepEqual(await renamesOf(swapped), [['a', 'b'], ['b', 'a']]);

  const replaced = await open();
  await act(async () => Simulate.click(rows(replaced)[1].remove));
  await add(replaced);await set(rows(replaced)[1].name, {value: 'c'});
  assert.deepEqual(await renamesOf(replaced), [], 'a new row is not a renamed one');

  const again = await open();
  await names(again, 'x');await add(again);await set(rows(again)[2].name, {value: 'a'});
  await again.unmount();await again.mount();
  await names(again, 'y');await set(rows(again)[2].name, {value: 'z'});
  assert.deepEqual(await renamesOf(again), [['a', 'y']]);

  const mixed = await open();
  await names(mixed, 'x');
  await act(async () => Simulate.click(tab(mixed, 'Expert')));
  await typeExpert(mixed, '{"type":"object","properties":{"x":{"type":"number"}}}');
  await act(async () => Simulate.click(tab(mixed, 'Table')));
  await names(mixed, 'y');
  assert.equal(await renamesOf(mixed), undefined, 'an edit elsewhere loses track');
});
