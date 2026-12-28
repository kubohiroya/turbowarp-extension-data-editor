// A block that keeps its values in its mutation is made again on save, on the pinned VM and Scratch Blocks.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {chromium, expect, type Page} from '@playwright/test';
import {serveEditorRuntime} from '@kubohiroya/turbowarp-plus-editor-test-runtime';

const dialog = (page: Page) => page.getByRole('dialog').filter({has: page.locator('[data-block-editor-save]')});
/** The script as the workspace and the VM each hold it. IDs of new shadows are left out. */
const state = (page: Page) => page.evaluate(() => {
    const {vm, workspace} = (globalThis as any).fixed.host;
    const drawn = workspace.getBlockById('hat');
    const names = (inputs: [string, string, boolean][]) => inputs.map(([input, text, shadow]) => `${input}=${text}${shadow ? '' : '!'}`).join(' ');
    const {_blocks: blocks} = vm.editingTarget.blocks;
    const held = blocks.hat;
    const textOf = (item: any) => JSON.parse(item.mutationToDom().getAttribute('blockInfo')).text;
    const at = drawn.getRelativeToSurfaceXY();
    const shown = {title: textOf(drawn), at: [Math.round(at.x), Math.round(at.y)], next: drawn.getNextBlock()?.id, comment: drawn.comment?.getText(),
        inputs: names(drawn.inputList.flatMap((input: any) => {
            const plugged = input.connection?.targetBlock();
            return plugged ? [[input.name, textOf(plugged), plugged.isShadow()]] : [];
        }))};
    const comment = vm.editingTarget.comments[held.comment];
    const saved = {title: held.mutation.blockInfo.text, at: [Math.round(held.x), Math.round(held.y)], next: held.next, comment: comment?.text,
        inputs: names(Object.values<any>(held.inputs).map(input => [input.name, blocks[input.block].mutation.blockInfo.text, blocks[input.block].shadow]))};
    return {shown, saved, count: Object.keys(blocks).length, tops: workspace.getTopBlocks().length};
});
/** The value in the script: what it says in the code area and in the VM, and what it covers. */
const used = (page: Page) => page.evaluate(() => {
    const {vm, workspace} = (globalThis as any).fixed.host;
    const {_blocks: blocks} = vm.editingTarget.blocks;
    const {block, shadow} = blocks.step.inputs.VALUE;
    const drawn = workspace.getBlockById('step').getInputTargetBlock('VALUE');
    return [drawn.id, JSON.parse(drawn.mutationToDom().getAttribute('blockInfo')).title, block,
        blocks[block].mutation.blockInfo.title, blocks[shadow]?.fields.TEXT.value];
});
const both = (over: object = {}) => ({title: 'on start', at: [40, 60], next: 'step', comment: 'about the hat', inputs: 'ARG1=a ARG2=b', ...over});
const expectState = async (page: Page, over: object, count: number) => {
    // Events reach the VM on a timer after an undo.
    await expect.poll(async () => (await state(page)).saved).toEqual(both(over));
    assert.deepEqual(await state(page), {shown: both(over), saved: both(over), count, tops: 1});
};
const history = (page: Page, redo: boolean) => page.evaluate(again => (globalThis as any).fixed.host.workspace.undo(again), redo);

async function load(t: any) {
    const server = await serveEditorRuntime({script: fileURLToPath(new URL('./page.ts', import.meta.url))});
    const browser = await chromium.launch();
    t.after(async () => { await browser.close(); await server.close(); });
    const page = await browser.newPage({viewport: {width: 1280, height: 900}});
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    t.after(() => assert.deepEqual(errors, []));
    await page.goto(server.url);
    await page.evaluate(() => (globalThis as any).setup('stored'));
    await expect(page.locator('.blocklyBlockCanvas [data-id="hat"]')).toHaveCount(1);
    return page;
}
const open = async (page: Page) => {
    const icon = page.getByRole('button', {name: 'Edit block', exact: true});
    await icon.focus(); await page.keyboard.press('Enter');
    // The dialog moves the focus into itself once it is shown; type after that.
    await expect(field(page, 'TITLE')).toBeFocused();
};
const field = (page: Page, name: string) => dialog(page).getByRole('textbox', {name, exact: true});
const save = (page: Page) => dialog(page).getByRole('button', {name: 'Save', exact: true}).click();

test('a save makes the block again in place, and one undo and one redo cover all of it', async t => {
    const page = await load(t);
    await expectState(page, {}, 6);
    await open(page);
    await expect(field(page, 'TITLE')).toHaveValue('start');
    await expect(field(page, 'NAMES')).toHaveValue('a,b');
    await field(page, 'TITLE').fill('finish'); await field(page, 'NAMES').fill('a,c,d');
    await save(page); await expect(dialog(page)).toHaveCount(0);
    const changed = {title: 'on finish', inputs: 'ARG1=a ARG2=c ARG3=d'};
    await expectState(page, changed, 7);
    assert.deepEqual(await used(page), ['used', 'finish', 'used', 'finish', 'covered']);
    // The argument that stayed is the same block.
    assert.equal(await page.evaluate(() => (globalThis as any).fixed.host.vm.editingTarget.blocks._blocks.hat.inputs.ARG1.block), 'arg-a');
    await history(page, false); await expectState(page, {}, 6);
    await history(page, true); await expectState(page, changed, 7);
    await history(page, false); await expectState(page, {}, 6);
    assert.deepEqual(await used(page), ['used', 'start', 'used', 'start', 'covered']);
    // It can be edited again.
    await open(page);
    await field(page, 'NAMES').fill(''); await save(page); await expect(dialog(page)).toHaveCount(0);
    await expectState(page, {inputs: ''}, 4);
});

test('a save that fails, or changes nothing, leaves the block as it was', async t => {
    const page = await load(t);
    const undoable = () => page.evaluate(() => (globalThis as any).fixed.host.workspace.undoStack_.length);
    const before = await undoable();
    await open(page); await save(page); await expect(dialog(page)).toHaveCount(0);
    for (const title of ['unwritable', 'broken']) {
        await open(page);
        await field(page, 'TITLE').fill(title); await save(page);
        await expect(dialog(page)).toContainText('Failed');
        await dialog(page).getByRole('button', {name: 'Cancel', exact: true}).click();
        await expectState(page, {}, 6);
    }
    assert.equal(await undoable(), before);
    // An edit made while the dialog is open wins.
    await open(page);
    await field(page, 'TITLE').fill('late');
    await page.evaluate(() => (globalThis as any).fixed.host.workspace.getBlockById('hat').moveBy(10, 0));
    await page.waitForFunction(() => Math.round((globalThis as any).fixed.host.vm.editingTarget.blocks._blocks.hat.x) === 50);
    await save(page);
    await expect(dialog(page)).toContainText('Conflict');
    await expectState(page, {at: [50, 60]}, 6);
});
