import { LitElement, html, nothing } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import type { HomeAssistant } from "../ha-types";
import { findAreaSensor } from "../areas";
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

const schema: SchemaItem[] = [
    { name: "area", selector: { area: {} } },
    { name: "name", selector: { text: {} } },
    sensorField("temperature"),
    sensorField("humidity"),
    sensorField("co2"),
    percentField("humidity_min"),
    percentField("humidity_max"),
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

    private computeHelper(item: SchemaItem): string | undefined {
        if (!isSensorKey(item.name) || !this.config || this.config[item.name]) {
            return undefined;
        }
        const area = this.config.area;
        const automatic =
            area && this.hass
                ? findAreaSensor(this.hass, area, sensorDeviceClasses[item.name])
                : undefined;
        if (!automatic) {
            return t(this.hass, "editor.auto_none");
        }
        const label = this.hass?.states[automatic]?.attributes.friendly_name ?? automatic;
        return t(this.hass, "editor.auto", { entity: label });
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
        ([, value]) => value !== undefined && value !== null && value !== "",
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
