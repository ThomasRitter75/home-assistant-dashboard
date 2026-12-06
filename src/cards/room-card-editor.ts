import { LitElement, html, nothing } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import type { HomeAssistant } from "../ha-types";
import { areaEntities, findAreaClimate, findAreaEntity, findAreaSensor } from "../areas";
import { t, type TranslationKey } from "../localize/localize";
import type { RoomCardConfig } from "./room-card";

type SensorKey = "temperature" | "humidity" | "co2";

const sensorDeviceClasses: Record<SensorKey, string> = {
    temperature: "temperature",
    humidity: "humidity",
    co2: "carbon_dioxide",
};

interface SchemaItem {
    name: string;
    selector: Record<string, unknown>;
}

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

// Entity fields that fall back to the first entity of a domain in the area
// Single entities found in the area when the field is empty
const areaEntityFinders: Record<string, (hass: HomeAssistant, area: string) => string | undefined> =
    {
        climate: findAreaClimate,
        fan: (hass, area) => findAreaEntity(hass, area, "fan"),
    };

const schema: SchemaItem[] = [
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
        return html`
            <ha-form
                .hass=${this.hass}
                .data=${this.config}
                .schema=${schema}
                .computeLabel=${(item: SchemaItem) => this.computeLabel(item)}
                .computeHelper=${(item: SchemaItem) => this.computeHelper(item)}
                @value-changed=${this.handleValueChanged}
            ></ha-form>
        `;
    }

    private handleValueChanged(event: CustomEvent<{ value: Record<string, unknown> }>): void {
        event.stopPropagation();
        this.config = cleanConfig({ ...this.config, ...event.detail.value } as RoomCardConfig);
        this.dispatchEvent(
            new CustomEvent("config-changed", {
                detail: { config: this.config },
                bubbles: true,
                composed: true,
            }),
        );
    }
}

/** Drops empty values so that cleared fields fall back to automatic detection. */
export function cleanConfig(config: RoomCardConfig): RoomCardConfig {
    const entries = Object.entries(config).filter(
        ([, value]) =>
            value !== undefined &&
            value !== null &&
            value !== "" &&
            !(Array.isArray(value) && value.length === 0),
    );
    return Object.fromEntries(entries) as RoomCardConfig;
}

/**
 * <ha-form> is loaded lazily by Home Assistant. Asking a built-in card for its
 * editor makes HA load it, a common pattern for custom card editors.
 */
async function loadHaForm(): Promise<void> {
    if (customElements.get("ha-form")) {
        return;
    }
    const helpers = await (window as any).loadCardHelpers?.();
    const card = helpers?.createCardElement?.({ type: "entities", entities: [] });
    await card?.constructor?.getConfigElement?.();
}

declare global {
    interface HTMLElementTagNameMap {
        "ha-dashboard-room-card-editor": HaDashboardRoomCardEditor;
    }
}
