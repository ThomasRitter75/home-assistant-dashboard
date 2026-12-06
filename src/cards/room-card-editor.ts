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

type SensorKey = "temperature" | "humidity" | "co2";

const sensorDeviceClasses: Record<SensorKey, string> = {
    temperature: "temperature",
    humidity: "humidity",
    co2: "carbon_dioxide",
};

function isSensorKey(name: string): name is SensorKey {
    return Object.hasOwn(sensorDeviceClasses, name);
}

function sensorField(name: SensorKey): SchemaItem {
    return {
        name,
        selector: {
            entity: { filter: { domain: "sensor", device_class: sensorDeviceClasses[name] } },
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

const baseSchema: SchemaItem[] = [
    { name: "area", selector: { area: {} } },
    { name: "name", selector: { text: {} } },
    sensorField("temperature"),
    sensorField("humidity"),
    sensorField("co2"),
    percentField("humidity_min"),
    percentField("humidity_max"),
    { name: "climate", selector: { entity: { filter: { domain: "climate" } } } },
    { name: "lights", selector: { entity: { multiple: true, filter: { domain: "light" } } } },
    { name: "fan", selector: { entity: { filter: { domain: "fan" } } } },
    {
        name: "window",
        selector: {
            entity: {
                filter: { domain: "binary_sensor", device_class: ["window", "door", "opening"] },
            },
        },
    },
];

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
    private schema?: SchemaItem[];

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
        const value = config?.[name as keyof RoomCardConfig];
        if (!config || !hass || (Array.isArray(value) ? value.length > 0 : value)) {
            return undefined;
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

    protected override render() {
        if (!this.hass || !this.config) {
            return nothing;
        }
        // Built once per editor so <ha-form> does not re-render on every update
        this.schema ??= [...baseSchema, columnsField(this.hass, "popup_columns")];
        const data = {
            ...this.config,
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
        `;
    }

    private handleValueChanged(event: CustomEvent<{ value: Record<string, unknown> }>): void {
        event.stopPropagation();
        const value = { ...this.config, ...event.detail.value } as Record<string, unknown>;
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
