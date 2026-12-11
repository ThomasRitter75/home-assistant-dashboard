import { LitElement, html, nothing } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import type { HomeAssistant } from "../ha-types";
import { areaEntities, findAreaClimate, findAreaEntity, findAreaSensor } from "../areas";
import { t, type TranslationKey } from "../localize/localize";
import {
    cleanConfig,
    columnsField,
    fireConfigChanged,
    loadHaForm,
    type SchemaItem,
} from "../editor-helpers";
import type { RoomCardConfig } from "./room-card";
import type { SpecialAction } from "../special-actions";
import "./special-actions-editor";

type SensorKey = "temperature" | "humidity" | "co2";

const sensorDeviceClasses: Record<SensorKey, string> = {
    temperature: "temperature",
    humidity: "humidity",
    co2: "carbon_dioxide",
};

function isSensorKey(name: string): name is SensorKey {
    return Object.hasOwn(sensorDeviceClasses, name);
}

/** What an entity field may hold: a domain, optionally only some device classes. */
interface EntityKind {
    domain: string | string[];
    deviceClass?: string[];
    multiple?: boolean;
}

const windowClasses = ["window", "door", "opening"];
// Everything that turns on and off with its own turn_on and turn_off services
// (for an automation that means enabled or disabled). Lights and fans added
// here get their full controls in the popup
const popupDomains = [
    "switch",
    "input_boolean",
    "light",
    "fan",
    "automation",
    "siren",
    "humidifier",
    "remote",
];

const entityFields: Record<string, EntityKind> = {
    temperature: { domain: "sensor", deviceClass: ["temperature"] },
    humidity: { domain: "sensor", deviceClass: ["humidity"] },
    co2: { domain: "sensor", deviceClass: ["carbon_dioxide"] },
    climate: { domain: "climate" },
    lights: { domain: "light", multiple: true },
    primary_light: { domain: "light" },
    fan: { domain: "fan" },
    window: { domain: "binary_sensor", deviceClass: windowClasses },
    popup_entities: { domain: popupDomains, multiple: true },
};

/**
 * Entity field. With `include`, only those entities are offered: Home
 * Assistant 2024.8 then ignores `filter`, so the list is filtered already.
 */
function entityField(name: string, include?: string[]): SchemaItem {
    const kind = entityFields[name];
    const filter = {
        domain: kind.domain,
        ...(kind.deviceClass ? { device_class: kind.deviceClass } : {}),
    };
    return {
        name,
        selector: {
            entity: {
                filter,
                ...(kind.multiple ? { multiple: true } : {}),
                ...(include ? { include_entities: include } : {}),
            },
        },
    };
}

function percentField(name: string): SchemaItem {
    return {
        name,
        selector: {
            number: { min: 0, max: 100, step: 1, mode: "box", unit_of_measurement: "%" },
        },
    };
}

// Single entities found in the area when the field is empty
const areaEntityFinders: Record<string, (hass: HomeAssistant, area: string) => string | undefined> =
    {
        climate: findAreaClimate,
        fan: (hass, area) => findAreaEntity(hass, area, "fan"),
    };

/** Configured entity IDs of a field, as a list. */
function configuredEntities(config: RoomCardConfig, name: string): string[] {
    const value = config[name as keyof RoomCardConfig];
    if (Array.isArray(value)) {
        return value.filter((item): item is string => typeof item === "string");
    }
    return typeof value === "string" && value ? [value] : [];
}

/**
 * Entities of the area a field may hold, plus whatever the field holds
 * already, so a value from before an area change does not vanish.
 */
function areaChoices(
    hass: HomeAssistant,
    config: RoomCardConfig,
    area: string,
    name: string,
): string[] {
    const kind = entityFields[name];
    const domains = Array.isArray(kind.domain) ? kind.domain : [kind.domain];
    const inArea = domains
        .flatMap((domain) => areaEntities(hass, area, domain))
        .filter((entityId) => {
            const entityState = hass.states[entityId];
            return (
                entityState !== undefined &&
                (!kind.deviceClass ||
                    kind.deviceClass.includes(entityState.attributes.device_class))
            );
        })
        .sort();
    return [...new Set([...configuredEntities(config, name), ...inArea])];
}

