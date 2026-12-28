/**
 * The TurboWarp Plus distribution of the block editor: its strings in English and Japanese, the
 * capabilities it exposes, and how it attaches to and renders in the Plus GUI.
 *
 * The Plus Editor used to keep this in its own `site/block-editor`. It belongs with the editor it
 * configures, so a host only wires it up: it passes the dialog stylesheet it bundles and adds
 * `plus.css` (global class names) to its page.
 */

import React from 'react';
import {createBlockEditorService} from './rjsf.js';
import {setDisplayLanguage} from './language.js';
import type {FixedInputViewMessages} from './fixed-input-view.js';
import {BlockEditorDialog} from './react.js';
import {attachTurboWarpBlockEditors} from './turbowarp.js';

/** The part of react-intl's `intl` these strings use. */
export interface PlusIntl {
    /** The language the forms' own strings follow; without it they follow the page. */
    readonly locale?: string;
    formatMessage(descriptor: {id: string; defaultMessage: string; description?: string}, values?: Record<string, string>): string;
}
type DialogMessages = Record<string, string>;

export const fixedMessages = (intl: PlusIntl): FixedInputViewMessages => ({
    reset: intl.formatMessage({id: 'tw.blockEditor.fixed.reset',
        defaultMessage: 'Reset',
        description: 'Reset one fixed input to its declared reset value'}),
    readOnly: intl.formatMessage({id: 'tw.blockEditor.fixed.readOnly',
        defaultMessage: 'This input cannot be edited safely.',
        description: 'A fixed input is read only'}),
    unverified: intl.formatMessage({id: 'tw.blockEditor.fixed.unverified',
        defaultMessage: 'The expression is retained without evaluation. Its runtime validity has not been checked.',
        description: 'A retained reporter expression is not evaluated by the editor'}),
    currentValue: intl.formatMessage({id: 'tw.blockEditor.fixed.currentValue',
        defaultMessage: 'Current value',
        description: 'The raw captured value of a fixed input'}),
    colorPicker: intl.formatMessage({id: 'tw.blockEditor.fixed.colorPicker',
        defaultMessage: 'color picker',
        description: 'Accessible name of a fixed color picker'}),
    invalidValue: intl.formatMessage({id: 'tw.blockEditor.fixed.invalidValue',
        defaultMessage: 'Check this value before saving.',
        description: 'A fixed input is invalid'}),
    inactiveDraft: intl.formatMessage({id: 'tw.blockEditor.fixed.inactiveDraft',
        defaultMessage: 'Hidden edits are retained in this dialog and will not be saved while hidden.',
        description: 'A hidden fixed input has unsaved edits'}),
    ready: intl.formatMessage({id: 'tw.blockEditor.fixed.ready',
        defaultMessage: 'Ready',
        description: 'A JSON input has no problem'}),
    needsAttention: intl.formatMessage({id: 'tw.blockEditor.fixed.needsAttention',
        defaultMessage: 'Needs attention',
        description: 'A JSON input has a problem'}),
    modes: intl.formatMessage({id: 'tw.blockEditor.fixed.modes',
        defaultMessage: 'mode',
        description: 'Follows the name of a JSON input in the accessible name of its tabs'}),
    modeName: intl.formatMessage({id: 'tw.blockEditor.fixed.modeName',
        defaultMessage: 'Name',
        description: 'Tab that chooses a named value'}),
    modeBasic: intl.formatMessage({id: 'tw.blockEditor.fixed.modeBasic',
        defaultMessage: 'Basic',
        description: 'Tab that edits a JSON input in a form'}),
    modeTable: intl.formatMessage({id: 'tw.blockEditor.fixed.modeTable',
        defaultMessage: 'Table', description: 'The table form of a JSON input'}),
    columnName: intl.formatMessage({id: 'tw.blockEditor.fixed.columnName',
        defaultMessage: 'Name', description: 'The table form of a JSON input'}),
    columnType: intl.formatMessage({id: 'tw.blockEditor.fixed.columnType',
        defaultMessage: 'Type', description: 'The table form of a JSON input'}),
    columnRequired: intl.formatMessage({id: 'tw.blockEditor.fixed.columnRequired',
        defaultMessage: 'Required', description: 'The table form of a JSON input'}),
    addRow: intl.formatMessage({id: 'tw.blockEditor.fixed.addRow',
        defaultMessage: 'Add a row', description: 'The table form of a JSON input'}),
    removeRow: intl.formatMessage({id: 'tw.blockEditor.fixed.removeRow',
        defaultMessage: 'Remove', description: 'The table form of a JSON input'}),
    emptyName: intl.formatMessage({id: 'tw.blockEditor.fixed.emptyName',
        defaultMessage: 'Enter a name.', description: 'The table form of a JSON input'}),
    duplicateName: intl.formatMessage({id: 'tw.blockEditor.fixed.duplicateName',
        defaultMessage: 'This name is already used.', description: 'The table form of a JSON input'}),
    moreSettings: intl.formatMessage({id: 'tw.blockEditor.fixed.moreSettings',
        defaultMessage: 'Also set in Basic:', description: 'The table form of a JSON input'}),
    startTable: intl.formatMessage({id: 'tw.blockEditor.fixed.startTable',
        defaultMessage: 'Start a schema as a table', description: 'The table form of a JSON input'}),
    tableUnfit: intl.formatMessage({id: 'tw.blockEditor.fixed.tableUnfit',
        defaultMessage: 'The table cannot show this value. Edit it in Basic or Expert.', description: 'The table form of a JSON input'}),
    modeExpert: intl.formatMessage({id: 'tw.blockEditor.fixed.modeExpert',
        defaultMessage: 'Expert',
        description: 'Tab that edits a JSON input as text'}),
    basicUnfit: intl.formatMessage({id: 'tw.blockEditor.fixed.basicUnfit',
        defaultMessage: 'This value uses features the basic form cannot show. It is shown read-only; edit it in Expert.',
        description: 'The basic form cannot hold this value'}),
    startBasic: intl.formatMessage({id: 'tw.blockEditor.fixed.startBasic',
        defaultMessage: 'Start a basic schema',
        description: 'Button that replaces an empty or named value with a new schema'}),
    invalidJson: intl.formatMessage({id: 'tw.blockEditor.fixed.invalidJson',
        defaultMessage: 'This is not valid JSON yet.',
        description: 'The JSON text cannot be parsed'}),
    noNames: intl.formatMessage({id: 'tw.blockEditor.fixed.noNames',
        defaultMessage: 'No names are defined.',
        description: 'There is no named value to choose'})
});

