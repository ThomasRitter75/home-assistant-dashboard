import type { HomeAssistant } from "../ha-types";
import { languages } from "./languages";
import en from "./languages/en.json";

export type TranslationKey = keyof typeof en;
type Placeholders = Record<string, string | number>;

const fallbackLanguage = "en";

// HA number format setting → locale used for Intl.NumberFormat
const numberFormatLocales: Record<string, string | undefined> = {
    system: undefined,
    comma_decimal: "en-US",
    decimal_comma: "de-DE",
    space_comma: "fr-FR",
    quote_decimal: "de-CH",
    none: "en-US",
};

/**
 * Picks the best matching translation for a language code.
 * Order: exact match ("pt-BR"), case-insensitive match, Chinese script,
 * Norwegian variants, base language ("pt"), then English.
 */
export function resolveLanguage(code: string | undefined): string {
    if (!code) {
        return fallbackLanguage;
    }
    if (Object.hasOwn(languages, code)) {
        return code;
    }
    const lower = code.toLowerCase();
    const caseInsensitive = Object.keys(languages).find((name) => name.toLowerCase() === lower);
    if (caseInsensitive) {
        return caseInsensitive;
    }
    if (lower.startsWith("zh")) {
        return /hant|tw|hk|mo/.test(lower) ? "zh-Hant" : "zh-Hans";
    }
    if (lower === "no" || lower === "nn") {
        return "nb";
    }
    const base = lower.split(/[-_]/)[0];
    if (Object.hasOwn(languages, base)) {
        return base;
    }
    return fallbackLanguage;
}

/** Language the user selected in their Home Assistant profile. */
export function hassLanguage(hass?: HomeAssistant): string | undefined {
    return hass?.locale?.language ?? hass?.language;
}

/** Language before `hass` is available, e.g. when registering the card picker. */
export function documentLanguage(): string | undefined {
    return document.documentElement.lang || navigator.language;
}

/** Translated text for a key, with `{name}` placeholders filled in. */
export function localize(
    language: string | undefined,
    key: TranslationKey,
    placeholders: Placeholders = {},
): string {
    const translations = languages[resolveLanguage(language)];
    let text = translations?.[key] ?? en[key] ?? key;
    for (const [name, value] of Object.entries(placeholders)) {
        text = text.replaceAll(`{${name}}`, String(value));
    }
    return text;
}

/** Base names of plural keys: en.json has "<base>_one" and "<base>_other". */
export type PluralKey = TranslationKey extends infer Key
    ? Key extends `${infer Base}_other`
        ? Base
        : never
    : never;

const pluralRules = new Map<string, Intl.PluralRules>();

/**
 * Translated text with the plural form for `count`, e.g. "1 Licht an" or
 * "3 Lichter an". Keys are "<base>_<category>" with the categories of
 * Intl.PluralRules; "<base>_other" always exists as the fallback.
 */
export function tn(
    hass: HomeAssistant | undefined,
    base: PluralKey,
    count: number,
    placeholders: Placeholders = {},
): string {
    const language = resolveLanguage(hassLanguage(hass));
    let rules = pluralRules.get(language);
    if (!rules) {
        rules = new Intl.PluralRules(language);
        pluralRules.set(language, rules);
    }
    const translations: Record<string, string | undefined> = languages[language] ?? {};
    const english: Record<string, string | undefined> = en;
    const key = `${base}_${rules.select(count)}`;
    const other = `${base}_other`;
    let text = translations[key] ?? translations[other] ?? english[key] ?? english[other] ?? other;
    const values = { count: formatNumber(hass, count), ...placeholders };
    for (const [name, value] of Object.entries(values)) {
        text = text.replaceAll(`{${name}}`, String(value));
    }
    return text;
}

/** Shortcut for cards: translated text in the user's HA language. */
export function t(
    hass: HomeAssistant | undefined,
    key: TranslationKey,
    placeholders?: Placeholders,
): string {
    return localize(hassLanguage(hass), key, placeholders);
}

/** Formats a number following the user's HA number format setting. */
export function formatNumber(
    hass: HomeAssistant | undefined,
    value: number,
    options: Intl.NumberFormatOptions = {},
): string {
    const setting = hass?.locale?.number_format ?? "language";
    const locale = Object.hasOwn(numberFormatLocales, setting)
        ? numberFormatLocales[setting]
        : hassLanguage(hass);
    const formatOptions = { ...options };
    if (setting === "none") {
        formatOptions.useGrouping = false;
    }
    try {
        return new Intl.NumberFormat(locale, formatOptions).format(value);
    } catch {
        // Unknown locale tag: fall back to the browser default
        return new Intl.NumberFormat(undefined, formatOptions).format(value);
    }
}

// Languages that put a space before "%", as in HA's frontend
// (src/common/translations/blank_before_percent.ts)
const blankBeforePercent = new Set(["cs", "de", "fi", "fr", "sk", "sv"]);