/**
 * Visual editor for the room card, built on Home Assistant's own <ha-form>.
 * Sensors are optional: left empty, the card picks one from the area and the
 * helper text shows which. If an area has several sensors of a kind, the user
 * picks one here.
 */
@customElement("ha-dashboard-room-card-editor")
export class HaDashboardRoomCardEditor extends LitElement {
    @property({ attribute: false }) hass?: HomeAssistant;
    @state() private config?: RoomCardConfig;
    // The schema depends on the area filter, so it is rebuilt only when its
    // inputs change; a new schema on every update would re-render <ha-form>
    private schemaCache?: {
        key: string;
        schema: SchemaItem[];
        entities: HomeAssistant["entities"];
        devices: HomeAssistant["devices"];
    };

    setConfig(config: RoomCardConfig): void {
        this.config = config;
    }

    override connectedCallback(): void {
        super.connectedCallback();
        this.prepareForm();
    }

    private async prepareForm(): Promise<void> {
        await loadHaForm();
        this.requestUpdate();
    }

    private computeLabel(item: SchemaItem): string {
        return t(this.hass, `editor.${item.name}` as TranslationKey);
    }

    /** Helper text below empty entity fields: what the card picks on its own. */
    private computeHelper(item: SchemaItem): string | undefined {
        const { config, hass } = this;
        const name = item.name;
        if (name === "area_filter") {
            return config?.area ? undefined : t(hass, "editor.area_filter_no_area");
        }
        const value = config?.[name as keyof RoomCardConfig];
        if (!config || !hass || (Array.isArray(value) ? value.length > 0 : value)) {
            return undefined;
        }
        if (name === "popup_entities") {
            return t(hass, "editor.popup_entities_hint");
        }
        if (name === "primary_light") {
            return t(hass, "editor.auto_primary_light");
        }
        if (name === "window") {
            return t(hass, "editor.auto_window");
        }
        if (name === "lights") {
            const count = config.area ? areaEntities(hass, config.area, "light").length : 0;
            return t(hass, "editor.auto_lights", { count });
        }

        let automatic: string | undefined;
        if (isSensorKey(name)) {
            automatic = config.area
                ? findAreaSensor(hass, config.area, sensorDeviceClasses[name])
                : undefined;
        } else if (Object.hasOwn(areaEntityFinders, name)) {
            automatic = config.area ? areaEntityFinders[name](hass, config.area) : undefined;
        } else {
            return undefined;
        }
        if (!automatic) {
            return t(hass, isSensorKey(name) ? "editor.auto_none" : "editor.auto_none_entity");
        }
        const label = hass.states[automatic]?.attributes.friendly_name ?? automatic;
        return t(hass, "editor.auto", { entity: label });
    }