export const dialogMessages = (intl: PlusIntl): DialogMessages => ({
        title: intl.formatMessage({
            id: 'tw.blockEditor.title', defaultMessage: 'Edit block', description: 'Block editor dialog title'
        }),
        saving: intl.formatMessage({
            id: 'tw.blockEditor.saving', defaultMessage: 'Saving…', description: 'Block editor save is pending'
        }),
        cancel: intl.formatMessage({
            id: 'tw.blockEditor.cancel', defaultMessage: 'Cancel', description: 'Cancel block editing'
        }),
        save: intl.formatMessage({
            id: 'tw.blockEditor.save', defaultMessage: 'Save', description: 'Save block editing'
        }),
        saveAll: intl.formatMessage({
            id: 'tw.blockEditor.saveAll', defaultMessage: 'Save all', description: 'Save all block forms'
        }),
        update: intl.formatMessage({
            id: 'tw.blockEditor.update', defaultMessage: 'Update',
            description: 'Save button when the block already differs from its palette defaults'
        }),
        noChanges: intl.formatMessage({
            id: 'tw.blockEditor.noChanges', defaultMessage: 'No changes',
            description: 'Why Update is disabled: nothing changed'
        }),
        // The dialog fills {count} itself, so it passes through formatting unchanged.
        fixToSave: intl.formatMessage({
            id: 'tw.blockEditor.fixToSave', defaultMessage: 'Fix {count} problems to save',
            description: 'Why the save button is disabled; {count} is the number of problems'
        }, {count: '{count}'}),
        structureError: intl.formatMessage({
            id: 'tw.blockEditor.structureError',
            defaultMessage: 'This hierarchy is invalid or exceeds 500 blocks or 32 levels. No blocks were saved.',
            description: 'A hierarchy cannot be opened safely'
        }),
        conflict: intl.formatMessage({
            id: 'tw.blockEditor.conflict',
            defaultMessage: 'This block changed. Close this dialog and open it again.',
            description: 'Block editor conflict message'
        }),
        failed: intl.formatMessage({
            id: 'tw.blockEditor.failed',
            defaultMessage: 'The block could not be edited. Close this dialog and try again.',
            description: 'Block editor failure message'
        }),
        invalidInput: intl.formatMessage({
            id: 'tw.blockEditor.fixed.invalidValue',
            defaultMessage: 'Check this value before saving.',
            description: 'A fixed input is invalid'
        }),
        structuralNode: intl.formatMessage({
            id: 'tw.blockEditor.structuralNode',
            defaultMessage: 'No form for this block; its nested blocks are included.',
            description: 'An intermediate structural block without an editor'
        })
    });

