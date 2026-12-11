import type { HomeAssistant } from "./ha-types";

const unavailableStates = ["unavailable", "unknown"];

/**
 * Domains whose entities turn on and off with their own turn_on and turn_off
 * services (for an automation that means enabled or disabled), so a device
 * tile can switch them. Lights and fans get their full controls.
 */
export const onOffDomains = [
    "light",
    "fan",
    "switch",
    "input_boolean",
    "automation",
    "siren",
    "humidifier",
    "remote",
];

/** Area of an entity: its own assignment first, otherwise its device's area. */
export function entityArea(hass: HomeAssistant, entityId: string): string | undefined {
    const entry = hass.entities?.[entityId];
    if (!entry) {
        return undefined;
    }
    if (entry.area_id) {
        return entry.area_id;
    }
    if (entry.device_id) {
        return hass.devices?.[entry.device_id]?.area_id ?? undefined;
    }
    return undefined;
}

/**
 * Entities of an area, optionally filtered by domain. Hidden entities and
 * those with an entity category (config or diagnostic) are left out, as Home
 * Assistant does for its own area views, unless `everything` is set: a user
 * who picks entities by hand may well want a plug's config switch.
 */
export function areaEntities(
    hass: HomeAssistant,
    areaId: string,
    domain?: string,
    { everything = false }: { everything?: boolean } = {},
): string[] {
    return Object.values(hass.entities ?? {})
        .filter((entry) => everything || (!entry.hidden && !entry.entity_category))
        .map((entry) => entry.entity_id)
        .filter(
            (entityId) =>
                (!domain || entityId.startsWith(`${domain}.`)) &&
                entityArea(hass, entityId) === areaId,
        );
}

/** All sensors in an area with the given device class, sorted by entity ID. */
export function areaSensors(hass: HomeAssistant, areaId: string, deviceClass: string): string[] {
    return areaEntities(hass, areaId, "sensor")
        .filter((entityId) => hass.states[entityId]?.attributes.device_class === deviceClass)
        .sort();
}

/**
 * Default sensor of an area for a device class: the first one that currently
 * reports a value, otherwise the first one at all. Users can override it.
 */
export function findAreaSensor(
    hass: HomeAssistant,
    areaId: string,
    deviceClass: string,
): string | undefined {
    const candidates = areaSensors(hass, areaId, deviceClass);
    const available = candidates.find(
        (entityId) => !unavailableStates.includes(hass.states[entityId]?.state),
    );
    return available ?? candidates[0];
}

/** First entity of a domain in an area, sorted by entity ID. */
export function findAreaEntity(
    hass: HomeAssistant,
    areaId: string,
    domain: string,
): string | undefined {
    return areaEntities(hass, areaId, domain).sort()[0];
}

/**
 * Thermostat of an area. Better Thermostat entities win over the raw valve
 * entities it controls, which usually sit in the same area.
 */
export function findAreaClimate(hass: HomeAssistant, areaId: string): string | undefined {
    const candidates = areaEntities(hass, areaId, "climate").sort();
    const betterThermostat = candidates.find(
        (entityId) => hass.entities[entityId]?.platform === "better_thermostat",
    );
    return betterThermostat ?? candidates[0];
}

/** Lights and fans of an area: lights first, each group sorted by entity ID. */
export function areaDevices(hass: HomeAssistant, areaId: string): string[] {
    return [
        ...areaEntities(hass, areaId, "light").sort(),
        ...areaEntities(hass, areaId, "fan").sort(),
    ];
}

/** Areas that have a temperature or humidity sensor, in registry order. */
export function areasWithClimateSensors(hass: HomeAssistant): string[] {
    return Object.values(hass.areas ?? {})
        .map((area) => area.area_id)
        .filter(
            (areaId) =>
                areaSensors(hass, areaId, "temperature").length > 0 ||
                areaSensors(hass, areaId, "humidity").length > 0,
        );
}
