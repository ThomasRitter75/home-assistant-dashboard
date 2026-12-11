import { LitElement, html, nothing } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import type { HomeAssistant } from "../ha-types";
import { t, type TranslationKey } from "../localize/localize";
import {
    cleanConfig,
    columnsField,
    fireConfigChanged,
    loadHaForm,
    type SchemaItem,
} from "../editor-helpers";
import { areaDevices, onOffDomains } from "../areas";
import type { DeviceListCardConfig } from "./device-list-card";
import type { SpecialAction } from "../special-actions";
import "./special-actions-editor";

const baseSchema: SchemaItem[] = [
    { name: "area", selector: { area: {} } },
    { name: "name", selector: { text: {} } },
    {
        name: "devices",
        // Lights and fans come from the area on their own; anything else that
        // turns on and off can be added by hand
        selector: { entity: { multiple: true, filter: { domain: onOffDomains } } },
    },
];

/** Visual editor for the device list card, built on Home Assistant's <ha-form>. */
@customElement("ha-dashboard-device-list-card-editor")
export class HaDashboardDeviceListCardEditor extends LitElement {
    @property({ attribute: false }) hass?: HomeAssistant;
    @state() private config?: DeviceListCardConfig;
    private schema?: SchemaItem[];

    setConfig(config: DeviceListCardConfig): void {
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
        const { config, hass } = this;
        if (item.name !== "devices" || !config || !hass || config.entities?.length) {
            return undefined;
        }
        const count = config.area ? areaDevices(hass, config.area).length : 0;
        return t(hass, "editor.auto_devices", { count });
    }

    protected override render() {
        if (!this.hass || !this.config) {
            return nothing;
        }
        // Built once per editor so <ha-form> does not re-render on every update
        this.schema ??= [...baseSchema, columnsField(this.hass, "columns")];
        // The form calls the entity list "devices"; the config keeps HA's usual "entities"
        const { entities, columns, ...rest } = this.config;
        const data = {
            ...rest,
            devices: entities,
            columns: columns === undefined ? undefined : String(columns),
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
                .devices=${this.listedDevices}
                @value-changed=${this.handleSpecialActionsChanged}
            ></ha-dashboard-special-actions-editor>
        `;
    }

    private listedDevicesCache?: { config: DeviceListCardConfig; devices: string[] };

    /** Devices the card lists, offered for special functions. */
    private get listedDevices(): string[] {
        const { config, hass } = this;
        if (!config || !hass) {
            return [];
        }
        if (this.listedDevicesCache?.config === config) {
            return this.listedDevicesCache.devices;
        }
        const devices = config.entities?.length
            ? config.entities
            : config.area
              ? areaDevices(hass, config.area)
              : [];
        this.listedDevicesCache = { config, devices };
        return devices;
    }

    private handleSpecialActionsChanged(event: CustomEvent<{ value: SpecialAction[] }>): void {
        event.stopPropagation();
        this.config = cleanConfig({
            ...this.config,
            type: this.config?.type ?? "custom:ha-dashboard-device-list-card",
            special_actions: event.detail.value,
        } as DeviceListCardConfig);
        fireConfigChanged(this, this.config);
    }

    private handleValueChanged(event: CustomEvent<{ value: Record<string, unknown> }>): void {
        event.stopPropagation();
        const { devices, columns, ...rest } = event.detail.value;
        this.config = cleanConfig({
            ...rest,
            type: this.config?.type ?? "custom:ha-dashboard-device-list-card",
            entities: devices,
            // Stored as a number; "auto" is the default and needs no entry
            columns: columns === "auto" || columns === undefined ? undefined : Number(columns),
        } as DeviceListCardConfig);
        fireConfigChanged(this, this.config);
    }
}

declare global {
    interface HTMLElementTagNameMap {
        "ha-dashboard-device-list-card-editor": HaDashboardDeviceListCardEditor;
    }
}