/** "%" with a non-breaking space before it where the language wants one. */
export function percentSuffix(hass: HomeAssistant | undefined): string {
    return blankBeforePercent.has(resolveLanguage(hassLanguage(hass))) ? "\u00a0%" : "%";
}

/** Formats 0–100 as a whole percentage, e.g. "47 %" in German and "47%" in English. */
export function formatPercent(hass: HomeAssistant | undefined, value: number): string {
    return `${formatNumber(hass, value, { maximumFractionDigits: 0 })}${percentSuffix(hass)}`;
}

/**
 * Time zone for dates, like HA's frontend: the browser's zone when the user
 * chose "local" (the default) and the browser does not report UTC, otherwise
 * the server's zone.
 */
export function resolveTimeZone(hass: HomeAssistant | undefined): string | undefined {
    const browser = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const server = hass?.config?.time_zone;
    if (hass?.locale?.time_zone === "server" || browser === "UTC") {
        return server ?? browser;
    }
    return browser;
}

function dateFormatter(
    hass: HomeAssistant | undefined,
    options: Intl.DateTimeFormatOptions,
    locale = hassLanguage(hass),
    timeZone = resolveTimeZone(hass),
): Intl.DateTimeFormat {
    try {
        return new Intl.DateTimeFormat(locale, { ...options, timeZone });
    } catch {
        // Unknown locale or time zone: fall back to the browser defaults
        return new Intl.DateTimeFormat(undefined, options);
    }
}

function formatDate(
    hass: HomeAssistant | undefined,
    date: Date,
    options: Intl.DateTimeFormatOptions,
    locale?: string,
    timeZone?: string,
): string {
    return dateFormatter(hass, options, locale, timeZone).format(date);
}

/** Formats a time of day following the user's HA time format setting. */
export function formatTime(hass: HomeAssistant | undefined, date: Date): string {
    const setting = hass?.locale?.time_format;
    const options: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit" };
    if (setting === "12" || setting === "24") {
        options.hour12 = setting === "12";
    }
    return formatDate(hass, date, options, setting === "system" ? undefined : hassLanguage(hass));
}

/** Short or long weekday name of a "YYYY-MM-DD" day key, e.g. "Mo" or "Montag". */
export function formatWeekday(
    hass: HomeAssistant | undefined,
    key: string,
    style: "short" | "long" = "short",
): string {
    // Noon UTC of that day, formatted in UTC: the same weekday everywhere
    const date = new Date(`${key}T12:00:00Z`);
    return formatDate(hass, date, { weekday: style }, hassLanguage(hass), "UTC");
}

/**
 * Date with weekday, day and month in the user's language and time zone:
 * long "Sonntag, 6. Dezember", short "So, 6. Dez". The short form drops the
 * abbreviation dot of weekday and month, as in the design; abbreviations
 * with more than one dot (e.g. Thai "ธ.ค.") stay as they are.
 */
export function formatLongDate(
    hass: HomeAssistant | undefined,
    date: Date,
    style: "long" | "short" = "long",
): string {
    const formatter = dateFormatter(hass, { weekday: style, day: "numeric", month: style });
    if (style === "long") {
        return formatter.format(date);
    }
    return formatter
        .formatToParts(date)
        .map((part) =>
            part.type === "weekday" || part.type === "month"
                ? part.value.replace(/^([^.]+)\.$/, "$1")
                : part.value,
        )
        .join("");
}

export interface ZonedParts {
    year: number;
    month: number;
    day: number;
    hour: number;
}

/**
 * Calendar day and hour of a date in the user's time zone. Built from
 * formatToParts with a fixed locale, so it never depends on a locale's
 * date pattern; an unknown time zone falls back to the browser's.
 */
export function zonedParts(hass: HomeAssistant | undefined, date: Date): ZonedParts {
    const options: Intl.DateTimeFormatOptions = {
        year: "numeric",
        month: "numeric",
        day: "numeric",
        hour: "numeric",
        hourCycle: "h23",
    };
    let parts: Intl.DateTimeFormatPart[];
    try {
        parts = new Intl.DateTimeFormat("en-US", {
            ...options,
            timeZone: resolveTimeZone(hass),
        }).formatToParts(date);
    } catch {
        parts = new Intl.DateTimeFormat("en-US", options).formatToParts(date);
    }
    const part = (type: Intl.DateTimeFormatPartTypes) =>
        Number(parts.find((item) => item.type === type)?.value);
    return { year: part("year"), month: part("month"), day: part("day"), hour: part("hour") % 24 };
}

/** Calendar day in the user's time zone as "YYYY-MM-DD", to compare days. */
export function dayKey(hass: HomeAssistant | undefined, date: Date): string {
    const { year, month, day } = zonedParts(hass, date);
    const pad = (value: number) => String(value).padStart(2, "0");
    return `${String(year).padStart(4, "0")}-${pad(month)}-${pad(day)}`;
}
