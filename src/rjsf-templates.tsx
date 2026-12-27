import * as React from 'react';
import {text} from './language.js';
import {ObjectLayout, useCommonLayout} from './layout-view.js';
import {resolveEditorLayout} from './layout.js';
import {FormHelp, propertyLabel} from './form-presentation.js';
import type {ArrayFieldTemplateItemType, ArrayFieldTemplateProps, ArrayFieldTitleProps, DescriptionFieldProps, FieldTemplateProps, IconButtonProps, ObjectFieldTemplateProps, WidgetProps,
  WrapIfAdditionalTemplateProps} from '@rjsf/utils';

const ItemNumber = React.createContext(1);
const PropertyKey = React.createContext<string | undefined>(undefined);

function errorCount(value: unknown): number {
  if (!value || typeof value !== 'object') return 0;
  if (Array.isArray(value)) return value.length;
  return Object.values(value).reduce<number>((count, child) => count + errorCount(child), 0);
}

/** Reuse the v5 object template's title, description and add-property controls. */
export function layoutObjectTemplate(DefaultTemplate: React.ComponentType<ObjectFieldTemplateProps>) {
  return function LayoutObject(props: ObjectFieldTemplateProps): React.ReactElement {
    const enabled = useCommonLayout();
    const title = enabled && !props.schema.title && !props.uiSchema?.['ui:title'] ? propertyLabel(props.title) : props.title;
    const view = {...props, title};
    const knownFields = [...new Set([...Object.keys(props.schema.properties ?? {}), ...props.properties.map(property => property.name)])];
    const resolution = enabled ? resolveEditorLayout(props.uiSchema, knownFields) : {kind: 'absent'} as const;
    if (resolution.kind === 'absent') return <DefaultTemplate {...view} />;
    if (resolution.kind === 'invalid') return <><p role="status" data-layout-diagnostic="">{text('レイアウトを適用できません', 'The layout cannot be applied')}: {resolution.diagnostic}</p><DefaultTemplate {...props} /></>;
    const content = <ObjectLayout key="__editor_layout__" ui={props.uiSchema} knownFields={knownFields} fallback={null} fields={props.properties.map(property => ({
      name: property.name, content: property.content, errors: errorCount(props.errorSchema?.[property.name])
    }))} />;
    return <DefaultTemplate {...view} properties={[{name: '__editor_layout__', content, hidden: false, disabled: !!props.disabled, readonly: !!props.readonly}]} />;
  };
}

export function compactDescriptionTemplate(DefaultTemplate: React.ComponentType<DescriptionFieldProps>) {
  return function CompactDescription(props: DescriptionFieldProps): React.ReactElement {
    const enabled = useCommonLayout();
    return enabled && typeof props.description === 'string' ? <FormHelp id={props.id} description={props.description} /> : <DefaultTemplate {...props} />;
  };
}

export function compactArrayTitleTemplate(DefaultTemplate: React.ComponentType<ArrayFieldTitleProps>) {
  return function CompactArrayTitle(props: ArrayFieldTitleProps): React.ReactElement {
    const enabled = useCommonLayout();
    if (!enabled || !props.title || props.schema.title || props.uiSchema?.['ui:title']) return <DefaultTemplate {...props} />;
    return <DefaultTemplate {...props} title={propertyLabel(props.title)} />;
  };
}

export function compactArrayTemplate(DefaultTemplate: React.ComponentType<ArrayFieldTemplateProps>) {
  return function CompactArray(props: ArrayFieldTemplateProps): React.ReactElement {
    const enabled = useCommonLayout();
    return <><DefaultTemplate {...props} />{enabled && props.items.length === 0 && <p className="editor-form-hint">{text('項目なし', 'No items')}</p>}</>;
  };
}

/** Boolean widgets own their visible label instead of using the surrounding FieldTemplate. */
export function compactCheckboxWidget(DefaultWidget: React.ComponentType<WidgetProps>) {
  return function CompactCheckbox(props: WidgetProps): React.ReactElement {
    const enabled = useCommonLayout();
    const label = enabled && !props.schema.title && !props.uiSchema?.['ui:title'] && !props.options.title ? propertyLabel(props.label) : props.label;
    return <DefaultWidget {...props} label={label} />;
  };
}

/** Keep the property key out of the value's visible label. */
export function valueFieldTemplate(DefaultTemplate: React.ComponentType<FieldTemplateProps>, flag: string) {
  return function ValueField(props: FieldTemplateProps): React.ReactElement {
    const enabled = useCommonLayout();
    if (!(flag in props.schema)) return <DefaultTemplate {...props} label={enabled && !props.schema.title && !props.uiSchema?.['ui:title'] ? propertyLabel(props.label) : props.label} />;
    return <PropertyKey.Provider value={props.label}>
      <DefaultTemplate {...props} label={text('値', 'Value')} />
    </PropertyKey.Provider>;
  };
}

