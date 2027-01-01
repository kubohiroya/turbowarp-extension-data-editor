import assert from 'node:assert/strict';
import {mock, test} from 'node:test';
import {registerBlockEditors} from '../dist/index.js';

const METHODS = ['registerFixedInputEditor', 'registerSchemaBundle', 'registerSourceEditor'];

/** A GUI and a VM runtime that show what is registered and listened to. */
function host(methods = METHODS) {
  const listeners = new Map();
  const active = [];
  const state = {calls: 0, failAt: 0};
  const blockEditors = {apiVersion: 1};
  for (const method of methods) {
    blockEditors[method] = function (definition) {
      assert.equal(this, blockEditors);
      if (++state.calls === state.failAt) throw new Error('fixture');
      const entry = `${method}:${definition.editorId}`;
      assert.ok(!active.includes(entry), 'registered twice');
      active.push(entry);
      return () => {active.splice(active.indexOf(entry), 1);};
    };
  }
  return {
    active, state, scratch: {gui: {blockEditors}},
    runtime: {
      on: (event, listener) => {listeners.set(event, [...(listeners.get(event) ?? []), listener]);},
      off: (event, listener) => {listeners.set(event, (listeners.get(event) ?? []).filter(item => item !== listener));}
    },
    emit: event => {for (const listener of listeners.get(event) ?? []) listener();},
    listening: () => [...listeners.values()].flat().length
  };
}
const one = editorId => () => [{extensionId: 'owner', editorId, opcodes: ['owner_block']}];
const all = {fixedInputs: one('fixed'), schemaBundles: one('json'), sourceEditors: one('source')};
const names = ['registerFixedInputEditor:fixed', 'registerSchemaBundle:json', 'registerSourceEditor:source'];

test('the three kinds are registered together and come back for every project until disposed', () => {
  const gui = host();
  const editors = registerBlockEditors(gui.scratch, gui.runtime, all);
  for (let project = 0; project < 2; project++) {
    assert.deepEqual(gui.active, names);
    gui.emit('RUNTIME_DISPOSED');
    assert.deepEqual(gui.active, []);
    gui.emit('PROJECT_LOADED');
  }
  assert.deepEqual(gui.active, names);
  editors.dispose(); editors.dispose();
  gui.emit('PROJECT_LOADED');
  editors.refresh();
  assert.deepEqual([gui.active, gui.listening()], [[], 0]);
});

test('a kind is left out when the GUI lacks it or the extension does not use it', () => {
  const some = host(['registerFixedInputEditor', 'registerSchemaBundle']);
  registerBlockEditors(some.scratch, some.runtime, {schemaBundles: all.schemaBundles, sourceEditors: all.sourceEditors});
  assert.deepEqual(some.active, [names[1]]);
  for (const scratch of [undefined, {}, {gui: {}}, {gui: {blockEditors: {...some.scratch.gui.blockEditors, apiVersion: 2}}}]) {
    assert.equal(registerBlockEditors(scratch, some.runtime, all), undefined);
  }
  assert.equal(registerBlockEditors(some.scratch, some.runtime, {sourceEditors: all.sourceEditors}), undefined);
});

test('refresh takes the definitions of the moment, and waits while a project is replaced', () => {
  const gui = host();
  let language = 'en';
  const fixedInputs = mock.fn(() => one(language)());
  const editors = registerBlockEditors(gui.scratch, gui.runtime, {fixedInputs});
  language = 'ja';
  editors.refresh();
  assert.deepEqual(gui.active, ['registerFixedInputEditor:ja']);
  gui.emit('RUNTIME_DISPOSED');
  language = 'en';
  editors.refresh();
  assert.deepEqual([gui.active, fixedInputs.mock.callCount()], [[], 2]);
  gui.emit('PROJECT_LOADED');
  assert.deepEqual(gui.active, ['registerFixedInputEditor:en']);
});

test('a refusal leaves nothing behind, and does not fail the load of a project', () => {
  const first = host();
  first.state.failAt = 3;
  assert.throws(() => registerBlockEditors(first.scratch, first.runtime, all), /fixture/);
  assert.deepEqual([first.active, first.listening()], [[], 0]);

  const gui = host();
  const error = mock.method(console, 'error', () => {});
  try {
    const editors = registerBlockEditors(gui.scratch, gui.runtime, all);
    gui.emit('RUNTIME_DISPOSED');
    gui.state.failAt = gui.state.calls + 2;
    gui.emit('PROJECT_LOADED');
    assert.deepEqual([gui.active, error.mock.callCount()], [[], 1]);
    // Either the extension or the next project brings them back.
    editors.refresh();
    assert.deepEqual(gui.active, names);
    gui.state.failAt = gui.state.calls + 3;
    assert.throws(() => editors.refresh(), /fixture/);
    assert.deepEqual(gui.active, []);
    gui.emit('RUNTIME_DISPOSED'); gui.emit('PROJECT_LOADED');
    assert.deepEqual(gui.active, names);
  } finally {error.mock.restore();}
});

test('definitions that cannot be made leave the present editors alone', () => {
  const gui = host();
  let broken = false;
  const editors = registerBlockEditors(gui.scratch, gui.runtime, {
    fixedInputs: all.fixedInputs, sourceEditors: () => {if (broken) throw new Error('definitions'); return all.sourceEditors();}
  });
  broken = true;
  assert.throws(() => editors.refresh(), /definitions/);
  assert.deepEqual(gui.active, [names[0], names[2]]);
});
