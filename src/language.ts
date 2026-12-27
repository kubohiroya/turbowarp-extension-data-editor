let hostLanguage: string | undefined;

/** The host's display language, which may differ from the page's and the browser's. */
export function setDisplayLanguage(language: string | undefined): void {
  hostLanguage = language;
}

/** Whether to show Japanese: the host's language, then the page's, `?lang=` and the browser's. */
export function showsJapanese(doc: Document | undefined = globalThis.document): boolean {
  const win = doc?.defaultView;
  const language = hostLanguage || doc?.documentElement.lang ||
    (win && new URLSearchParams(win.location.search).get('lang')) || win?.navigator.language;
  return !language || language.startsWith('ja');
}

/** The strings the forms draw themselves; schema titles and descriptions stay untouched. */
export const text = (ja: string, en: string): string => showsJapanese() ? ja : en;