/** Keep RJSF's object layout while numbering each editable additional property. */
export function numberedObjectTemplate(DefaultTemplate: React.ComponentType<ObjectFieldTemplateProps>, flag: string) {
  return function ObjectItems(props: ObjectFieldTemplateProps): React.ReactElement {
    let number = 0;
    const properties = props.properties.map(property => {
      const schema = props.schema.properties?.[property.name];
      if (!schema || typeof schema !== 'object' || !(flag in schema) || property.hidden) return property;
      return {...property, content: <ItemNumber.Provider key={property.name} value={++number}>
        {property.content}
      </ItemNumber.Provider>};
    });
    return <DefaultTemplate {...props} properties={properties} />;
  };
}

export function additionalItemTemplate(flag: string) {
  return function AdditionalItem(props: WrapIfAdditionalTemplateProps): React.ReactElement {
    const number = React.useContext(ItemNumber);
    const propertyKey = React.useContext(PropertyKey);
    const {id, classNames, style, children, schema, label, disabled, readonly, onKeyChange, onDropPropertyClick} = props;
    if (!(flag in schema)) return <div className={classNames} style={style}>{children}</div>;
    const key = propertyKey ?? label;
    return <div className={classNames} style={style} data-block-editor-item="">
      <div data-block-editor-item-heading="">
        <span>{text(`・項目${number}`, `・Item ${number}`)}</span>
        <ItemMenu disabled={disabled || readonly} onClick={onDropPropertyClick(key)} />
      </div>
      <div data-block-editor-pair-row="">
        <label htmlFor={`${id}-key`}>{text('キー', 'Key')}</label>
        <input id={`${id}-key`} type="text" defaultValue={key} disabled={disabled} readOnly={readonly}
          onBlur={event => onKeyChange(event.target.value)} />
      </div>
      <div data-block-editor-pair-row="">{children}</div>
    </div>;
  };
}

/** Deletion is available only after explicitly opening the item's menu. */
export function ItemMenu({disabled, onClick}: Pick<IconButtonProps, 'disabled' | 'onClick'>): React.ReactElement {
  const [open, setOpen] = React.useState(false);
  const container = React.useRef<HTMLDivElement>(null);
  const trigger = React.useRef<HTMLButtonElement>(null);
  const item = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => {
    if (!open) return;
    item.current?.focus();
    const closeOutside = (event: MouseEvent) => {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    };
    // RJSF and its host modal have separate React roots. Stop Escape before either root delegates it.
    const keepEscapeInMenu = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229) return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      trigger.current?.focus();
    };
    const menu = container.current;
    menu?.addEventListener('keydown', keepEscapeInMenu);
    document.addEventListener('mousedown', closeOutside);
    return () => {
      menu?.removeEventListener('keydown', keepEscapeInMenu);
      document.removeEventListener('mousedown', closeOutside);
    };
  }, [open]);
  React.useEffect(() => { if (disabled) setOpen(false); }, [disabled]);
  return <div data-block-editor-item-menu="" ref={container} onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false);
  }} onKeyDown={event => {
    if (event.key === 'Escape' && open && !event.nativeEvent.isComposing && event.keyCode !== 229) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      trigger.current?.focus();
    } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      if (open) item.current?.focus();
      else if (!disabled) setOpen(true);
    }
  }}>
    <button aria-label={text('項目のメニュー', 'Item menu')} aria-haspopup="menu" aria-expanded={open && !disabled}
      disabled={disabled} ref={trigger} type="button" onClick={() => setOpen(!open)}>…</button>
    {open && !disabled ? <div role="menu" aria-label={text('項目の操作', 'Item actions')}>
      <button ref={item} role="menuitem" type="button" onClick={event => {
        setOpen(false);
        trigger.current?.focus();
        onClick?.(event);
      }}>{text('🗑️この項目を削除', '🗑️Delete this item')}</button>
    </div> : null}
  </div>;
}

export function AddItemButton({disabled, onClick, className}: IconButtonProps): React.ReactElement {
  return <button className={className} data-block-editor-add-item="" disabled={disabled}
    type="button" onClick={onClick}>{text('➕項目を追加', '➕Add item')}</button>;
}

export function ArrayItem(props: ArrayFieldTemplateItemType): React.ReactElement {
  const {children, className, disabled, readonly, index, hasMoveUp, hasMoveDown, hasCopy,
    hasRemove, onReorderClick, onCopyIndexClick, onDropIndexClick} = props;
  const locked = disabled || readonly;
  return <div className={className} data-block-editor-item="">
    <div data-block-editor-item-heading="">
      <span>{text(`・項目${index + 1}`, `・Item ${index + 1}`)}</span>
      <div data-block-editor-item-actions="">
        {hasMoveUp || hasMoveDown ? <>
          <button aria-label={text('項目を上へ移動', 'Move item up')} disabled={locked || !hasMoveUp} type="button"
            onClick={onReorderClick(index, index - 1)}>↑</button>
          <button aria-label={text('項目を下へ移動', 'Move item down')} disabled={locked || !hasMoveDown} type="button"
            onClick={onReorderClick(index, index + 1)}>↓</button>
        </> : null}
        {hasCopy ? <button disabled={locked} type="button" onClick={onCopyIndexClick(index)}>{text('項目を複製', 'Duplicate item')}</button> : null}
        {hasRemove ? <ItemMenu disabled={locked} onClick={onDropIndexClick(index)} /> : null}
      </div>
    </div>
    {children}
  </div>;
}
