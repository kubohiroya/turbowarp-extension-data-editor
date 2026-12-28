import * as React from 'react';
import {basicKeywordTitle, BASIC_PROPERTY_TYPES} from './json-schema-authoring.js';
import {showsJapanese} from './language.js';
import type {FixedInputViewMessages} from './fixed-input-view.js';
import type {JsonObject, JsonValue, Renames} from './types.js';

/** One property of an object schema. `rule` keeps every keyword, including those the table does not show. */
interface Row {
  readonly name: string;
  /** The name before the edit; a new row has none. */
  readonly was?: string;
  readonly rule: JsonObject;
  readonly required: boolean;
  /** The position in `required`, so an edit elsewhere does not reorder it. */
  readonly order?: number;
  /** `items` only belongs to an array. It is kept here while another type is selected. */
  readonly items?: JsonValue;
}

/** Marks a buffer that holds table rows. It is not JSON, so the session refuses to save it. */
const DRAFT = 'table:';
const record = (value: unknown): value is JsonObject => !!value && typeof value === 'object' && !Array.isArray(value);
const propertiesOf = (schema: JsonObject): JsonObject => record(schema.properties) ? schema.properties : {};
const requiredOf = (schema: JsonObject): readonly JsonValue[] => Array.isArray(schema.required) ? schema.required : [];

/** Whether a schema the basic form can hold also fits the table, which has no row for an undeclared or nameless property. */
export function fitsSchemaTable(value: JsonValue | undefined): boolean {
  if (!record(value)) return false;
  const properties = propertiesOf(value);
  return !Object.hasOwn(properties, '') && requiredOf(value).every(name => Object.hasOwn(properties, String(name)));
}

export const isSchemaTableDraft = (buffer: string | undefined): boolean => buffer?.startsWith(DRAFT) === true;

function readRows(schema: JsonObject, buffer: string | undefined, renames: Renames = []): readonly Row[] {
  if (buffer !== undefined && isSchemaTableDraft(buffer)) return JSON.parse(buffer.slice(DRAFT.length)) as Row[];
  const required = requiredOf(schema);
  return Object.entries(propertiesOf(schema)).map(([name, rule]) => {
    const order = required.indexOf(name);
    // A name that is free again after a rename belongs to a new row.
    const was = renames.find(([, to]) => to === name)?.[0] ?? (renames.some(([from]) => from === name) ? undefined : name);
    return {name, ...(was === undefined ? {} : {was}), rule: rule as JsonObject, required: order >= 0, ...(order >= 0 ? {order} : {})};
  });
}

function writeRows(schema: JsonObject, rows: readonly Row[]): JsonObject {
  const {required: _, ...rest} = schema;
  const last = rows.length + requiredOf(schema).length;
  const required = rows.filter(row => row.required).sort((a, b) => (a.order ?? last) - (b.order ?? last)).map(row => row.name);
  return {...rest, properties: Object.fromEntries(rows.map(row => [row.name, row.rule])), ...(required.length ? {required} : {})};
}

function withType(row: Row, type: string): Row {
  const {items: shown, ...rule} = row.rule;
  const {items: kept, ...rest} = row;
  const items = shown ?? kept;
  if (type === 'array') return {...rest, rule: {...rule, type, ...(items === undefined ? {} : {items})}};
  return {...rest, rule: {...rule, type}, ...(items === undefined ? {} : {items})};
}

let nextTableId = 0;

/** Edits the properties of an object schema as rows of name, type and required. */
export function SchemaTable({label, schema, buffer, renames, disabled, messages, onChange}: {
  label: string; schema: JsonObject; buffer: string | undefined; disabled: boolean; messages: FixedInputViewMessages;
  /** `draft` is set while the rows cannot be saved; the schema then stays as it was. */
  onChange: (schema: JsonObject, draft: string | undefined, renames: Renames | undefined) => void;
  /** What was renamed so far, or undefined when an edit elsewhere lost track of it. */
  renames: Renames | undefined;
}): React.ReactElement {
  const source = isSchemaTableDraft(buffer) ? buffer! : JSON.stringify(schema);
  // An object puts number-like names first, so the rows keep their own order while they are edited.
  const [state, setState] = React.useState(() => ({source, rows: readRows(schema, buffer, renames)}));
  const rows = state.source === source ? state.rows : readRows(schema, buffer, renames);
  const body = React.useRef<HTMLTableSectionElement>(null);
  const added = React.useRef(false);
  React.useEffect(() => {
    if (!added.current) return;
    added.current = false;
    body.current?.querySelector<HTMLInputElement>('tr[data-schema-row]:last-of-type input')?.focus();
  });
  const errorOf = (row: Row, all: readonly Row[]): string | undefined => row.name === '' ? messages.emptyName
    : all.filter(other => other.name === row.name).length > 1 ? messages.duplicateName : undefined;
  const change = (next: readonly Row[]): void => {
    const draft = next.some(row => errorOf(row, next)) ? DRAFT + JSON.stringify(next) : undefined;
    const written = draft === undefined ? writeRows(schema, next) : schema;
    setState({source: draft ?? JSON.stringify(written), rows: next});
    onChange(written, draft, renames && next.flatMap(({was, name}) => was === undefined || was === name ? [] : [[was, name] as const]));
  };
  const replace = (index: number, row: Row): void => change(rows.map((old, at) => at === index ? row : old));
  const [nameId] = React.useState(() => `block-editor-schema-table-${++nextTableId}`);
  return <div className="block-editor-schema-table">
    {rows.length > 0 && <table aria-label={label}>
      <thead><tr><th scope="col">{messages.columnName}</th><th scope="col">{messages.columnType}</th>
        <th scope="col">{messages.columnRequired}</th><td /></tr></thead>
      <tbody ref={body}>{rows.map((row, index) => {
        const error = errorOf(row, rows);
        const others = Object.keys(row.rule).filter(key => key !== 'type').map(key => basicKeywordTitle(key, showsJapanese()));
        const about = (column: string): string => `${row.name || index + 1} ${column}`;
        const noteId = `${nameId}-${index}`;
        return <tr key={index} data-schema-row="">
          <td><input type="text" spellCheck={false} aria-label={about(messages.columnName)} value={row.name} disabled={disabled}
            aria-invalid={error ? true : undefined} aria-describedby={error || others.length ? noteId : undefined}
            onChange={event => replace(index, {...row, name: event.target.value})} />
            {(error || others.length > 0) && <div id={noteId}>
              {error && <p className="block-editor-fixed-error">{error}</p>}
              {others.length > 0 && <p className="block-editor-schema-table-more">{messages.moreSettings}{' '}{others.join(', ')}</p>}
            </div>}</td>
          <td><select aria-label={about(messages.columnType)} value={String(row.rule.type)} disabled={disabled}
            onChange={event => replace(index, withType(row, event.target.value))}>
            {BASIC_PROPERTY_TYPES.map(type => <option key={type} value={type}>{type}</option>)}
          </select></td>
          <td><input type="checkbox" aria-label={about(messages.columnRequired)} checked={row.required} disabled={disabled}
            onChange={event => replace(index, {...row, required: event.target.checked})} /></td>
          <td><button type="button" title={messages.removeRow} aria-label={about(messages.removeRow)} disabled={disabled}
            onClick={() => change(rows.filter((_row, at) => at !== index))}>{'\u00D7'}</button></td>
        </tr>;
      })}</tbody>
    </table>}
    <button type="button" data-schema-add="" disabled={disabled} onClick={() => {
      added.current = true;
      change([...rows, {name: '', rule: {type: 'string'}, required: true}]);
    }}>{messages.addRow}</button>
  </div>;
}
