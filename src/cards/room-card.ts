import { LitElement, css, html, nothing } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import type { HomeAssistant } from "../ha-types";
import { areasWithClimateSensors, findAreaSensor } from "../areas";
import "./room-card-editor";
import { tokens } from "../theme";
import { formatNumber, t } from "../localize/localize";

// Keys are Home Assistant config options, so they stay snake_case
export interface RoomCardConfig {
    type: string;
    area?: string;
    name?: string;
    temperature?: string;
    humidity?: string;
    co2?: string;
    humidity_min?: number;
    humidity_max?: number;
}

type SensorKey = "temperature" | "humidity" | "co2";

const co2WarnLevel = 900;
const defaultHumidityMin = 40;
const defaultHumidityMax = 60;
const unavailableStates = ["unavailable", "unknown"];

/**
 * Room card. Current state: name, temperature, humidity, CO₂.
 * Heating, window, light, fan and preset controls will follow.
 */
@customElement("ha-dashboard-room-card")
export class HaDashboardRoomCard extends LitElement {
    @property({ attribute: false }) hass?: HomeAssistant;
    @state() private config?: RoomCardConfig;

    setConfig(config: RoomCardConfig): void {
        this.config = config;
    }

    static getConfigElement(): HTMLElement {
        return document.createElement("ha-dashboard-room-card-editor");
    }

    /** Default config when the card is added from the card picker. */
    static getStubConfig(hass: HomeAssistant): Partial<RoomCardConfig> {
        const area = areasWithClimateSensors(hass)[0];
        return area ? { area } : {};
    }

    getCardSize(): number {
        return 3;
    }

    getGridOptions() {
        return { columns: 6, min_columns: 4, rows: "auto" };
    }

    /** Numeric value of the configured sensor, or the area's default sensor. */
    private readSensor(key: SensorKey, deviceClass: string): number | undefined {
        const config = this.config;
        if (!config || !this.hass) {
            return undefined;
        }
        const entityId =
            config[key] ??
            (config.area ? findAreaSensor(this.hass, config.area, deviceClass) : undefined);
        const entityState = entityId ? this.hass.states[entityId] : undefined;
        if (!entityState || unavailableStates.includes(entityState.state)) {
            return undefined;
        }
        const value = Number(entityState.state);
        return Number.isFinite(value) ? value : undefined;
    }

    private humidityStatus(humidity: number, min: number, max: number): string {
        if (humidity < min) {
            return t(this.hass, "room_card.humidity_too_dry");
        }
        if (humidity > max) {
            return t(this.hass, "room_card.humidity_too_humid");
        }
        return t(this.hass, "room_card.humidity_in_range");
    }

    protected override render() {
        const config = this.config;
        const hass = this.hass;
        if (!config || !hass) {
            return nothing;
        }
        if (!config.area && !config.temperature && !config.humidity) {
            return html`<ha-card>
                <div class="hint">${t(hass, "room_card.choose_area")}</div>
            </ha-card>`;
        }

        const name =
            config.name ??
            (config.area ? hass.areas?.[config.area]?.name : undefined) ??
            t(hass, "room_card.default_name");
        const temperature = this.readSensor("temperature", "temperature");
        const humidity = this.readSensor("humidity", "humidity");
        const co2 = this.readSensor("co2", "carbon_dioxide");
        const humidityMin = config.humidity_min ?? defaultHumidityMin;
        const humidityMax = config.humidity_max ?? defaultHumidityMax;

        const target = t(hass, "room_card.humidity_target", {
            min: humidityMin,
            max: humidityMax,
        });
        const humidityInRange =
            humidity === undefined || (humidity >= humidityMin && humidity <= humidityMax);
        const humidityTitle =
            humidity === undefined
                ? target
                : `${this.humidityStatus(humidity, humidityMin, humidityMax)} · ${target}`;
        const co2High = co2 !== undefined && co2 > co2WarnLevel;

        return html`
            <ha-card>
                <div class="head">
                    <div class="name">${name}</div>
                </div>
                <div class="values">
                    <div class="temperature">
                        ${
                            temperature === undefined
                                ? "–"
                                : formatNumber(hass, temperature, {
                                      minimumFractionDigits: 1,
                                      maximumFractionDigits: 1,
                                  })
                        }<span class="unit">°C</span>
                    </div>
                    <div class="side">
                        <div
                            class="humidity ${humidityInRange ? "" : "out-of-range"}"
                            title=${humidityTitle}
                        >
                            ${
                                humidity === undefined
                                    ? "–"
                                    : formatNumber(hass, humidity, {
                                          maximumFractionDigits: 0,
                                      })
                            }<span class="unit">%</span>
                        </div>
                        ${
                            co2 === undefined
                                ? nothing
                                : html`<div
                                      class="co2 ${co2High ? "warn" : "ok"}"
                                      title=${co2High ? t(hass, "room_card.co2_elevated") : nothing}
                                  >
                                      ${formatNumber(hass, co2, { maximumFractionDigits: 0 })}
                                      <span class="unit">ppm</span>
                                  </div>`
                        }
                    </div>
                </div>
            </ha-card>
        `;
    }

    static override styles = [
        tokens,
        css`
            ha-card {
                display: block;
                background: var(--hd-card);
                border: 1px solid var(--hd-border);
                border-radius: var(--hd-radius);
                box-shadow: none;
                padding: 18px 20px;
                color: var(--hd-text);
                font-family: var(--hd-font);
            }
            .hint {
                color: var(--hd-muted);
                font-size: 14px;
            }
            .name {
                font-size: 17px;
                font-weight: 600;
            }
            .values {
                display: flex;
                align-items: flex-end;
                gap: 20px;
                margin-top: 14px;
            }
            .temperature {
                font-family: var(--hd-font-num);
                font-size: 44px;
                font-weight: 500;
                line-height: 1;
            }
            .unit {
                font-size: 0.45em;
                color: var(--hd-muted);
                margin-inline-start: 2px;
            }
            .side {
                display: flex;
                flex-direction: column;
                gap: 4px;
                font-family: var(--hd-font-num);
            }
            .humidity {
                font-size: 24px;
                color: var(--hd-humidity);
                font-weight: 600;
            }
            .humidity.out-of-range {
                text-decoration: underline wavy var(--hd-warn);
                text-underline-offset: 4px;
            }
            .co2 {
                font-size: 15px;
            }
            .co2.ok {
                color: var(--hd-ok);
            }
            .co2.warn {
                color: var(--hd-warn);
            }
        `,
    ];
}

declare global {
    interface HTMLElementTagNameMap {
        "ha-dashboard-room-card": HaDashboardRoomCard;
    }
}
