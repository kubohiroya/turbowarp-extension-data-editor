// Reporters as the opened block (#136) and arguments an editor only reads (#137), on real ScratchBlocks and VM.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {BlockEditorStructureError} from '@kubohiroya/turbowarp-extension-data-editor';
import {fixture, makeDefinition, ScratchBlocks} from './fixtures/editor-block-host.ts';

const icon = {type: 'field_image', src: 'data:image/svg+xml,<svg/>', width: 40, height: 40};
const value = name => ({type: 'input_value', name});
const define = (opcode, json) => {
    ScratchBlocks.Blocks[opcode] = {init() { this.jsonInit({colour: '#087f8c', ...json}); }};
};
for (const [opcode, output] of [['story_call', 'String'], ['story_check', 'Boolean']]) {
    define(opcode, {message0: '%1 call %2 with %3', args0: [icon, value('NAME'), value('ARGS')], output});
}
define('story_menu_names', {message0: '%1', output: 'String',
    args0: [{type: 'field_dropdown', name: 'names', options: [['add', 'add'], ['greet', 'greet']]}]});
define('story_inline', {message0: '%1 call %2 with %3', output: 'String',
    args0: [icon, {type: 'field_dropdown', name: 'NAME', options: [['add', 'add'], ['greet', 'greet']]}, value('ARGS')]});
define('story_wrap', {message0: '%1 wrap %2', args0: [icon, value('ARGS')],
    message1: 'body %1', args1: [{type: 'input_statement', name: 'BODY'}], previousStatement: null, nextStatement: null});

const text = (id, content) => `<shadow type="text" id="${id}"><field name="TEXT">${content}</field></shadow>`;
const args = `<value name="ARGS">${text('args', '{}')}</value>`;
const call = (opcode, name = text('fn', 'add')) =>
    `<block type="${opcode}" id="scene"><value name="NAME">${name}</value>${args}</block>`;
const plugged = {
    story_call: inner => `<block type="data_setvariableto" id="outer"><value name="VALUE">${inner}</value></block>`,
    story_check: inner => `<block type="control_if" id="outer"><value name="CONDITION">${inner}</value></block>`
};
const setup = (t, xml, overrides = {}) => {
    const f = fixture(t, {enableDescendants: true, xmlText: `<xml>${xml}</xml>`, definition: makeDefinition({
        opcodes: ['story_call', 'story_check', 'story_inline', 'story_wrap'], editableArguments: ['ARGS'],
        read: snapshot => ({args: (snapshot.arguments.ARGS as {value: string}).value}),
        createPatch: draft => [{argument: 'ARGS', value: draft.args as string}], ...overrides})});
    return {...f, openTree: () => f.registry.openDescendants(f.reference, f.host)};
};

for (const opcode of ['story_call', 'story_check']) {
    for (const [place, wrap] of [['standalone', xml => xml], ['plugged into a block', plugged[opcode]]] as const) {
        test(`${opcode} opens and saves from its own icon when ${place}`, async t => {
            const f = setup(t, wrap(call(opcode)));
            const parent = f.block.getParent();
            assert.equal(parent?.id, place === 'standalone' ? undefined : 'outer');
            const session = f.openTree();
            assert.deepEqual(session.getNodes().map(node => node.reference.blockId), ['scene']);
            session.getEditor('scene').setDraft({args: '{"a":1}'});
            assert.deepEqual(await session.save(), {status: 'saved', changed: true});
            assert.equal(f.vmValue('args'), '{"a":1}');
            assert.equal(f.dirty(), 1);
            assert.equal(f.block.getParent(), parent);
            f.workspace.undo(false);
            ScratchBlocks.Events.fireNow_();
            assert.equal(f.vmValue('args'), '{}');
        });
    }
}

test('a reporter below the opened block is still an invalid hierarchy', t => {
    const f = setup(t, `<block type="story_wrap" id="scene">${args}<statement name="BODY">` +
        '<block type="control_stop" id="child"/></statement></block>');
    assert.equal(f.openTree().getNodes().length, 2);
    // Blockly refuses this connection, so give the real child block an output instead.
    const child = f.workspace.getBlockById('child');
    child.outputConnection = {};
    assert.throws(() => f.openTree(), error => error instanceof BlockEditorStructureError && error.code === 'invalid-structure');
    child.outputConnection = null;
});

const contextOf = f => f.openTree()?.getEditor('scene').getSnapshot().contextArguments;
test('context arguments read text and menu literals, and a reporter there does not block editing', async t => {
    const overrides = {contextArguments: ['NAME']};
    const menu = '<shadow type="story_menu_names" id="fn"><field name="names">greet</field></shadow>';
    assert.deepEqual(contextOf(setup(t, call('story_call'), overrides)), {NAME: {kind: 'literal', value: 'add'}});
    assert.deepEqual(contextOf(setup(t, call('story_call', menu), overrides)), {NAME: {kind: 'literal', value: 'greet'}});
    assert.deepEqual(contextOf(setup(t, `<block type="story_inline" id="scene"><field name="NAME">greet</field>${args}</block>`,
        overrides)), {NAME: {kind: 'literal', value: 'greet'}});
    assert.equal(contextOf(setup(t, call('story_call'))), undefined);

    const f = setup(t, call('story_call', '<block type="operator_join" id="join"/>'), overrides);
    // The icon opens only when every slot in `arguments` is a literal, so NAME must stay out of it.
    const snapshot = f.host.readBlock(f.reference);
    assert.deepEqual(Object.keys(snapshot.arguments), ['ARGS']);
    assert.deepEqual(snapshot.contextArguments, {NAME: {kind: 'reporter'}});
    const session = f.openTree();
    session.getEditor('scene').setDraft({args: '{"b":2}'});
    assert.deepEqual(await session.save(), {status: 'saved', changed: true});
    assert.equal(f.vmValue('args'), '{"b":2}');
});

test('a context argument cannot be written, and changing it ends the session it was opened with', async t => {
    const f = setup(t, call('story_call'), {contextArguments: ['NAME'],
        createPatch: () => [{argument: 'NAME', value: 'forged'}]});
    const refused = f.openTree();
    assert.equal((await refused.save()).status, 'failed');
    assert.equal(f.vmValue('fn'), 'add');
    refused.cancel();
    const tree = f.openTree();
    f.field('fn').setValue('greet');
    ScratchBlocks.Events.fireNow_();
    assert.equal(tree.getState().status, 'invalidated');
    assert.deepEqual(contextOf(f), {NAME: {kind: 'literal', value: 'greet'}});
});