/** The translations of every message above, for the host's locale data. */
export const plusBlockEditorTranslations: Readonly<Record<'en' | 'ja', Readonly<Record<string, string>>>> = Object.freeze({
    "ja": {
        "tw.blockEditor.open": "ブロックを編集",
        "tw.blockEditor.title": "ブロックを編集",
        "tw.blockEditor.conflict": "ブロックが変更されています。閉じて、もう一度開いてください。",
        "tw.blockEditor.failed": "ブロックを編集できませんでした。閉じて、もう一度試してください。",
        "tw.blockEditor.cancel": "キャンセル",
        "tw.blockEditor.save": "保存",
        "tw.blockEditor.saving": "保存中…",
        "tw.blockEditor.saveAll": "すべて保存",
        "tw.blockEditor.update": "更新",
        "tw.blockEditor.noChanges": "変更はありません",
        "tw.blockEditor.fixToSave": "{count}件の問題を直すと保存できます",
        "tw.blockEditor.structuralNode": "このブロックにフォームはありません。内側のブロックは編集対象に含まれます。",
        "tw.blockEditor.structureError": "不正な階層、または500ブロック・深さ32の上限超過のため開けません。保存は行われていません。",
        "tw.blockEditor.fixed.reset": "リセット",
        "tw.blockEditor.fixed.readOnly": "この入力は編集できません。",
        "tw.blockEditor.fixed.unverified": "式の実行時の有効性は未検証です。",
        "tw.blockEditor.fixed.currentValue": "現在の値",
        "tw.blockEditor.fixed.colorPicker": "色を選択",
        "tw.blockEditor.fixed.invalidValue": "保存する前に値を確認してください。",
        "tw.blockEditor.fixed.inactiveDraft": "非表示の編集内容はこの画面で保持されます。非表示のまま保存しても反映されません。",
        "tw.blockEditor.fixed.ready": "問題なし",
        "tw.blockEditor.fixed.needsAttention": "確認が必要",
        "tw.blockEditor.fixed.modes": "の編集方法",
        "tw.blockEditor.fixed.modeName": "名前",
        "tw.blockEditor.fixed.modeBasic": "基本",
        "tw.blockEditor.fixed.modeExpert": "詳細",
        "tw.blockEditor.fixed.basicUnfit": "基本のフォームでは表しきれない内容を含むため、ここでは表示だけします。「詳細」で編集してください。",
        "tw.blockEditor.fixed.startBasic": "基本のフォームで Schema を作る",
        "tw.blockEditor.fixed.invalidJson": "まだ正しい JSON になっていません。",
        "tw.blockEditor.fixed.noNames": "定義された名前はありません。",
        "tw.blockEditor.fixed.modeTable": "表",
        "tw.blockEditor.fixed.columnName": "名前",
        "tw.blockEditor.fixed.columnType": "型",
        "tw.blockEditor.fixed.columnRequired": "必須",
        "tw.blockEditor.fixed.addRow": "行を追加",
        "tw.blockEditor.fixed.removeRow": "削除",
        "tw.blockEditor.fixed.emptyName": "名前を入力してください。",
        "tw.blockEditor.fixed.duplicateName": "同じ名前があります。",
        "tw.blockEditor.fixed.moreSettings": "「基本」で設定済み：",
        "tw.blockEditor.fixed.startTable": "表で Schema を作る",
        "tw.blockEditor.fixed.tableUnfit": "この内容は表では表せません。「基本」か「詳細」で編集してください。"
    },
    "en": {
        "tw.blockEditor.open": "Edit block",
        "tw.blockEditor.title": "Edit block",
        "tw.blockEditor.conflict": "This block changed. Close this dialog and open it again.",
        "tw.blockEditor.failed": "The block could not be edited. Close this dialog and try again.",
        "tw.blockEditor.cancel": "Cancel",
        "tw.blockEditor.save": "Save",
        "tw.blockEditor.saving": "Saving…",
        "tw.blockEditor.saveAll": "Save all",
        "tw.blockEditor.update": "Update",
        "tw.blockEditor.noChanges": "No changes",
        "tw.blockEditor.fixToSave": "Fix {count} problems to save",
        "tw.blockEditor.structuralNode": "No form for this block; its nested blocks are included.",
        "tw.blockEditor.structureError": "This hierarchy is invalid or exceeds 500 blocks or 32 levels. No blocks were saved.",
        "tw.blockEditor.fixed.reset": "Reset",
        "tw.blockEditor.fixed.readOnly": "This input cannot be edited safely.",
        "tw.blockEditor.fixed.unverified": "The expression is retained without evaluation. Its runtime validity has not been checked.",
        "tw.blockEditor.fixed.currentValue": "Current value",
        "tw.blockEditor.fixed.colorPicker": "color picker",
        "tw.blockEditor.fixed.invalidValue": "Check this value before saving.",
        "tw.blockEditor.fixed.inactiveDraft": "Hidden edits are retained in this dialog and will not be saved while hidden.",
        "tw.blockEditor.fixed.ready": "Ready",
        "tw.blockEditor.fixed.needsAttention": "Needs attention",
        "tw.blockEditor.fixed.modes": "mode",
        "tw.blockEditor.fixed.modeName": "Name",
        "tw.blockEditor.fixed.modeBasic": "Basic",
        "tw.blockEditor.fixed.modeExpert": "Expert",
        "tw.blockEditor.fixed.basicUnfit": "This value uses features the basic form cannot show. It is shown read-only; edit it in Expert.",
        "tw.blockEditor.fixed.startBasic": "Start a basic schema",
        "tw.blockEditor.fixed.invalidJson": "This is not valid JSON yet.",
        "tw.blockEditor.fixed.noNames": "No names are defined.",
        "tw.blockEditor.fixed.modeTable": "Table",
        "tw.blockEditor.fixed.columnName": "Name",
        "tw.blockEditor.fixed.columnType": "Type",
        "tw.blockEditor.fixed.columnRequired": "Required",
        "tw.blockEditor.fixed.addRow": "Add a row",
        "tw.blockEditor.fixed.removeRow": "Remove",
        "tw.blockEditor.fixed.emptyName": "Enter a name.",
        "tw.blockEditor.fixed.duplicateName": "This name is already used.",
        "tw.blockEditor.fixed.moreSettings": "Also set in Basic:",
        "tw.blockEditor.fixed.startTable": "Start a schema as a table",
        "tw.blockEditor.fixed.tableUnfit": "The table cannot show this value. Edit it in Basic or Expert."
    }
});

