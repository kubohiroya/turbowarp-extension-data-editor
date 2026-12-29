import type {RJSFValidationError} from '@rjsf/utils';
import {showsJapanese} from './language.js';
import type {ValidationIssue} from './types.js';

const typeNames: Readonly<Record<string, string>> = {
  string: '文字列', number: '数値', integer: '整数', boolean: '真偽値', object: 'オブジェクト', array: '配列', null: 'null'
};
const comparisons: Readonly<Record<string, string>> = {'>=': '以上', '<=': '以下', '>': 'より大きい値', '<': 'より小さい値'};

/** Each sentence also reads on after 「label」は. Unknown keywords keep the validator's own message. */
function japanese(keyword: string | undefined, params: Record<string, unknown>): string | undefined {
  const {limit} = params;
  switch (keyword) {
    case 'type': {
      const types = (Array.isArray(params.type) ? params.type : String(params.type).split(',')).map(String);
      return `${types.map(type => typeNames[type] ?? type).join('か')}にしてください`;
    }
    case 'minimum': case 'maximum': case 'exclusiveMinimum': case 'exclusiveMaximum': {
      const comparison = comparisons[String(params.comparison)];
      return comparison && `${limit}${comparison}にしてください`;
    }
    case 'multipleOf': return `${params.multipleOf}の倍数にしてください`;
    case 'minLength': return `${limit}文字以上にしてください`;
    case 'maxLength': return `${limit}文字以下にしてください`;
    case 'minItems': return `項目を${limit}個以上にしてください`;
    case 'maxItems': return `項目を${limit}個以下にしてください`;
    case 'minProperties': return `プロパティを${limit}個以上にしてください`;
    case 'maxProperties': return `プロパティを${limit}個以下にしてください`;
    case 'uniqueItems': return '同じ値を2回以上入れないでください';
    case 'pattern': return `決められた書き方（${params.pattern}）に合わせてください`;
    case 'format': return `決められた形式（${params.format}）に合わせてください`;
    case 'enum': return '決められた値の中から選んでください';
    case 'const': return `${JSON.stringify(params.allowedValue)}にしてください`;
    case 'required': return '入力してください';
    case 'additionalProperties': return `「${params.additionalProperty}」というプロパティを使えません`;
    case 'anyOf': case 'oneOf': return '決められた形のどれかに合わせてください';
    default: return undefined;
  }
}

/** The field's title, or its path, as RJSF wrote it into the English sentence. */
function labelOf(error: RJSFValidationError): string {
  const {name, message = '', params, stack = ''} = error;
  if (name === 'required') return /'([^]*)'$/.exec(message)?.[1] ?? String(params?.missingProperty ?? '');
  const subject = stack.endsWith(message) ? stack.slice(0, stack.length - message.length).trim() : '';
  return /^'([^]*)'$/.exec(subject)?.[1] ?? subject.replace(/^\./, '');
}

/** RJSF's `transformErrors`: only the wording changes, never which errors there are or where. */
export function localizeErrors(errors: RJSFValidationError[]): RJSFValidationError[] {
  if (!showsJapanese()) return errors;
  return errors.map(error => {
    const message = japanese(error.name, (error.params ?? {}) as Record<string, unknown>);
    if (message === undefined) return error;
    const label = labelOf(error);
    return {...error, message, stack: label ? `「${label}」は${message}` : message};
  });
}

const issueMessages: Readonly<Record<string, string>> = {
  'Input format is invalid.': '入力の形式が正しくありません。',
  'Input variant is not recognized.': '入力の種類を判別できません。',
  'Input must be a JSON-compatible value.': 'JSONで表せる値にしてください。',
  'Value does not satisfy the schema.': '値が決まりに合っていません。',
  'Value does not satisfy the owner input rules.': '値が機能拡張の決まりに合っていません。'
};

/** The fixed sentences of `toValidationIssues`, whose own output stays language-independent. */
export const localizeIssues = (issues: readonly ValidationIssue[]): readonly ValidationIssue[] =>
  showsJapanese() ? issues.map(issue => ({...issue, message: issueMessages[issue.message] ?? issue.message})) : issues;
