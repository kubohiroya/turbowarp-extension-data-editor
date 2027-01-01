import assert from 'node:assert/strict';
import {mock, test} from 'node:test';
import {createFixedInputEditor, createFixedInputOwnerEditors, createFixedInputRegistration, registerFixedInputDefinitions} from '../dist/index.js';

const schemas = {
  $id: 'https://example.invalid/fixed.json',
  $defs: {
    wait: {properties: {
      SECONDS: {type: 'number', exclusiveMinimum: 0, maximum: 60},
      COUNT: {type: 'integer', minimum: 1},
      PAGE: {type: 'integer', enum: [1, 2]}
    }},
    setMode: {properties: {MODE: {type: 'string', enum: ['lan', 'stun']}}}
  }
};
const owner = {extensionId: 'owner', repository: 'turbowarp-owner', schemas};
const context = {consumerId: 'turbowarp-owner', nowMs: 0, settings: null};
const bindingOf = (editors, argument) => editors.options().flatMap(({bindings}) => bindings).find(item => item.argument === argument);
const blocks = [{opcode: 'wait'}, {opcode: 'setMode'}];

/** A GUI and a VM runtime that count what is registered and listened to. */
function host({failAt, remover = true} = {}) {
  const listeners = new Map();
  const active = [];
  let calls = 0;
  const state = {failAt};
  return {
    active, state,
    scratch: {gui: {blockEditors: {apiVersion: 1, registerFixedInputEditor(options) {
      assert.equal(this.apiVersion, 1);
      if (++calls === state.failAt) throw new Error('fixture');
      if (!remover) return undefined;
      active.push(options.editorId);
      return () => {active.splice(active.indexOf(options.editorId), 1);};
    }}}},
    runtime: {
      on: (event, listener) => {listeners.set(event, [...(listeners.get(event) ?? []), listener]);},
      off: (event, listener) => {listeners.set(event, (listeners.get(event) ?? []).filter(item => item !== listener));}
    },
    emit: event => {for (const listener of listeners.get(event) ?? []) listener();},
    listening: () => [...listeners.values()].flat().length
  };
}

test('owner schemas become fixed editors that the factory accepts', () => {
  const options = createFixedInputOwnerEditors(owner).options();
  assert.deepEqual(options.map(({editorId, opcodes, contractId, contractRevision}) => ({editorId, opcodes, contractId, contractRevision})), [
    {editorId: 'owner.fixed.wait', opcodes: ['owner_wait'], contractId: 'turbowarp-owner.wait.fixed', contractRevision: 'fixed-inputs-v1'},
    {editorId: 'owner.fixed.setMode', opcodes: ['owner_setMode'], contractId: 'turbowarp-owner.setMode.fixed', contractRevision: 'fixed-inputs-v1'}
  ]);
  for (const option of options) assert.equal(createFixedInputEditor(option).saveContract, 'prepared-fixed-v1');
  assert.deepEqual(options[0].validationContext(), context);
  const {schemaBundle, control} = options[1].bindings[0];
  assert.deepEqual(control, {kind: 'enum', choices: [{value: 'lan', label: 'lan'}, {value: 'stun', label: 'stun'}]});
  assert.deepEqual(schemaBundle.identity, {ownerId: 'turbowarp-owner', contractId: 'setMode.MODE', revision: 'fixed-inputs-v1', variantId: 'fixed'});
  assert.equal(schemaBundle.root.retrievalUri, 'https://example.invalid/fixed.json?binding=setMode.MODE');
  assert.equal(schemaBundle.root.document, schemas.$defs.setMode.properties.MODE);
  assert.deepEqual(schemaBundle.root.artifact.source, {repository: 'turbowarp-owner',
    path: 'schemas/block-editor-fixed-inputs.schema.json', symbol: '/$defs/setMode/properties/MODE'});
});

