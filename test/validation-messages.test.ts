import assert from 'node:assert/strict';
import {after, afterEach, test} from 'node:test';
import {createRequire} from 'node:module';
import {JSDOM} from 'jsdom';
import {EditorRegistry} from '../dist/index.js';
import {setDisplayLanguage} from '../dist/language.js';

const dom = new JSDOM('<!doctype html><html><body></body></html>', {url: 'http://localhost/'});
for (const name of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node']) {
  Object.defineProperty(globalThis, name, {value: dom.window[name], configurable: true});
}
Object.defineProperty(globalThis, 'MessageChannel', {value: undefined, configurable: true});
after(() => dom.window.close());
afterEach(() => setDisplayLanguage(undefined));
const {createSchemaEditor, createSchemaBundleEditor} = await import('../dist/rjsf.js');
const {act} = createRequire(import.meta.url)('react-dom/test-utils');

const limits = {
  type: 'object', additionalProperties: false, required: ['name'],
  properties: {
    name: {type: 'string', title: '名前', minLength: 2, maxLength: 4, pattern: '^[a-z]*$'},
    speed: {type: 'number', title: '速さ', minimum: 1, maximum: 10, multipleOf: 0.5},
    above: {type: 'number', exclusiveMinimum: 0, exclusiveMaximum: 5},
    mood: {title: '気分', enum: ['a', 'b']}, fixed: {const: 1}, count: {type: ['integer', 'null']},
    mail: {type: 'string', format: 'email'},
    tags: {type: 'array', title: '札', minItems: 2, maxItems: 3, uniqueItems: true, items: {type: 'string'}},
    map: {type: 'object', minProperties: 1, maxProperties: 1},
    nested: {type: 'object', properties: {x: {type: 'number'}}},
    either: {anyOf: [{type: 'string'}, {type: 'number'}]}
  }
};
const base = {apiVersion: 1, extensionId: 'demo', editorId: 'form', opcodes: ['demo_set'], argument: 'DATA'};
const block = value => ({targetId: 't', blockId: 'b', opcode: 'demo_set', revision: '1',
  arguments: {DATA: {kind: 'literal', value: JSON.stringify(value)}}});
const messages = (data, schema: object = limits) => createSchemaEditor({...base, schema})
  .validate({data}, block(data)).map(issue => issue.message);

test('Japanese forms explain each kind of schema error in Japanese, with the field title or path', () => {
  setDisplayLanguage('ja');
  const cases: [object, string[]][] = [
    [{name: 'ab', speed: 20}, ['「速さ」は10以下にしてください']],
    [{name: 'ab', speed: 0}, ['「速さ」は1以上にしてください']],
    [{name: 'ab', speed: 1.2}, ['「速さ」は0.5の倍数にしてください']],
    [{name: 'ab', speed: 'x'}, ['「速さ」は数値にしてください']],
    [{name: 'ab', above: 0}, ['「above」は0より大きい値にしてください']],
    [{name: 'ab', above: 5}, ['「above」は5より小さい値にしてください']],
    [{}, ['「名前」は入力してください']],
    [{name: 'a'}, ['「名前」は2文字以上にしてください']],
    [{name: 'abcde'}, ['「名前」は4文字以下にしてください']],
    [{name: 'AB'}, ['「名前」は決められた書き方（^[a-z]*$）に合わせてください']],
    [{name: 'ab', mood: 'c'}, ['「気分」は決められた値の中から選んでください']],
    [{name: 'ab', fixed: 2}, ['「fixed」は1にしてください']],
    [{name: 'ab', count: 'x'}, ['「count」は整数かnullにしてください']],
    [{name: 'ab', mail: 'x'}, ['「mail」は決められた形式（email）に合わせてください']],
    [{name: 'ab', tags: ['a']}, ['「札」は項目を2個以上にしてください']],
    [{name: 'ab', tags: ['a', 'b', 'c', 'd']}, ['「札」は項目を3個以下にしてください']],
    [{name: 'ab', tags: ['a', 'a']}, ['「札」は同じ値を2回以上入れないでください']],
    [{name: 'ab', map: {}}, ['「map」はプロパティを1個以上にしてください']],
    [{name: 'ab', map: {a: 1, b: 2}}, ['「map」はプロパティを1個以下にしてください']],
    [{name: 'ab', nested: {x: 'y'}}, ['「nested.x」は数値にしてください']],
    [{name: 'ab', other: 1}, ['「other」というプロパティを使えません']],
    [{name: 'ab', either: true}, ['「either」は文字列にしてください', '「either」は数値にしてください',
      '「either」は決められた形のどれかに合わせてください']]
  ];
  for (const [data, expected] of cases) assert.deepEqual(messages(data), expected, JSON.stringify(data));
});

test('an unknown kind of error keeps the validator\'s message, and English forms are unchanged', () => {
  setDisplayLanguage('ja');
  assert.match(messages({a: 1}, {type: 'object', not: {required: ['a']}})[0], /must NOT be valid/);
  setDisplayLanguage('en');
  assert.deepEqual(messages({name: 'ab', speed: 20}), ['\'速さ\' must be <= 10']);
  assert.deepEqual(messages({}), ['must have required property \'名前\'']);
});

const mounted = (definition, value) => {
  const registry = new EditorRegistry();registry.register(definition);
  const source = block(value);
  const session = registry.open(source, {readBlock: () => source, commit: () => {}});
  const container = dom.window.document.body.appendChild(dom.window.document.createElement('div'));
  let unmount;act(() => {unmount = session.mount(container);});
  const details = [...container.querySelectorAll('.error-detail')].map(node => node.textContent.trim()).filter(Boolean);
  const {issues, canSave} = session.getState();
  act(() => {unmount?.();session.dispose();});container.remove();
  return {details, issues, canSave};
};

test('the text under a field follows the language too, and saving stays refused', () => {
  const {name, speed} = limits.properties;
  const schema = {type: 'object', properties: {name, speed}};
  setDisplayLanguage('ja');
  const ja = mounted(createSchemaEditor({...base, schema}), {name: 'ab', speed: 20});
  assert.deepEqual(ja.details, ['10以下にしてください']);
  assert.equal(ja.issues.length, 1);
  setDisplayLanguage('en');
  const en = mounted(createSchemaEditor({...base, schema}), {name: 'ab', speed: 20});
  assert.deepEqual(en.details, ['must be <= 10']);
  assert.deepEqual(ja.issues.map(issue => issue.path), en.issues.map(issue => issue.path));
  assert.equal(ja.canSave, en.canSave);
});

test('a schema bundle form shows its fixed sentences in the language of the form', () => {
  const source = {repository: 'owner', path: 'n.json'};
  const definition = createSchemaBundleEditor({...base,
    schemaBundle: {identity: {ownerId: 'owner', contractId: 'n', revision: '1', variantId: 'default'}, dialect: '2020-12',
      root: {retrievalUri: 'https://schema.invalid/n', artifact: {role: 'canonical-schema', source},
        document: {$id: 'https://schema.invalid/n', type: 'object', properties: {n: {type: 'number', maximum: 5}}}},
      resources: [], provenance: {canonicalSources: [source], generatedFiles: [], referenceSchemas: [], generationSources: []}},
    validationContext: () => ({consumerId: 'consumer', nowMs: 0, settings: null})});
  for (const [language, expected] of [['ja', '値が決まりに合っていません。'], ['en', 'Value does not satisfy the schema.']]) {
    setDisplayLanguage(language);
    assert.deepEqual(definition.validate({data: {n: 6}}, block({n: 6})), [{message: expected, path: '/n'}]);
  }
});
