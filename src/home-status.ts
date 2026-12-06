// Status of the whole home for the header card: lights on, heating and
// rooms with elevated CO₂

import type { HassEntityState, HomeAssistant } from "./ha-types";
import { areaSensors, entityArea, findAreaClimate } from "./areas";
import { co2WarnLevel, heatingState } from "./climate";
import { t, tn } from "./localize/localize";

export type ChipType = "lights" | "heating" | "co2";
export const chipTypes: ChipType[] = ["co2", "heating", "lights"];

export interface StatusOptions {
    chips: ChipType[];
    co2Threshold: number;
    excludeEntities: string[];
    excludeAreas: string[];
}

export interface StatusChip {
    /** Kind of chip; sets the dot colour */
    kind: "co2" | "heating" | "heating-idle" | "heating-off" | "lights";
    label: string;
}

/** Entities the status depends on, resolved from the registries. */
export interface StatusSources {
    lights: string[];
    /** Thermostat per area, in registry order */
    climates: { area: string; entity: string }[];
    /** CO₂ sensor candidates per area */
    co2: { area: string; sensors: string[] }[];
    /** Every entity whose state matters, for shouldUpdate */
    watched: string[];
}

const unavailableStates = ["unavailable", "unknown"];

function isVisible(hass: HomeAssistant, entityId: string): boolean {
    const entry = hass.entities?.[entityId];
    // Entities without a registry entry (YAML) count as visible
    return !entry || (!entry.hidden && !entry.entity_category);
}

/**
 * Lights, thermostats and CO₂ sensors to watch. This scans the registries,
 * so callers cache the result until the registries or the options change.
 */
export function statusSources(hass: HomeAssistant, options: StatusOptions): StatusSources {
    const excludedEntities = new Set(options.excludeEntities);
    const excludedAreas = new Set(options.excludeAreas);
    const included = (entityId: string) => {
        if (excludedEntities.has(entityId)) {
            return false;
        }
        const area = entityArea(hass, entityId);
        return !area || !excludedAreas.has(area);
    };
    const areas = Object.values(hass.areas ?? {})
        .map((area) => area.area_id)
        .filter((area) => !excludedAreas.has(area));

    const lights = options.chips.includes("lights")
        ? Object.keys(hass.states)
              .filter((entityId) => entityId.startsWith("light.") && included(entityId))
              .sort()
        : [];
    const climates = options.chips.includes("heating")
        ? areas
              .map((area) => ({ area, entity: findAreaClimate(hass, area) }))
              .filter(
                  (item): item is { area: string; entity: string } =>
                      item.entity !== undefined && !excludedEntities.has(item.entity),
              )
        : [];
    const co2 = options.chips.includes("co2")
        ? areas
              .map((area) => ({
                  area,
                  sensors: areaSensors(hass, area, "carbon_dioxide").filter(
                      (entityId) => !excludedEntities.has(entityId),
                  ),
              }))
              .filter((item) => item.sensors.length > 0)
        : [];
    const watched = [
        ...lights,
        ...climates.map((item) => item.entity),
        ...co2.flatMap((item) => item.sensors),
    ];
    return { lights, climates, co2, watched };
}

/** Group members of a light group, or undefined for a single light. */
function groupMembers(entityState: HassEntityState): string[] | undefined {
    const members = entityState.attributes.entity_id;
    return Array.isArray(members) ? members.filter((id) => typeof id === "string") : undefined;
}

/**
 * Number of lights that are on. Groups (HA, Hue, deCONZ) count as their
 * members, so a group of three lamps counts three and never twice.
 */
export function lightsOn(hass: HomeAssistant, sources: StatusSources): number {
    const included = new Set(sources.lights);
    const on = new Set<string>();
    for (const entityId of sources.lights) {
        const entityState = hass.states[entityId];
        if (!entityState) {
            continue;
        }
        const members = groupMembers(entityState);
        const attributes = entityState.attributes;
        if (members || attributes.is_hue_group || attributes.is_deconz_group) {
            for (const member of members ?? []) {
                if (included.has(member) && hass.states[member]?.state === "on") {
                    on.add(member);
                }
            }
            continue;
        }
        if (entityState.state === "on" && isVisible(hass, entityId)) {
            on.add(entityId);
        }
    }
    return on.size;
}

function areaName(hass: HomeAssistant, area: string): string {
    return hass.areas?.[area]?.name ?? area;
}

/** First CO₂ sensor that reports a number, as in the room card. */
function co2Value(hass: HomeAssistant, sensors: string[]): number | undefined {
    const entityId =
        sensors.find((sensor) => !unavailableStates.includes(hass.states[sensor]?.state ?? "")) ??
        sensors[0];
    const value = Number(hass.states[entityId]?.state);
    return Number.isFinite(value) ? value : undefined;
}

/** The chips to show, most important first: CO₂, heating, lights, idle heating. */
export function statusChips(
    hass: HomeAssistant,
    sources: StatusSources,
    options: StatusOptions,
): StatusChip[] {
    const urgent: StatusChip[] = [];
    const calm: StatusChip[] = [];

    if (options.chips.includes("co2")) {
        const threshold = options.co2Threshold || co2WarnLevel;
        const stuffy = sources.co2
            .filter((item) => (co2Value(hass, item.sensors) ?? 0) > threshold)
            .map((item) => item.area);
        if (stuffy.length === 1) {
            urgent.push({
                kind: "co2",
                label: t(hass, "header_card.co2_room", { area: areaName(hass, stuffy[0]) }),
            });
        } else if (stuffy.length > 1) {
            urgent.push({ kind: "co2", label: tn(hass, "header_card.co2_rooms", stuffy.length) });
        }
    }

    let heatingChip: StatusChip | undefined;
    let idleChip: StatusChip | undefined;
    if (options.chips.includes("heating")) {
        const states = sources.climates.map((item) => {
            const entityState = hass.states[item.entity];
            const available = entityState && !unavailableStates.includes(entityState.state);
            return { area: item.area, state: available ? heatingState(entityState) : undefined };
        });
        const heating = states.filter((item) => item.state === "heating");
        if (heating.length === 1) {
            heatingChip = {
                kind: "heating",
                label: t(hass, "header_card.heating_room", {
                    area: areaName(hass, heating[0].area),
                }),
            };
        } else if (heating.length > 1) {
            heatingChip = {
                kind: "heating",
                label: tn(hass, "header_card.heating_rooms", heating.length),
            };
        } else if (states.some((item) => item.state === "idle")) {
            idleChip = { kind: "heating-idle", label: t(hass, "room_card.heating_idle") };
        } else if (states.some((item) => item.state === "off")) {
            idleChip = { kind: "heating-off", label: t(hass, "room_card.heating_off") };
        }
    }
    if (heatingChip) {
        urgent.push(heatingChip);
    }

    if (options.chips.includes("lights")) {
        const count = lightsOn(hass, sources);
        if (count > 0) {
            calm.push({ kind: "lights", label: tn(hass, "header_card.lights_on", count) });
        }
    }
    if (idleChip) {
        calm.push(idleChip);
    }
    return [...urgent, ...calm];
}
