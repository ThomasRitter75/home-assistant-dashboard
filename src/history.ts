import type { HassEntityState, HomeAssistant } from "./ha-types";

/** One recorded value. `value` is null while the entity was unavailable. */
export interface HistoryPoint {
    time: number;
    value: number | null;
}

/** Where a value comes from: a sensor's state, or an attribute of a weather entity. */
export interface ValueSource {
    entityId: string;
    attribute?: string;
}

// Compressed rows of history/history_during_period; times are epoch seconds
interface HistoryRow {
    s: string;
    a?: Record<string, unknown>;
    lu: number;
    lc?: number;
}

interface Series {
    points: HistoryPoint[];
    fetchedAt: number;
    // Last state object seen, so live updates are appended only once
    lastState?: HassEntityState;
}

export const historyWindow = 24 * 60 * 60 * 1000;

// Shared by all cards, so switching places or several cards fetch only once
const cache = new Map<string, Series>();
const pending = new Map<string, Promise<Series>>();

function cacheKey(source: ValueSource): string {
    return source.attribute ? `${source.entityId}|${source.attribute}` : source.entityId;
}

/**
 * Value source for an entity. Weather entities report temperature and
 * humidity as attributes, sensors as their state.
 */
export function valueSource(entityId: string, attribute: string): ValueSource {
    return entityId.startsWith("weather.") ? { entityId, attribute } : { entityId };
}

function toNumber(value: unknown): number | null {
    if (value === null || value === undefined || value === "") {
        return null;
    }
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
}

/** Current value of a source, or null if unavailable. */
export function currentValue(hass: HomeAssistant, source: ValueSource): number | null | undefined {
    const entityState = hass.states[source.entityId];
    if (!entityState) {
        return undefined;
    }
    return toNumber(
        source.attribute ? entityState.attributes[source.attribute] : entityState.state,
    );
}

/** Unit of a source's values. */
export function sourceUnit(hass: HomeAssistant, source: ValueSource): string | undefined {
    const attributes = hass.states[source.entityId]?.attributes ?? {};
    if (source.attribute === "temperature") {
        return attributes.temperature_unit;
    }
    if (source.attribute === "humidity") {
        return "%";
    }
    return attributes.unit_of_measurement;
}

async function fetchSeries(hass: HomeAssistant, source: ValueSource): Promise<Series> {
    const now = Date.now();
    const message: { type: string; [key: string]: unknown } = {
        type: "history/history_during_period",
        start_time: new Date(now - historyWindow).toISOString(),
        end_time: new Date(now).toISOString(),
        entity_ids: [source.entityId],
        // Adds the value that was valid at the window start, with that time
        include_start_time_state: true,
    };
    if (source.attribute) {
        // The weather state ("cloudy") often stays the same while the
        // temperature attribute changes, so every row is needed
        Object.assign(message, {
            minimal_response: false,
            no_attributes: false,
            significant_changes_only: false,
        });
    } else {
        Object.assign(message, { minimal_response: true, no_attributes: true });
    }
    const result = await hass.callWS<Record<string, HistoryRow[]>>(message);
    const points = (result[source.entityId] ?? []).map((row) => ({
        time: row.lu * 1000,
        value: toNumber(source.attribute ? row.a?.[source.attribute] : row.s),
    }));
    return { points, fetchedAt: now };
}

/**
 * History of the last 24 hours. Cached; fetched again when the cache is older
 * than `maxAge`, e.g. after the page was in the background.
 */
export async function loadHistory(
    hass: HomeAssistant,
    source: ValueSource,
    maxAge = Infinity,
): Promise<HistoryPoint[]> {
    const key = cacheKey(source);
    const cached = cache.get(key);
    if (cached && Date.now() - cached.fetchedAt <= maxAge) {
        return cached.points;
    }
    let request = pending.get(key);
    if (!request) {
        request = fetchSeries(hass, source);
        pending.set(key, request);
    }
    try {
        const series = await request;
        cache.set(key, series);
        return series.points;
    } finally {
        // A newer request for the same key may have started meanwhile
        if (pending.get(key) === request) {
            pending.delete(key);
        }
    }
}

/**
 * Adds the current value to a cached series when the entity's state object
 * changed. Returns the series, or undefined if it was not loaded yet.
 */
export function appendLiveValue(
    hass: HomeAssistant,
    source: ValueSource,
): HistoryPoint[] | undefined {
    const series = cache.get(cacheKey(source));
    const entityState = hass.states[source.entityId];
    if (!series || !entityState || series.lastState === entityState) {
        return series?.points;
    }
    series.lastState = entityState;
    const time = Date.parse(entityState.last_updated);
    const value = currentValue(hass, source) ?? null;
    const last = series.points.at(-1);
    if (last && (time <= last.time || last.value === value)) {
        return series.points;
    }
    // Drop points that left the window, but keep the one that was valid at its start
    const start = Date.now() - historyWindow;
    const firstInside = series.points.findIndex((point) => point.time >= start);
    const keepFrom = firstInside > 0 ? firstInside - 1 : 0;
    series.points = [...series.points.slice(keepFrom), { time, value }];
    return series.points;
}

/** Value at each step: the last value recorded at or before that time. */
export function sampleSeries(
    points: HistoryPoint[],
    start: number,
    end: number,
    steps: number,
): (number | null)[] {
    const samples: (number | null)[] = [];
    let index = 0;
    let current: number | null = null;
    for (let step = 0; step <= steps; step++) {
        const time = start + ((end - start) * step) / steps;
        while (index < points.length && points[index].time <= time) {
            current = points[index].value;
            index++;
        }
        samples.push(index === 0 ? null : current);
    }
    return samples;
}

export interface SeriesStats {
    min?: number;
    max?: number;
    /** Share of the measured time inside [low, high], 0–1 */
    inRange?: number;
}

/**
 * Minimum, maximum and the time-weighted share inside a range. Each value
 * counts from when it was recorded until the next one, the last until `end`.
 * Unavailable stretches count neither way.
 */
export function seriesStats(
    points: HistoryPoint[],
    start: number,
    end: number,
    range?: [number, number],
): SeriesStats {
    let min: number | undefined;
    let max: number | undefined;
    let measured = 0;
    let inside = 0;
    for (const [index, point] of points.entries()) {
        const from = Math.max(point.time, start);
        const to = Math.min(points[index + 1]?.time ?? end, end);
        if (point.value === null || to <= from) {
            continue;
        }
        min = min === undefined ? point.value : Math.min(min, point.value);
        max = max === undefined ? point.value : Math.max(max, point.value);
        measured += to - from;
        if (range && point.value >= range[0] && point.value <= range[1]) {
            inside += to - from;
        }
    }
    return { min, max, inRange: range && measured > 0 ? inside / measured : undefined };
}
