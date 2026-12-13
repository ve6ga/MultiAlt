// Lazy-loaded i18n bootstrap: English keys are the strings themselves (plus the
// 20 short code->label overrides below), so startup loads <1 KB instead of
// ~10.5 MB of all 20 locale JSONs. Any other language loads on demand via dynamic
// import() the moment i18next.changeLanguage(lang) is called.
import i18next, { type Resource } from "i18next";
import { initReactI18next } from "react-i18next";

import { DEFAULT_LANGUAGE, SUPPORTED_LANGUAGES, applyDocumentLanguage, normalizeLanguage, type SupportedLanguage } from "./languages";

export {
  DEFAULT_LANGUAGE,
  LANGUAGE_OPTIONS,
  RTL_LANGUAGES,
  SUPPORTED_LANGUAGES,
  applyDocumentLanguage,
  htmlLangFor,
  isRtlLanguage,
  normalizeLanguage,
  type SupportedLanguage,
} from "./languages";

const EN_OVERRIDES: Record<string, string> = {
  "queued": "Queued",
  "launching": "Launching",
  "running": "Running",
  "restarting": "Restarting",
  "retry-backoff": "Waiting to retry",
  "waiting-rejoin": "Waiting for the next rejoin",
  "disconnected": "Disconnected",
  "disconnected-running": "Disconnected, client still open",
  "queued-player": "Main account queued",
  "running-player": "Main account running",
  "player-grace": "Main account grace period",
  "Walkthrough step {{current}} of {{total}}": "Step {{current}}/{{total}}",
  "avatars.errors.name": "Give the avatar a name (up to 60 characters)",
  "avatars.errors.required": "An avatar needs a shirt, pants and a body",
  "avatars.errors.tooMany": "An avatar can have at most 12 items",
  "avatars.errors.duplicate": "The same item is picked twice",
  "preset-accounts-all": "All",
  "preset-accounts-none": "None",
  "account-dropped": "Dropped",
  "account-closed": "Closed"
};

const LOCALE_LOADERS: Partial<Record<SupportedLanguage, () => Promise<{ default: Record<string, string> }>>> = {
  de: () => import("../locales/de/common.json"),
  pt: () => import("../locales/pt/common.json"),
  es: () => import("../locales/es/common.json"),
  fr: () => import("../locales/fr/common.json"),
  ru: () => import("../locales/ru/common.json"),
  tr: () => import("../locales/tr/common.json"),
  id: () => import("../locales/id/common.json"),
  ar: () => import("../locales/ar/common.json"),
  zh: () => import("../locales/zh/common.json"),
  ja: () => import("../locales/ja/common.json"),
  ko: () => import("../locales/ko/common.json"),
  it: () => import("../locales/it/common.json"),
  pl: () => import("../locales/pl/common.json"),
  uk: () => import("../locales/uk/common.json"),
  vi: () => import("../locales/vi/common.json"),
  th: () => import("../locales/th/common.json"),
  hi: () => import("../locales/hi/common.json"),
  fil: () => import("../locales/fil/common.json"),
  "zh-TW": () => import("../locales/zh-TW/common.json"),
};

/** Live map of loaded catalogs (starts with only `en` overrides; other languages populate on demand). */
export const CATALOGS: Record<SupportedLanguage, Record<string, string>> = Object.fromEntries(
  SUPPORTED_LANGUAGES.map((lang) => [lang, lang === "en" ? EN_OVERRIDES : {}])
) as Record<SupportedLanguage, Record<string, string>>;

const loadedLanguages = new Set<SupportedLanguage>(["en"]);

/** Lazily loads a locale chunk and registers it with i18next. */
export async function ensureLanguageLoaded(lang: SupportedLanguage): Promise<void> {
  if (loadedLanguages.has(lang)) return;
  const loader = LOCALE_LOADERS[lang];
  if (!loader) return;
  const mod = await loader();
  CATALOGS[lang] = mod.default;
  i18next.addResourceBundle(lang, "translation", mod.default, true, true);
  loadedLanguages.add(lang);
}

const resources: Resource = {
  en: { translation: EN_OVERRIDES },
};

i18next.on("languageChanged", (lng) => applyDocumentLanguage(lng));

void i18next.use(initReactI18next).init({
  resources,
  lng: DEFAULT_LANGUAGE,
  fallbackLng: DEFAULT_LANGUAGE,
  supportedLngs: [...SUPPORTED_LANGUAGES],
  defaultNS: "translation",
  ns: ["translation"],
  keySeparator: false,
  nsSeparator: false,
  returnNull: false,
  returnEmptyString: false,
  interpolation: { escapeValue: false },
  react: { useSuspense: false },
});

// Wrap changeLanguage so every existing caller transparently loads the locale chunk first.
const rawChangeLanguage = i18next.changeLanguage.bind(i18next);
i18next.changeLanguage = (async (lng?: string, callback?: Parameters<typeof rawChangeLanguage>[1]) => {
  const target = normalizeLanguage(lng);
  await ensureLanguageLoaded(target);
  return rawChangeLanguage(target, callback);
}) as typeof i18next.changeLanguage;

export default i18next;
