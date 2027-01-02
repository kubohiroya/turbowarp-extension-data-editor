import {parseFixedNumberInput} from './fixed-input-schema.js';
import type {FixedInputBinding} from './fixed-input-editor.js';
import type {FixedBlockSnapshot, FixedInputControl} from './fixed-input-types.js';
import type {SchemaBundle} from './schema-types.js';
import type {LiteralValue} from './types.js';

export interface FixedInputBindingOptions {
  readonly argument: string;
  readonly schemaBundle: SchemaBundle;
  readonly label?: string;
  /** See `FixedInputControl.help`. */
  readonly help?: string;
  /**
   * A rule the schema cannot state. `snapshot` already holds every new value of this save. A rule
   * that throws refuses the value, as `fixedNumberAt` does when the other input is a reporter.
   */
  readonly validate?: (candidate: LiteralValue, snapshot: FixedBlockSnapshot) => boolean;
}
export interface FixedChoiceBindingOptions extends FixedInputBindingOptions {
  readonly choices: NonNullable<FixedInputControl['choices']>;
  /** Shows a saved spelling as the choice it stands for. It never changes what is saved. */
  readonly normalize?: (value: string) => string;
}

/** Reads a saved number. Spellings such as `001` are projections only; blank and nonfinite text throws. */
export function readFixedNumber(value: unknown): number {
  if ((typeof value !== 'string' && typeof value !== 'number') ||
      (typeof value === 'string' && value.trim() === '')) throw new TypeError('Invalid numeric projection.');
  const number = Number(value);
  if (!Number.isFinite(number)) throw new TypeError('Invalid numeric projection.');
  return number;
}

/** The text of a literal input. Throws for a reporter, which an editor never evaluates. */
export function fixedTextAt(snapshot: FixedBlockSnapshot, argument: string): string {
  const slot = snapshot.arguments[argument];
  if (!slot || slot.kind !== 'literal') throw new TypeError('A related literal is required.');
  return String(slot.value);
}
/** The number of a literal input. Throws for a reporter and for text that is no number. */
export function fixedNumberAt(snapshot: FixedBlockSnapshot, argument: string): number {
  return readFixedNumber(fixedTextAt(snapshot, argument));
}

const validateCandidate = (
  {argument, validate}: FixedInputBindingOptions, accepts: (candidate: LiteralValue) => unknown
): FixedInputBinding['validateCandidate'] => (candidate, _context, snapshot) => {
  try {
    if (accepts(candidate) && (!validate || validate(candidate, snapshot))) return [];
  } catch {/* A value the rules cannot read is refused below. */}
  return [{path: argument, message: 'Check this value before saving.'}];
};
const labelled = ({label, help}: FixedInputBindingOptions) =>
  ({...(label === undefined ? {} : {label}), ...(help === undefined ? {} : {help})});

/** A number input: old spellings are shown, and only a strict new number is written. */
export function fixedNumberBinding(options: FixedInputBindingOptions): FixedInputBinding {
  return {
    argument: options.argument, schemaBundle: options.schemaBundle,
    control: {kind: 'number', ...labelled(options)},
    read: readFixedNumber,
    encode(value) {
      const parsed = parseFixedNumberInput(value);
      if (parsed.kind !== 'valid') throw new TypeError('Invalid new number.');
      return parsed.token;
    },
    validateCandidate: validateCandidate(options, candidate => {
      readFixedNumber(candidate);
      return true;
    })
  };
}

/** A closed list of values. An unknown saved value is shown as it is until a choice replaces it. */
export function fixedChoiceBinding(options: FixedChoiceBindingOptions): FixedInputBinding {
  const {choices, normalize = (value: string) => value} = options;
  const known = (value: unknown) => choices.some(choice => choice.value === value);
  return {
    argument: options.argument, schemaBundle: options.schemaBundle,
    control: {kind: 'enum', ...labelled(options), choices},
    read(value) {
      if (typeof value !== 'string') throw new TypeError('Invalid string projection.');
      const choice = normalize(value);
      return known(choice) ? choice : value;
    },
    encode(value) {
      if (typeof value !== 'string' || !known(value)) throw new TypeError('Invalid new enum value.');
      return value;
    },
    validateCandidate: validateCandidate(options, known)
  };
}
