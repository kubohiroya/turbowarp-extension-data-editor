import {text} from './language.js';
import type {FixedInputRange} from './fixed-input-types.js';

const numericKeywords = ['minimum', 'exclusiveMinimum', 'maximum', 'exclusiveMaximum', 'multipleOf'] as const;

/** The limits a number schema states at its top level. Anything else it checks is not described. */
export function fixedInputRange(schema: unknown): FixedInputRange | undefined {
  if (!schema || typeof schema !== 'object' || Array.isArray(schema)) return undefined;
  const source = schema as Record<string, unknown>;
  if (source.type !== 'number' && source.type !== 'integer') return undefined;
  const range: {-readonly [K in keyof FixedInputRange]: FixedInputRange[K]} = {};
  if (source.type === 'integer') range.integer = true;
  for (const keyword of numericKeywords) {
    const limit = source[keyword];
    // The largest exact integers are a technical limit, not a rule worth reading.
    if (typeof limit === 'number' && Math.abs(limit) < Number.MAX_SAFE_INTEGER) range[keyword] = limit;
  }
  return Object.keys(range).length ? Object.freeze(range) : undefined;
}

/** One sentence in the display language, such as `3以上20以下の整数` or `An integer from 3 to 20`. */
export function describeFixedInputRange(range: FixedInputRange): string {
  const {integer, minimum, exclusiveMinimum, maximum, exclusiveMaximum, multipleOf} = range;
  const ja: string[] = [];
  const en: string[] = [];
  const upper = maximum !== undefined || exclusiveMaximum !== undefined;
  if (minimum !== undefined) ja.push(`${minimum}以上`);
  if (exclusiveMinimum !== undefined) ja.push(`${exclusiveMinimum}より${upper ? '大きく' : '大きい'}`);
  if (maximum !== undefined) ja.push(`${maximum}以下`);
  if (exclusiveMaximum !== undefined) ja.push(`${exclusiveMaximum}未満`);
  const simple = minimum !== undefined && maximum !== undefined && exclusiveMinimum === undefined && exclusiveMaximum === undefined;
  if (simple) en.push(`from ${minimum} to ${maximum}`);
  else {
    if (minimum !== undefined) en.push(`at least ${minimum}`);
    if (exclusiveMinimum !== undefined) en.push(`greater than ${exclusiveMinimum}`);
    if (maximum !== undefined) en.push(`at most ${maximum}`);
    if (exclusiveMaximum !== undefined) en.push(`less than ${exclusiveMaximum}`);
  }
  const multipleJa = multipleOf === undefined ? '' : `（${multipleOf}の倍数）`;
  const multipleEn = multipleOf === undefined ? '' : ` (a multiple of ${multipleOf})`;
  const limits = ja.join('');
  // 「以上」「以下」「未満」 need の before the noun; 「より大きい」 does not.
  const join = !limits || limits.endsWith('大きい') ? '' : 'の';
  return text(`${limits}${join}${integer ? '整数' : '数値'}${multipleJa}`,
    `${integer ? 'An integer' : 'A number'}${en.length ? ` ${en.join(' and ')}` : ''}${multipleEn}`);
}
