import { LitElement, html, nothing } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import type { HomeAssistant } from "../ha-types";
import { t, type TranslationKey } from "../localize/localize";
import { cleanConfig, fireConfigChanged, loadHaForm, type SchemaItem } from "../editor-helpers";
import type { WeatherCardConfig } from "./weather-card";

const schema: SchemaItem[] = [
    { name: "entity", selector: { entity: { filter: { domain: "weather" } } } },
    { name: "title", selector: { text: {} } },
    { name: "show_forecast", selector: { boolean: {} } },
    { name: "show_meteogram", selector: { boolean: {} } },
];

/** Visual editor for the weather card, built on Home Assistant's <ha-form>. */
@customElement("ha-dashboard-weather-card-editor")
export class HaDashboardWeatherCardEditor extends LitElement {
    @property({ attribute: false }) hass?: HomeAssistant;
    @state() private config?: WeatherCardConfig;

    setConfig(config: WeatherCardConfig): void {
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
        const key = item.name === "entity" ? "editor.weather" : `editor.${item.name}`;
        return t(this.hass, key as TranslationKey);
    }

    private computeHelper(item: SchemaItem): string | undefined {
        return item.name === "show_meteogram" ? t(this.hass, "editor.meteogram_hint") : undefined;
    }

    protected override render() {
        if (!this.hass || !this.config) {
            return nothing;
        }
        // Both parts are shown unless switched off
        const data = {
            ...this.config,
            show_forecast: this.config.show_forecast !== false,
            show_meteogram: this.config.show_meteogram !== false,
        };
        return html`
            <ha-form
                .hass=${this.hass}
                .data=${data}
                .schema=${schema}
                .computeLabel=${(item: SchemaItem) => this.computeLabel(item)}
                .computeHelper=${(item: SchemaItem) => this.computeHelper(item)}
                @value-changed=${this.handleValueChanged}
            ></ha-form>
        `;
    }

    private handleValueChanged(event: CustomEvent<{ value: WeatherCardConfig }>): void {
        event.stopPropagation();
        const { show_forecast, show_meteogram, ...rest } = event.detail.value;
        this.config = cleanConfig({
            ...rest,
            type: this.config?.type ?? "custom:ha-dashboard-weather-card",
            // On is the default and needs no entry
            show_forecast: show_forecast === false ? false : undefined,
            show_meteogram: show_meteogram === false ? false : undefined,
        });
        fireConfigChanged(this, this.config);
    }
}

declare global {
    interface HTMLElementTagNameMap {
        "ha-dashboard-weather-card-editor": HaDashboardWeatherCardEditor;
    }
}