    /** The form's fields; entity pickers offer only the area's entities if wanted. */
    private get schema(): SchemaItem[] {
        const hass = this.hass!;
        const config = this.config!;
        const area = config.area;
        const filtered = Boolean(area) && config.area_filter !== false;
        // An area without a matching entity falls back to the plain filter:
        // Home Assistant 2024.8 shows an empty include list without a hint
        const choices = (name: string) => {
            const list = filtered ? areaChoices(hass, config, area!, name) : [];
            return list.length > 0 ? list : undefined;
        };
        const key = JSON.stringify([
            filtered ? area : "",
            filtered
                ? Object.keys(entityFields).map((name) => configuredEntities(config, name))
                : [],
            filtered ? Object.keys(hass.states).length : 0,
            hass.language,
        ]);
        const cache = this.schemaCache;
        if (
            cache &&
            cache.key === key &&
            (!filtered || (cache.entities === hass.entities && cache.devices === hass.devices))
        ) {
            return cache.schema;
        }
        const schema: SchemaItem[] = [
            { name: "area", selector: { area: {} } },
            { name: "area_filter", selector: { boolean: {} } },
            { name: "name", selector: { text: {} } },
            entityField("temperature", choices("temperature")),
            entityField("humidity", choices("humidity")),
            entityField("co2", choices("co2")),
            percentField("humidity_min"),
            percentField("humidity_max"),
            entityField("climate", choices("climate")),
            entityField("lights", choices("lights")),
            entityField("primary_light", choices("primary_light")),
            entityField("fan", choices("fan")),
            entityField("window", choices("window")),
            entityField("popup_entities", choices("popup_entities")),
            columnsField(hass, "popup_columns"),
        ];
        this.schemaCache = { key, schema, entities: hass.entities, devices: hass.devices };
        return schema;
    }

    protected override render() {
        if (!this.hass || !this.config) {
            return nothing;
        }
        const data = {
            ...this.config,
            // Shown as on unless switched off; stored only when off
            area_filter: this.config.area_filter !== false,
            popup_columns:
                this.config.popup_columns === undefined
                    ? undefined
                    : String(this.config.popup_columns),
        };
        return html`
            <ha-form
                .hass=${this.hass}
                .data=${data}
                .schema=${this.schema}
                .computeLabel=${(item: SchemaItem) => this.computeLabel(item)}
                .computeHelper=${(item: SchemaItem) => this.computeHelper(item)}
                @value-changed=${this.handleValueChanged}
            ></ha-form>
            <ha-dashboard-special-actions-editor
                .hass=${this.hass}
                .actions=${this.config.special_actions ?? []}
                .devices=${this.popupDevices}
                @value-changed=${this.handleSpecialActionsChanged}
            ></ha-dashboard-special-actions-editor>
        `;
    }

    private popupDevicesCache?: { config: RoomCardConfig; devices: string[] };

    /** Devices the popup lists, offered for special functions. */
    private get popupDevices(): string[] {
        const { config, hass } = this;
        if (!config || !hass) {
            return [];
        }
        if (this.popupDevicesCache?.config === config) {
            return this.popupDevicesCache.devices;
        }
        const lights = config.lights?.length
            ? config.lights
            : config.area
              ? areaEntities(hass, config.area, "light")
              : [];
        const fan =
            config.fan ?? (config.area ? areaEntities(hass, config.area, "fan")[0] : undefined);
        const devices = [
            ...new Set(
                [config.primary_light, ...lights, fan, ...(config.popup_entities ?? [])].filter(
                    (entityId): entityId is string => Boolean(entityId),
                ),
            ),
        ];
        this.popupDevicesCache = { config, devices };
        return devices;
    }

    private handleSpecialActionsChanged(event: CustomEvent<{ value: SpecialAction[] }>): void {
        event.stopPropagation();
        this.config = cleanConfig({
            ...this.config,
            special_actions: event.detail.value,
        } as RoomCardConfig);
        fireConfigChanged(this, this.config);
    }

    private handleValueChanged(event: CustomEvent<{ value: Record<string, unknown> }>): void {
        event.stopPropagation();
        const value = { ...this.config, ...event.detail.value } as Record<string, unknown>;
        // On is the default and needs no entry
        value.area_filter = value.area_filter === false ? false : undefined;
        // Stored as a number; "auto" is the default and needs no entry
        value.popup_columns =
            value.popup_columns === "auto" || value.popup_columns === undefined
                ? undefined
                : Number(value.popup_columns);
        this.config = cleanConfig(value as unknown as RoomCardConfig);
        fireConfigChanged(this, this.config);
    }
}

declare global {
    interface HTMLElementTagNameMap {
        "ha-dashboard-room-card-editor": HaDashboardRoomCardEditor;
    }
}
