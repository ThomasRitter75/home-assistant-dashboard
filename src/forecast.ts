// Weather forecasts: subscription types and turning the entries into the rows
// the weather card shows. Since HA 2024.3 forecasts are no longer an attribute;
// cards subscribe to them with `weather/subscribe_forecast`

import type { HassEntityState, HomeAssistant } from "./ha-types";
import { dayKey, zonedParts } from "./localize/localize";

export type ForecastType = "daily" | "hourly" | "twice_daily";

export interface ForecastEntry {
    datetime: string;
    condition?: string | null;
    temperature?: number | null;
    templow?: number | null;
    precipitation?: number | null;
    is_daytime?: boolean;
}

export interface ForecastEvent {
    type: ForecastType;
    /** null when the integration has no forecast right now */
    forecast: ForecastEntry[] | null;
}

export type Forecasts = Partial<Record<ForecastType, ForecastEntry[]>>;

// WeatherEntityFeature bits in `supported_features`
const featureBits: Record<ForecastType, number> = { daily: 1, hourly: 2, twice_daily: 4 };

export function supportsForecast(entityState: HassEntityState, type: ForecastType): boolean {
    const features = Number(entityState.attributes.supported_features) || 0;
    return (features & featureBits[type]) !== 0;
}

/** The forecast type for the day row: daily, else twice daily, else hourly. */
export function dayForecastType(entityState: HassEntityState): ForecastType | undefined {
    return (["daily", "twice_daily", "hourly"] as const).find((type) =>
        supportsForecast(entityState, type),
    );
}

/** A finite number, or undefined for missing or unconvertible values. */
export function finite(value: unknown): number | undefined {
    return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

export interface ForecastDay {
    /** Calendar day as "YYYY-MM-DD" */
    key: string;
    high?: number;
    low?: number;
    condition?: string;
}

// Daily entries stamped at midnight UTC stand for that calendar date, e.g. Open-Meteo
const utcMidnight = /^\d{4}-\d{2}-\d{2}(T00:00(:00(\.0+)?)?(Z|\+00:00)?)?$/;
// An hourly day after today needs this many entries to give a fair high and low
const minHourlyEntries = 12;

/**
 * Up to `count` days from today on. Daily entries are used as they are;
 * twice daily or hourly entries are grouped by calendar day.
 */
export function forecastDays(
    hass: HomeAssistant | undefined,
    entries: ForecastEntry[],
    type: ForecastType,
    count: number,
    now = new Date(),
): ForecastDay[] {
    const today = dayKey(hass, now);
    const days = new Map<string, ForecastDay>();
    const noonDistance = new Map<string, number>();
    const entryCount = new Map<string, number>();
    for (const entry of entries) {
        const date = new Date(entry.datetime);
        if (Number.isNaN(date.getTime())) {
            continue;
        }
        const key =
            type === "daily" && utcMidnight.test(entry.datetime)
                ? entry.datetime.slice(0, 10)
                : dayKey(hass, date);
        if (key < today) {
            continue;
        }
        const temperature = finite(entry.temperature);
        const templow = finite(entry.templow);
        const condition = entry.condition ?? undefined;
        if (type === "daily") {
            days.set(key, { key, high: temperature, low: templow, condition });
            continue;
        }
        const day = days.get(key) ?? { key };
        entryCount.set(key, (entryCount.get(key) ?? 0) + 1);
        // Night entries of twice daily forecasts carry the low as temperature,
        // so they only set the low; hourly entries count for both
        const night = entry.is_daytime === false;
        const highs = night ? [] : [temperature];
        const lows = type === "hourly" || night ? [temperature, templow] : [templow];
        const high = highs.filter((value) => value !== undefined);
        const low = lows.filter((value) => value !== undefined);
        if (high.length > 0) {
            day.high = Math.max(day.high ?? -Infinity, ...high);
        }
        if (low.length > 0) {
            day.low = Math.min(day.low ?? Infinity, ...low);
        }
        // The day's condition: the daytime entry closest to noon
        const distance = night ? 24 : Math.abs(zonedParts(hass, date).hour - 12);
        if (condition && distance < (noonDistance.get(key) ?? Infinity)) {
            day.condition = condition;
            noonDistance.set(key, distance);
        }
        days.set(key, day);
    }
    return [...days.values()]
        .filter(
            (day) =>
                type !== "hourly" ||
                day.key === today ||
                (entryCount.get(day.key) ?? 0) >= minHourlyEntries,
        )
        .sort((a, b) => (a.key < b.key ? -1 : 1))
        .slice(0, count);
}

export interface MeteogramPoint {
    /** Position from 0 to 1 within the 24 hours */
    start: number;
    end: number;
    /** Hours the entry covers, also for the last one cut off at the end */
    hours: number;
    temperature?: number;
    precipitation?: number;
}

/**
 * Hourly entries from the current hour on, for 24 hours. Each precipitation
 * value covers the time until the next entry, so 3-hour steps work too.
 */
export function meteogramPoints(
    entries: ForecastEntry[],
    now = new Date(),
): { from: number; points: MeteogramPoint[] } {
    const hour = new Date(now);
    hour.setMinutes(0, 0, 0);
    const from = hour.getTime();
    const span = 24 * 60 * 60 * 1000;
    const timed = entries
        .map((entry) => ({ entry, time: Date.parse(entry.datetime) }))
        .filter(({ time }) => !Number.isNaN(time))
        .sort((a, b) => a.time - b.time);
    const points: MeteogramPoint[] = [];
    for (const [index, { entry, time }] of timed.entries()) {
        if (time < from || time >= from + span) {
            continue;
        }
        const next = timed[index + 1]?.time;
        const previous = timed[index - 1]?.time;
        let step = next !== undefined ? next - time : time - (previous ?? time);
        if (!(step > 0)) {
            step = 3600000;
        }
        points.push({
            start: (time - from) / span,
            end: Math.min(1, (time + step - from) / span),
            hours: step / 3600000,
            temperature: finite(entry.temperature),
            precipitation: finite(entry.precipitation),
        });
    }
    return { from, points };
}