test('saved number spellings are shown, and only strict new numbers are written', () => {
  const seconds = bindingOf(createFixedInputOwnerEditors(owner), 'SECONDS');
  for (const value of ['0x10', '+1', '001', '1.']) assert.equal(seconds.read(value), Number(value));
  for (const value of ['', ' ', 'NaN', 'Infinity', true]) assert.throws(() => seconds.read(value), TypeError);
  for (const value of ['-0', '1e2', '1.25']) assert.equal(seconds.encode(value, context), value);
  assert.equal(seconds.encode(-0, context), '-0');
  for (const value of ['', '0x10', '+1', '001', '1.', '.5', '1e', '1e999', NaN, null]) {
    assert.throws(() => seconds.encode(value, context), TypeError);
  }
});

test('candidates follow the bounds and lists of the schema', () => {
  const editors = createFixedInputOwnerEditors(owner);
  const issues = (argument, value) => bindingOf(editors, argument).validateCandidate(value, context, {}).length;
  for (const [argument, good, bad] of [
    ['SECONDS', ['0.1', '60'], ['0', '61', '', 'x']], ['COUNT', ['1', '20'], ['0', '1.5']],
    ['PAGE', ['1', '2'], ['3']], ['MODE', ['lan', 'stun'], ['LAN', '', 1]]
  ]) {
    for (const value of good) assert.equal(issues(argument, value), 0, `${argument} ${value}`);
    for (const value of bad) assert.equal(issues(argument, value), 1, `${argument} ${value}`);
  }
  assert.throws(() => bindingOf(editors, 'MODE').encode('LAN', context), TypeError);
});

test('an owner can show old spellings as choices and add rules of its own', () => {
  const seen = [];
  const editors = createFixedInputOwnerEditors({...owner,
    projectChoice: (opcode, argument, value) => `${opcode}.${argument}` === 'setMode.MODE' ? value.trim().toLowerCase() : value,
    validate: (opcode, argument, candidate) => {seen.push([opcode, argument, candidate]);return candidate !== '7';}
  });
  const mode = bindingOf(editors, 'MODE');
  assert.equal(mode.read(' STUN '), 'stun');
  assert.throws(() => mode.encode(' STUN ', context), TypeError);
  const count = bindingOf(editors, 'COUNT');
  assert.deepEqual(count.validateCandidate('0', context, {}), [{path: 'COUNT', message: 'Check this value before saving.'}]);
  assert.deepEqual(seen, [], 'the owner rule must not see a value the schema refuses');
  assert.equal(count.validateCandidate('7', context, {}).length, 1);
  assert.equal(count.validateCandidate('8', context, {}).length, 0);
  assert.deepEqual(seen, [['wait', 'COUNT', '7'], ['wait', 'COUNT', '8']]);
});

test('only visible blocks are registered, and an older GUI gets nothing', () => {
  const {register} = createFixedInputOwnerEditors(owner);
  for (const scratch of [undefined, {}, {gui: {}}, {gui: {blockEditors: {apiVersion: 2, registerFixedInputEditor() {}}}},
    {gui: {blockEditors: {apiVersion: 1}}}]) assert.equal(register(scratch, {}, blocks), undefined);
  const gui = host();
  const dispose = register(gui.scratch, gui.runtime, ['---', null, {blockType: 'label'}, {opcode: 'setMode'}]);
  assert.deepEqual(gui.active, ['owner.fixed.setMode']);
  dispose();
  assert.deepEqual(gui.active, []);
  register(gui.scratch, undefined, blocks)();
  assert.deepEqual(gui.active, []);
});

test('the editors come back for every project until the owner disposes them', () => {
  const gui = host();
  const dispose = createFixedInputOwnerEditors(owner).register(gui.scratch, gui.runtime, blocks);
  const all = ['owner.fixed.wait', 'owner.fixed.setMode'];
  for (let project = 0; project < 2; project++) {
    gui.emit('RUNTIME_DISPOSED');
    assert.deepEqual(gui.active, []);
    gui.emit('PROJECT_LOADED');
    gui.emit('PROJECT_LOADED');
    assert.deepEqual(gui.active, all);
  }
  dispose();
  dispose();
  assert.equal(gui.listening(), 0);
  gui.emit('PROJECT_LOADED');
  assert.deepEqual(gui.active, []);
});

