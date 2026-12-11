// Running and paused timers (timer.* entities) and the remaining time of
// devices (sensors with an end time or a time left) for the header card

import type { HassEntityState, HomeAssistant } from "./ha-types";

/** Below this many seconds a running timer is shown as nearly done. */
export const timerWarnSeconds = 60;

export interface TimerChip {
    entityId: string;
    name: string;
    paused: boolean;
    /** Milliseconds left; for a running timer as of `now` */
    remaining: number;
    /**
     * Milliseconds the timer was started with; undefined for a device
     * sensor, which knows when it ends but not when it started
     */
    duration?: number;
}

/** Milliseconds per unit of a duration sensor, as Home Assistant names them. */
const durationUnits: Record<string, number> = {
    ms: 1,
    s: 1000,
    min: 60 * 1000,
    h: 60 * 60 * 1000,
    d: 24 * 60 * 60 * 1000,
};

/** True for the sensors the header card can count down. */
export function isCountdownSensor(entity: HassEntityState): boolean {
    const deviceClass = entity.attributes.device_class;
    return (
        entity.entity_id.startsWith("sensor.") &&
        (deviceClass === "timestamp" || deviceClass === "duration")
    );
}

/**
 * Milliseconds left on a device sensor as of `now`, or undefined if
 * nothing runs. A timestamp sensor holds the time the program ends. A
 * duration sensor holds the time left when it last changed, which is
 * counted down from there.
 */
export function sensorRemaining(entity: HassEntityState, now: number): number | undefined {
    let end = Number.NaN;
    if (entity.attributes.device_class === "timestamp") {
        end = Date.parse(entity.state);
    } else {
        const factor = durationUnits[entity.attributes.unit_of_measurement ?? "s"];
        const value = entity.state.trim() === "" ? Number.NaN : Number(entity.state);
        end = factor === undefined ? Number.NaN : Date.parse(entity.last_changed) + value * factor;
    }
    // Unknown, unavailable, a time in the past or no time left: not running
    return Number.isNaN(end) || end <= now ? undefined : end - now;
}

/**
 * The friendly name, or the name of the entity's device if the friendly
 * name starts with it: "Washer-dryer" rather than "Washer-dryer Remaining
 * time", which is what a chip with a countdown needs.
 */
export function timerName(hass: HomeAssistant, entity: HassEntityState): string {
    const name: string = entity.attributes.friendly_name || entity.entity_id;
    const deviceId = hass.entities?.[entity.entity_id]?.device_id;
    const device = deviceId ? hass.devices?.[deviceId] : undefined;
    const deviceName = device?.name_by_user || device?.name;
    // The device name as a whole word: "Washer" is not the start of "Washer-dryer"
    const rest = deviceName ? name.slice(deviceName.length) : "";
    return deviceName &&
        name.toLowerCase().startsWith(deviceName.toLowerCase()) &&
        (rest === "" || /^\s/.test(rest))
        ? deviceName
        : name;
}

/**
 * Milliseconds in a duration as Home Assistant writes it: "0:04:00", with
 * "1 day, 2:00:00" for longer ones. Undefined if the text does not parse.
 */
export function parseDuration(text: unknown): number | undefined {
    if (typeof text !== "string") {
        return undefined;
    }
    const match = text.match(/^(?:(\d+) days?, )?(\d+):(\d{2}):(\d{2})(?:\.\d+)?$/);
    if (!match) {
        return undefined;
    }
    const [, days = "0", hours, minutes, seconds] = match;
    return (
        (((Number(days) * 24 + Number(hours)) * 60 + Number(minutes)) * 60 + Number(seconds)) * 1000
    );
}

/**
 * Milliseconds left on a timer. A running timer counts down to its
 * `finishes_at`. Without one (older Home Assistant versions) the remaining
 * time at the last state change is counted down instead.
 */
export function timerRemaining(entity: HassEntityState, now: number): number | undefined {
    const { finishes_at: finishesAt, remaining } = entity.attributes;
    if (entity.state === "active") {
        const end = Date.parse(finishesAt);
        if (!Number.isNaN(end)) {
            return Math.max(0, end - now);
        }
        const left = parseDuration(remaining);
        const since = Date.parse(entity.last_changed);
        return left === undefined || Number.isNaN(since)
            ? undefined
            : Math.max(0, left - (now - since));
    }
    return parseDuration(remaining);
}

/**
 * The configured timers that are running or paused and the device sensors
 * with time left: running ones first, the one that ends next at the front,
 * then paused ones in config order.
 */
export function timerChips(hass: HomeAssistant, entityIds: string[], now: number): TimerChip[] {
    const chips: TimerChip[] = [];
    for (const entityId of new Set(entityIds)) {
        const entity = hass.states[entityId];
        if (entity && isCountdownSensor(entity)) {
            const remaining = sensorRemaining(entity, now);
            if (remaining !== undefined) {
                chips.push({ entityId, name: timerName(hass, entity), paused: false, remaining });
            }
            continue;
        }
        if (
            !entity ||
            !entityId.startsWith("timer.") ||
            (entity.state !== "active" && entity.state !== "paused")
        ) {
            continue;
        }
        const remaining = timerRemaining(entity, now);
        if (remaining === undefined) {
            continue;
        }
        chips.push({
            entityId,
            name: timerName(hass, entity),
            paused: entity.state === "paused",
            remaining,
            duration: parseDuration(entity.attributes.duration) ?? remaining,
        });
    }
    // A stable sort, so paused timers keep their config order
    return chips.sort(
        (a, b) => Number(a.paused) - Number(b.paused) || (a.paused ? 0 : a.remaining - b.remaining),
    );
}

/** Countdown as on a kitchen timer: "4:05", or "1:02:05" from one hour on. */
export function formatCountdown(milliseconds: number): string {
    // Rounded up, so it reads 0:00 only when the time is over
    const total = Math.ceil(milliseconds / 1000);
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const seconds = String(total % 60).padStart(2, "0");
    return hours > 0
        ? `${hours}:${String(minutes).padStart(2, "0")}:${seconds}`
        : `${minutes}:${seconds}`;
}

/**
 * Milliseconds until the countdown of any running timer shows the next
 * second, or undefined if none is running.
 */
export function nextCountdownStep(chips: TimerChip[]): number | undefined {
    const steps = chips
        .filter((chip) => !chip.paused && chip.remaining > 0)
        .map((chip) => chip.remaining % 1000 || 1000);
    return steps.length > 0 ? Math.min(...steps) : undefined;
}