/** The global class names `plus.css` defines. */
export const plusBlockEditorClassNames = Object.freeze({
    theme: 'tw-plus-block-editor',
    dark: 'tw-plus-block-editor-dark',
    commonLayout: 'tw-plus-block-editor-layout'
});

/** Expose every capability provided by the installed artifact, without URL gating. */
/** The optional capabilities a host may find on an artifact's registration API. */
export type PlusBlockEditorCapabilities = {readonly registerSourceEditor?: unknown; readonly registerFixedInputEditor?: unknown};

export const exposeBlockEditorAPI = <T extends object>(api: T): T & PlusBlockEditorCapabilities => {
    const visible: Record<string, unknown> = {...(api as Record<string, unknown>)};
    let changed = false;
    for (const key of ['registerSourceEditor', 'registerFixedInputEditor']) {
        if (typeof (api as Record<string, unknown>)[key] !== 'function' && key in api) {
            delete visible[key];
            changed = true;
        }
    }
    return changed ? Object.freeze(visible) as T : api;
};

/**
 * Build the wiring, so a test can hand in its own entry points.
 * @param parts `styles` is the dialog stylesheet the host bundles (`react/styles.css`);
 * `createService`, `attach` and `dialog` are for tests and default to the real ones.
 * @returns `createService`, `attach` and `render`.
 */
export const createPlusBlockEditor = ({
    styles,
    createService = createBlockEditorService as (options: any) => any,
    attach = attachTurboWarpBlockEditors as (options: any) => any,
    dialog = BlockEditorDialog as unknown as React.ComponentType<any>
}: {styles?: unknown; createService?: (options: any) => any; attach?: (options: any) => any; dialog?: React.ComponentType<any>} = {}) => Object.freeze({
    /**
     * The editing service for one VM. The GUI supplies its current Intl context; this
     * distribution owns the messages and the API compatibility.
     */
    createService: ({getIntl, fixedInputMessages}: {getIntl?: () => PlusIntl | undefined; fixedInputMessages?: unknown} = {}) => {
        const service = createService({
            commonLayout: true,
            fixedInputs: true,
            fixedInputMessages: fixedInputMessages || (() => {
                const intl = getIntl?.();
                return intl ? fixedMessages(intl) : {};
            })
        });
        return {...service, api: exposeBlockEditorAPI(service.api)};
    },
    /** Put the editors on a workspace, covering nested blocks and fixed inputs. */
    attach: (context: Record<string, unknown>) => attach({enabled: true, descendants: true, ...context}),
    /** Render the dialog inside the GUI's own modal frame, which arrives as `ModalComponent`. */
    render: ({intl, ...props}: {intl?: PlusIntl; className?: string; messages?: unknown; [key: string]: unknown}) => {
        // The forms render in their own React roots, out of reach of the GUI's Intl context.
        setDisplayLanguage(intl?.locale);
        return React.createElement(dialog, {
            styles,
            ...props,
            className: `${plusBlockEditorClassNames.theme} ${plusBlockEditorClassNames.commonLayout} ${props.className || ''}`,
            messages: intl ? dialogMessages(intl) : props.messages
        });
    }
});