test('a refused registration leaves nothing behind', () => {
  const {options} = createFixedInputOwnerEditors(owner);
  const gui = host({failAt: 2});
  assert.throws(() => registerFixedInputDefinitions(gui.scratch, gui.runtime, options()), /fixture/);
  assert.deepEqual(gui.active, []);
  assert.equal(gui.listening(), 0);
  const noRemover = host({remover: false});
  assert.throws(() => registerFixedInputDefinitions(noRemover.scratch, noRemover.runtime, options()), TypeError);
  const registered = host();
  assert.throws(() => registerFixedInputDefinitions(registered.scratch, {on() {throw new Error('listener');}}, options()), /listener/);
  assert.deepEqual(registered.active, []);
});

test('a refusal while a project loads does not fail the load, and the next project tries again', () => {
  const gui = host();
  const error = mock.method(console, 'error', () => {});
  try {
    registerFixedInputDefinitions(gui.scratch, gui.runtime, createFixedInputOwnerEditors(owner).options());
    gui.emit('RUNTIME_DISPOSED');
    gui.state.failAt = 4;
    assert.doesNotThrow(() => gui.emit('PROJECT_LOADED'));
    assert.deepEqual(gui.active, []);
    assert.equal(error.mock.callCount(), 1);
    gui.emit('PROJECT_LOADED');
    assert.equal(gui.active.length, 2);
  } finally {error.mock.restore();}
});

test('a changing palette registers what it shows, and nothing twice', () => {
  const gui = host();
  const scratch = {...gui.scratch, vm: {runtime: gui.runtime}};
  const registration = createFixedInputRegistration(scratch, createFixedInputOwnerEditors(owner).options);
  const all = ['owner_wait', 'owner_setMode'];
  registration.ensure([]);
  assert.equal(gui.listening(), 0);
  registration.ensure(all);
  registration.ensure(all);
  assert.deepEqual(gui.active, ['owner.fixed.wait', 'owner.fixed.setMode']);
  registration.ensure(['owner_setMode']);
  assert.deepEqual(gui.active, ['owner.fixed.setMode']);
  const other = host();
  scratch.gui = other.scratch.gui;
  registration.ensure(all);
  assert.deepEqual(gui.active, []);
  assert.equal(other.active.length, 2);
  registration.dispose();
  registration.ensure(all);
  assert.deepEqual(other.active, []);
  assert.equal(gui.listening(), 0);
  for (const missing of [undefined, null, false, {}]) createFixedInputRegistration(missing, () => []).ensure(all);
});

test('getInfo registers the editors when a project load failed or refused them', () => {
  const gui = host();
  const error = mock.method(console, 'error', () => {});
  try {
    const registration = createFixedInputRegistration({...gui.scratch, vm: {runtime: gui.runtime}},
      createFixedInputOwnerEditors(owner).options);
    const all = ['owner_wait', 'owner_setMode'];
    registration.ensure(all);
    gui.emit('RUNTIME_DISPOSED');
    registration.ensure(all);
    gui.emit('PROJECT_LOADED');
    assert.equal(gui.active.length, 2, 'registered before PROJECT_LOADED, and only once');
    gui.emit('RUNTIME_DISPOSED');
    gui.state.failAt = 6;
    gui.emit('PROJECT_LOADED');
    assert.deepEqual(gui.active, []);
    registration.ensure(all);
    assert.equal(gui.active.length, 2);
  } finally {error.mock.restore();}
});

test('waitForProject leaves the registration to PROJECT_LOADED, and still retries a refusal', () => {
  const gui = host();
  const error = mock.method(console, 'error', () => {});
  try {
    const registration = createFixedInputRegistration({...gui.scratch, vm: {runtime: gui.runtime}},
      createFixedInputOwnerEditors(owner).options, {waitForProject: true});
    const all = ['owner_wait', 'owner_setMode'];
    registration.ensure(all);
    gui.emit('RUNTIME_DISPOSED');
    registration.ensure(all);
    assert.deepEqual(gui.active, []);
    gui.state.failAt = 4;
    gui.emit('PROJECT_LOADED');
    assert.deepEqual(gui.active, []);
    registration.ensure(all);
    assert.equal(gui.active.length, 2);
  } finally {error.mock.restore();}
});
