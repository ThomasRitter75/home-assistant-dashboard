// Running and paused timers (timer.* entities) for the header card

import type { HassEntityState, HomeAssistant } from "./ha-types";

/** Below this many seconds a running timer is shown as nearly done. */
export const timerWarnSeconds = 60;

export interface TimerChip {
    entityId: string;
    name: string;
    paused: boolean;
    /** Milliseconds left; for a running timer as of `now` */
    remaining: number;
    /** Milliseconds the timer was started with */
    duration: number;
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
 * The configured timers that are running or paused: running ones first,
 * the one that ends next at the front, then paused ones in config order.
 */
export function timerChips(hass: HomeAssistant, entityIds: string[], now: number): TimerChip[] {
    const chips: TimerChip[] = [];
    for (const entityId of new Set(entityIds)) {
        const entity = hass.states[entityId];
        if (!entity || (entity.state !== "active" && entity.state !== "paused")) {
            continue;
        }
        const remaining = timerRemaining(entity, now);
        if (remaining === undefined) {
            continue;
        }
        chips.push({
            entityId,
            name: entity.attributes.friendly_name || entityId,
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
