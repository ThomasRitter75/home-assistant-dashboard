import { LitElement, html, nothing } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import type { HomeAssistant } from "../ha-types";
import { t, type TranslationKey } from "../localize/localize";
import { cleanConfig, fireConfigChanged, loadHaForm, type SchemaItem } from "../editor-helpers";
import { co2WarnLevel } from "../climate";
import { chipTypes, type ChipType } from "../home-status";
import type { HeaderCardConfig } from "./header-card";

const chipLabels: Record<ChipType, TranslationKey> = {
    lights: "editor.chip_lights",
    heating: "editor.chip_heating",
    co2: "editor.chip_co2",
};

/** Visual editor for the header card, built on Home Assistant's <ha-form>. */
@customElement("ha-dashboard-header-card-editor")
export class HaDashboardHeaderCardEditor extends LitElement {
    @property({ attribute: false }) hass?: HomeAssistant;
    @state() private config?: HeaderCardConfig;
    private schema?: SchemaItem[];

    setConfig(config: HeaderCardConfig): void {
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

    private buildSchema(hass: HomeAssistant): SchemaItem[] {
        return [
            { name: "title", selector: { text: {} } },
            { name: "show_date", selector: { boolean: {} } },
            { name: "show_clock", selector: { boolean: {} } },
            {
                name: "timers",
                selector: {
                    entity: {
                        multiple: true,
                        // Timers, and device sensors with an end time or a time left
                        filter: [
                            { domain: "timer" },
                            { domain: "sensor", device_class: "timestamp" },
                            { domain: "sensor", device_class: "duration" },
                        ],
                    },
                },
            },
            {
                name: "chips",
                selector: {
                    select: {
                        multiple: true,
                        mode: "list",
                        options: (["lights", "heating", "co2"] as const).map((chip) => ({
                            value: chip,
                            label: t(hass, chipLabels[chip]),
                        })),
                    },
                },
            },
            {
                name: "co2_threshold",
                selector: {
                    number: {
                        min: 400,
                        max: 5000,
                        step: 50,
                        mode: "box",
                        unit_of_measurement: "ppm",
                    },
                },
            },
            { name: "exclude_entities", selector: { entity: { multiple: true } } },
            { name: "exclude_areas", selector: { area: { multiple: true } } },
        ];
    }

    private computeLabel(item: SchemaItem): string {
        return t(this.hass, `editor.${item.name}` as TranslationKey);
    }

    // The default is shown as a hint, not as a value: a filled-in default
    // would come back while the field is being cleared
    private computeHelper(item: SchemaItem): string | undefined {
        if (item.name === "timers") {
            return t(this.hass, "editor.timers_hint");
        }
        return item.name === "co2_threshold"
            ? t(this.hass, "editor.auto", { entity: `${co2WarnLevel} ppm` })
            : undefined;
    }

    protected override render() {
        if (!this.hass || !this.config) {
            return nothing;
        }
        // Built once per editor so <ha-form> does not re-render on every update
        this.schema ??= this.buildSchema(this.hass);
        const data = {
            ...this.config,
            show_date: this.config.show_date !== false,
            show_clock: this.config.show_clock !== false,
            chips: this.config.chips ?? chipTypes,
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

    private handleValueChanged(event: CustomEvent<{ value: HeaderCardConfig }>): void {
        event.stopPropagation();
        const { show_date, show_clock, chips, co2_threshold, ...rest } = event.detail.value;
        const allChips = chips !== undefined && chipTypes.every((chip) => chips.includes(chip));
        this.config = cleanConfig({
            ...rest,
            type: this.config?.type ?? "custom:ha-dashboard-header-card",
            // Defaults need no entry
            show_date: show_date === false ? false : undefined,
            show_clock: show_clock === false ? false : undefined,
            chips: chips === undefined || allChips ? undefined : chips,
            co2_threshold,
        });
        // An empty chip list is a real choice: no chips at all
        if (chips !== undefined && chips.length === 0) {
            this.config = { ...this.config, chips: [] };
        }
        fireConfigChanged(this, this.config);
    }
}

declare global {
    interface HTMLElementTagNameMap {
        "ha-dashboard-header-card-editor": HaDashboardHeaderCardEditor;
    }
}
