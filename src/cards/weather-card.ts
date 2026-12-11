import { LitElement, css, html, nothing, svg, type PropertyValues } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import type { HassEntityState, HomeAssistant } from "../ha-types";
import { cardBase, tokens, applyTheme } from "../theme";
import {
    formatNumber,
    formatPercent,
    formatTime,
    formatWeekday,
    dayKey,
    t,
    zonedParts,
} from "../localize/localize";
import {
    dayForecastType,
    finite,
    forecastDays,
    meteogramPoints,
    supportsForecast,
    type ForecastEvent,
    type Forecasts,
    type ForecastType,
} from "../forecast";
import { weatherIcon } from "../weather-icons";
import "./weather-card-editor";

export interface WeatherCardConfig {
    type: string;
    entity?: string;
    title?: string;
    /** Day row; default on */
    show_forecast?: boolean;
    /** Meteogram for the next 24 hours; default on, needs hourly forecasts */
    show_meteogram?: boolean;
}

const forecastDayCount = 7;
// Meteogram drawn into a 240 × 100 view box
const chartWidth = 240;
const chartHeight = 100;
const tickHours = 6;
// The meteogram needs at least this many hourly entries
const minPoints = 2;
// Entries move into the past even if no event arrives
const redrawInterval = 5 * 60 * 1000;
// Retry when the entity is not loaded yet, e.g. right after HA starts
const retryDelay = 15 * 1000;

/** Rain intensity bands of the precipitation axis, from the bottom up. */
const rainLevels = ["light", "moderate", "heavy"] as const;
// Upper limits of the bands in mm per hour, as the German weather service
// classes rain; the heavy band ends where bars stop growing
const rainLimitsMm = [2.5, 10, 30];
const millimetresPerInch = 25.4;

/** Band limits in the entity's precipitation unit, per hour. */
function rainLimits(unit: string): number[] {
    if (unit === "in") {
        return rainLimitsMm.map((limit) => limit / millimetresPerInch);
    }
    return rainLimitsMm;
}

/** Index of the band a rate per hour falls into. */
function rainLevel(rate: number, limits: number[]): number {
    const index = limits.findIndex((limit) => rate < limit);
    return index === -1 ? limits.length - 1 : index;
}

/**
 * Bar height as a share of the plot: the axis is fixed, each band takes a
 * third, and the scale is linear within a band. So drizzle stays low and a
 * downpour reaches the top band whatever else the day brings.
 */
function rainHeight(rate: number, limits: number[]): number {
    const level = rainLevel(rate, limits);
    const lower = level === 0 ? 0 : limits[level - 1];
    const share = Math.min(1, (rate - lower) / (limits[level] - lower));
    return (level + share) / limits.length;
}

/** Whether a weather entity has a state the card can show. */
function isUnavailable(entityState: HassEntityState): boolean {
    return entityState.state === "unavailable";
}

/**
 * Weather card: current values, the forecast for the coming days and a
 * meteogram for the next 24 hours (precipitation bars, temperature line).
 */
@customElement("ha-dashboard-weather-card")
export class HaDashboardWeatherCard extends LitElement {
    @property({ attribute: false }) hass?: HomeAssistant;
    @state() private config?: WeatherCardConfig;
    @state() private forecasts: Forecasts = {};
    // Types the entity rejected, or that delivered no forecast
    @state() private failed: ForecastType[] = [];
    private subscriptions: Promise<() => Promise<void>>[] = [];
    private subscriptionKey = "";
    private subscribedConnection?: HomeAssistant["connection"];
    private generation = 0;
    private retryTimer?: number;
    private redrawTimer?: number;

    setConfig(config: WeatherCardConfig): void {
        if (config.entity !== this.config?.entity) {
            // Late events of the old entity must not land in the new card
            this.unsubscribe();
            this.subscriptionKey = "";
            this.forecasts = {};
            this.failed = [];
        }
        this.config = config;
    }

    static getConfigElement(): HTMLElement {
        return document.createElement("ha-dashboard-weather-card-editor");
    }

    static getStubConfig(hass: HomeAssistant): WeatherCardConfig {
        const entity = Object.keys(hass.states)
            .filter((entityId) => entityId.startsWith("weather."))
            .sort()[0];
        return { type: "custom:ha-dashboard-weather-card", entity };
    }

    getCardSize(): number {
        return 6;
    }

    // Sections layout from HA 2024.11 on (12 columns)
    getGridOptions() {
        return { columns: 12, min_columns: 6 };
    }

    // Sections layout before HA 2024.11 (4 columns)
    getLayoutOptions() {
        return { grid_columns: 4, grid_min_columns: 2 };
    }

    override connectedCallback(): void {
        super.connectedCallback();
        this.redrawTimer = window.setInterval(() => this.requestUpdate(), redrawInterval);
        // Subscribe again after the card was detached, e.g. in the editor preview
        this.subscriptionKey = "";
        this.requestUpdate();
    }

    override disconnectedCallback(): void {
        super.disconnectedCallback();
        window.clearInterval(this.redrawTimer);
        this.unsubscribe();
        this.subscriptionKey = "";
    }

    private get entityState(): HassEntityState | undefined {
        const entityId = this.config?.entity;
        return entityId ? this.hass?.states[entityId] : undefined;
    }

    /** Forecast types to subscribe to: one for the day row, hourly for the meteogram. */
    private wantedTypes(entityState: HassEntityState): ForecastType[] {
        const types = new Set<ForecastType>();
        if (this.config?.show_forecast !== false) {
            const type = dayForecastType(entityState);
            if (type) {
                types.add(type);
            }
        }
        if (this.config?.show_meteogram !== false && supportsForecast(entityState, "hourly")) {
            types.add("hourly");
        }
        return [...types];
    }

    // Subscriptions

    private unsubscribe(): void {
        this.generation += 1;
        window.clearTimeout(this.retryTimer);
        for (const subscription of this.subscriptions) {
            subscription.then((unsubscribe) => unsubscribe()).catch(() => undefined);
        }
        this.subscriptions = [];
    }

    private subscribe(entityId: string, types: ForecastType[]): void {
        this.unsubscribe();
        const connection = this.hass?.connection;
        if (!connection) {
            return;
        }
        const generation = this.generation;
        if (this.failed.length > 0) {
            this.failed = [];
        }
        const markFailed = (type: ForecastType) => {
            if (!this.failed.includes(type)) {
                this.failed = [...this.failed, type];
            }
        };
        for (const type of types) {
            // The first event can arrive before the promise resolves, so the
            // data is only ever taken from the callback
            const subscription = connection.subscribeMessage<ForecastEvent>(
                (event) => {
                    if (generation !== this.generation) {
                        return;
                    }
                    if (event.forecast) {
                        this.forecasts = { ...this.forecasts, [type]: event.forecast };
                        if (this.failed.includes(type)) {
                            this.failed = this.failed.filter((item) => item !== type);
                        }
                    } else if (!this.forecasts[type]) {
                        // No data yet, e.g. right after HA starts; real data may follow
                        markFailed(type);
                    }
                },
                { type: "weather/subscribe_forecast", entity_id: entityId, forecast_type: type },
            );
            subscription.catch((error: { code?: string } | undefined) => {
                if (generation !== this.generation) {
                    return;
                }
                if (error?.code === "invalid_entity_id") {
                    // Not loaded yet: try again a little later
                    window.clearTimeout(this.retryTimer);
                    this.retryTimer = window.setTimeout(() => {
                        this.subscriptionKey = "";
                        this.requestUpdate();
                    }, retryDelay);
                } else {
                    markFailed(type);
                }
            });
            this.subscriptions.push(subscription);
        }
    }

    /** Subscribes when the entity, the wanted types or its availability change. */
    private updateSubscription(): void {
        const entityState = this.entityState;
        // "unknown" only means no current condition; forecasts may still come
        const available = entityState !== undefined && !isUnavailable(entityState);
        const types = available ? this.wantedTypes(entityState) : [];
        const key = `${this.config?.entity}|${types.join(",")}|${available}`;
        const connection = this.hass?.connection;
        if (key === this.subscriptionKey && connection === this.subscribedConnection) {
            return;
        }
        this.subscriptionKey = key;
        this.subscribedConnection = connection;
        if (types.length > 0 && entityState) {
            this.subscribe(entityState.entity_id, types);
        } else {
            this.unsubscribe();
        }
    }

    /** Skips re-rendering when the weather entity did not change. */
    protected override shouldUpdate(changed: PropertyValues): boolean {
        applyTheme(this, this.hass);
        if (changed.size !== 1 || !changed.has("hass")) {
            return true;
        }
        const previous = changed.get("hass") as HomeAssistant | undefined;
        const hass = this.hass;
        const entityId = this.config?.entity;
        return (
            !previous ||
            !hass ||
            !entityId ||
            previous.states[entityId] !== hass.states[entityId] ||
            previous.connection !== hass.connection ||
            previous.locale !== hass.locale ||
            previous.language !== hass.language
        );
    }

    // Before rendering, so state set while subscribing needs no second render
    protected override willUpdate(): void {
        if (this.isConnected) {
            this.updateSubscription();
        }
    }

    // Rendering

    private format(value: number | undefined, digits = 0): string {
        return value === undefined
            ? "–"
            : formatNumber(this.hass, value, { maximumFractionDigits: digits });
    }

    /** Day row value: one decimal, none from −10° down so frost fits on phones. */
    private formatDay(value: number | undefined): string {
        return `${this.format(value, value !== undefined && value <= -10 ? 0 : 1)}°`;
    }

    /** Translated condition, e.g. "Bewölkt"; HA's own translations where available. */
    private conditionText(entityState: HassEntityState, condition = entityState.state): string {
        const hass = this.hass;
        const formatted = hass?.formatEntityState?.(entityState, condition);
        if (formatted) {
            return formatted;
        }
        return (
            hass?.localize?.(`component.weather.entity_component._.state.${condition}`) || condition
        );
    }

    private renderIcon(path: string) {
        return html`<svg
            class="icon"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.4"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
        >
            <path d=${path} />
        </svg>`;
    }

    private renderCurrent(entityState: HassEntityState, title: string) {
        const attributes = entityState.attributes;
        const temperature = finite(attributes.temperature);
        const humidity = finite(attributes.humidity);
        const unit = attributes.temperature_unit ?? "°C";
        const details = [this.conditionText(entityState)];
        if (humidity !== undefined) {
            details.push(
                t(this.hass, "weather_card.humidity", {
                    value: formatPercent(this.hass, humidity),
                }),
            );
        }
        const condition = entityState.state;
        const showIcon = condition !== "unavailable" && condition !== "unknown";
        return html`<div class="current">
            <div>
                ${title ? html`<h2 class="section-title">${title}</h2>` : nothing}
                <p class="temperature">
                    ${this.format(temperature, 1)}<span class="unit"
                        >&nbsp;<bdi dir="ltr">${unit}</bdi></span
                    >
                </p>
                <p class="details">${details.join(" · ")}</p>
            </div>
            ${showIcon ? this.renderIcon(weatherIcon(condition)) : nothing}
        </div>`;
    }

    private renderDays(entityState: HassEntityState) {
        const type = dayForecastType(entityState);
        const entries = type ? this.forecasts[type] : undefined;
        if (!type || (!entries && this.failed.includes(type))) {
            return html`<p class="hint days-placeholder">
                ${t(this.hass, "weather_card.no_forecast")}
            </p>`;
        }
        if (!entries) {
            return html`<p class="hint days-placeholder">
                ${t(this.hass, "weather_card.loading")}
            </p>`;
        }
        const days = forecastDays(this.hass, entries, type, forecastDayCount);
        if (days.length === 0) {
            return html`<p class="hint days-placeholder">
                ${t(this.hass, "weather_card.no_forecast")}
            </p>`;
        }
        const today = dayKey(this.hass, new Date());
        return html`<ul
            class="days"
            style="--days: ${days.length}"
            aria-label=${t(this.hass, "weather_card.forecast")}
        >
            ${days.map((day) => {
                const label = t(this.hass, "weather_card.day_label", {
                    day: formatWeekday(this.hass, day.key, "long"),
                    high: this.formatDay(day.high),
                    low: this.formatDay(day.low),
                });
                const condition = day.condition
                    ? `, ${this.conditionText(entityState, day.condition)}`
                    : "";
                // The label is read as text: aria-label on list items is unreliable
                return html`<li
                    class=${day.key === today ? "today" : ""}
                    aria-current=${day.key === today ? "date" : nothing}
                >
                    <span class="visually-hidden">${label + condition}</span>
                    <span class="day" aria-hidden="true">${formatWeekday(this.hass, day.key)}</span>
                    <span class="high" aria-hidden="true">${this.formatDay(day.high)}</span>
                    <span class="low" aria-hidden="true">${this.formatDay(day.low)}</span>
                </li>`;
            })}
        </ul>`;
    }

    private renderMeteogramHead(showPrecipitation: boolean) {
        return html`<div class="meteogram-head">
            <p class="meteogram-title">${t(this.hass, "weather_card.meteogram")}</p>
            <ul class="legend">
                <li>
                    <span class="key temperature-key"></span
                    >${t(this.hass, "climate_card.temperature")}
                </li>
                ${
                    showPrecipitation
                        ? html`<li>
                              <span class="key precipitation-key"></span>${t(
                                  this.hass,
                                  "weather_card.precipitation",
                              )}
                          </li>`
                        : nothing
                }
            </ul>
        </div>`;
    }

    /** Hour labels at multiples of six hours in the user's time zone. */
    private meteogramTicks(from: number): { position: number; label: string }[] {
        const hour = 60 * 60 * 1000;
        const ticks: { position: number; label: string }[] = [];
        // The last label would stick out of the card, so the end is left out
        for (let step = 0; step < 24; step += 1) {
            const time = from + step * hour;
            if (zonedParts(this.hass, new Date(time)).hour % tickHours === 0) {
                ticks.push({
                    position: step / 24,
                    label: formatTime(this.hass, new Date(time)),
                });
            }
        }
        return ticks;
    }

    /** Text alternative for the meteogram; leaves out values that are missing. */
    private meteogramLabel(
        temperatures: number[],
        rain: number[],
        unit: string,
        precipitationUnit: string,
    ): string {
        // Rain is given per hour, with the band the highest rate falls into
        const withUnit = (value: string, suffix: string) => `${value}\u00a0${suffix}`;
        const temperature = {
            min: withUnit(this.format(Math.min(...temperatures)), unit),
            max: withUnit(this.format(Math.max(...temperatures)), unit),
        };
        const rainMax = Math.max(...rain);
        const level = rainLevels[rainLevel(rainMax, rainLimits(precipitationUnit))];
        const precipitation = `${withUnit(this.format(rainMax, 1), `${precipitationUnit}/h`)} (${t(
            this.hass,
            `weather_card.rain_${level}`,
        )})`;
        if (temperatures.length > 0 && rain.length > 0) {
            return t(this.hass, "weather_card.meteogram_label", { ...temperature, precipitation });
        }
        return temperatures.length > 0
            ? t(this.hass, "weather_card.meteogram_label_temperature", temperature)
            : t(this.hass, "weather_card.meteogram_label_precipitation", { precipitation });
    }

    private renderMeteogram(entityState: HassEntityState) {
        const hourly = this.forecasts.hourly;
        if (!hourly) {
            return this.failed.includes("hourly")
                ? nothing
                : html`<div class="meteogram">
                      ${this.renderMeteogramHead(true)}
                      <p class="hint chart-placeholder">${t(this.hass, "weather_card.loading")}</p>
                  </div>`;
        }
        const { from, points } = meteogramPoints(hourly);
        const unit = entityState.attributes.temperature_unit ?? "°C";
        const precipitationUnit = entityState.attributes.precipitation_unit ?? "mm";
        const temperatures = points
            .map((point) => point.temperature)
            .filter((value): value is number => value !== undefined);
        // Rates per hour, so 3-hour entries compare with hourly ones
        const rain = points.flatMap((point) =>
            point.precipitation === undefined ? [] : [point.precipitation / point.hours],
        );
        const hasRain = rain.length > 0;
        if (points.length < minPoints || (temperatures.length === 0 && !hasRain)) {
            return nothing;
        }
        const hasTemperature = temperatures.length > 0;

        // Temperature axis: whole degrees with an even span, so the middle is whole too
        let low = hasTemperature ? Math.floor(Math.min(...temperatures)) : 0;
        let high = hasTemperature ? Math.ceil(Math.max(...temperatures)) : 2;
        if (high - low < 2) {
            high = low + 2;
        }
        if ((high - low) % 2 !== 0) {
            high += 1;
        }
        const limits = rainLimits(precipitationUnit);
        const y = (value: number) => chartHeight - ((value - low) / (high - low)) * chartHeight;
        const line = points
            .filter((point) => point.temperature !== undefined)
            .map((point) => {
                const x = ((point.start + point.end) / 2) * chartWidth;
                return `${x.toFixed(2)},${y(point.temperature!).toFixed(2)}`;
            })
            .join(" ");
        const ticks = this.meteogramTicks(from);
        const label = this.meteogramLabel(temperatures, rain, unit, precipitationUnit);
        return html`<div class="meteogram">
            ${this.renderMeteogramHead(hasRain)}
            <div class="chart ${hasRain ? "" : "no-rain"}">
                <div class="axis temperature-axis" aria-hidden="true">
                    ${
                        hasTemperature
                            ? html`<span>${formatNumber(this.hass, high)}°</span>
                                  <span>${formatNumber(this.hass, (low + high) / 2)}°</span>
                                  <span>${formatNumber(this.hass, low)}°</span>`
                            : nothing
                    }
                </div>
                <div class="plot ${hasRain ? "rain-bands" : ""}" role="img" aria-label=${label}>
                    <!-- Physical positions: the whole plot is mirrored in RTL -->
                    ${
                        hasRain
                            ? html`<div class="bars" aria-hidden="true">
                                  ${points.map((point) => {
                                      if (!point.precipitation) {
                                          return nothing;
                                      }
                                      const rate = point.precipitation / point.hours;
                                      return html`<span
                                          class=${rainLevels[rainLevel(rate, limits)]}
                                          style="left: ${point.start * 100}%; width: ${
                                              (point.end - point.start) * 100
                                          }%; height: ${rainHeight(rate, limits) * 100}%"
                                      ></span>`;
                                  })}
                              </div>`
                            : nothing
                    }
                    <svg
                        viewBox="0 0 ${chartWidth} ${chartHeight}"
                        preserveAspectRatio="none"
                        aria-hidden="true"
                    >
                        ${
                            hasTemperature
                                ? svg`<polyline class="temperature-line" points=${line} />`
                                : nothing
                        }
                    </svg>
                </div>
                ${
                    hasRain
                        ? html`<div class="axis precipitation-axis" aria-hidden="true">
                              ${[...rainLevels]
                                  .reverse()
                                  .map(
                                      (level) =>
                                          html`<span
                                              >${t(this.hass, `weather_card.rain_${level}`)}</span
                                          >`,
                                  )}
                          </div>`
                        : nothing
                }
                <div class="ticks" aria-hidden="true">
                    ${ticks.map(
                        (tick) =>
                            html`<span style="inset-inline-start: ${tick.position * 100}%"
                                >${tick.label}</span
                            >`,
                    )}
                </div>
            </div>
        </div>`;
    }

    protected override render() {
        const { config, hass } = this;
        if (!config || !hass) {
            return nothing;
        }
        const title = config.title ?? t(hass, "weather_card.title");
        const heading = title ? html`<h2 class="section-title">${title}</h2>` : nothing;
        if (!config.entity) {
            return html`<ha-card>
                ${heading}
                <p class="hint">${t(hass, "weather_card.no_entity")}</p>
            </ha-card>`;
        }
        const entityState = this.entityState;
        if (!entityState) {
            return html`<ha-card>
                ${heading}
                <p class="warning">
                    ${t(hass, "weather_card.entity_missing", { entity: config.entity })}
                </p>
            </ha-card>`;
        }
        const available = !isUnavailable(entityState);
        return html`<ha-card>
            ${this.renderCurrent(entityState, title)}
            ${available && config.show_forecast !== false ? this.renderDays(entityState) : nothing}
            ${
                available &&
                config.show_meteogram !== false &&
                supportsForecast(entityState, "hourly")
                    ? this.renderMeteogram(entityState)
                    : nothing
            }
        </ha-card>`;
    }

    static override styles = [
        tokens,
        cardBase,
        css`
            ha-card {
                display: flex;
                flex-direction: column;
                gap: 20px;
            }
            p,
            ul {
                margin: 0;
            }
            ul {
                list-style: none;
                padding: 0;
            }
            .hint {
                color: var(--hd-muted);
                font-size: 14px;
            }
            .warning {
                color: var(--hd-warn-text);
                font-size: 14px;
            }

            /* Current weather */
            .current {
                display: flex;
                justify-content: space-between;
                align-items: flex-start;
                gap: 12px;
            }
            .section-title + .temperature {
                margin-top: 10px;
            }
            .temperature {
                font-family: var(--hd-font-num);
                font-size: 48px;
                font-weight: 500;
                line-height: 1;
            }
            .unit {
                font-size: 20px;
                color: var(--hd-muted);
            }
            .details {
                margin-top: 6px;
                font-size: 14px;
                color: var(--hd-muted);
            }
            .icon {
                flex: none;
                width: 64px;
                height: 64px;
                color: var(--hd-muted);
            }

            /* Days */
            .days {
                display: grid;
                grid-template-columns: repeat(var(--days), minmax(0, 1fr));
                gap: 4px;
                text-align: center;
            }
            .days li {
                display: flex;
                flex-direction: column;
                min-width: 0;
                overflow-wrap: anywhere;
                font-variant-numeric: tabular-nums;
                padding: 10px 0;
                border-radius: var(--hd-radius-sm);
            }
            .days li.today {
                background: var(--hd-surface);
            }
            .day,
            .low {
                font-size: 12px;
                color: var(--hd-muted);
            }
            .high {
                margin-top: 6px;
                font-size: 15px;
                font-weight: 600;
            }
            .low {
                margin-top: 2px;
            }
            .days-placeholder {
                min-height: var(--days-height);
                display: grid;
                place-items: center;
            }

            /* Meteogram */
            ha-card {
                --days-height: 74px;
                --plot-height: clamp(150px, 22cqi, 240px);
            }
            .meteogram {
                display: flex;
                flex-direction: column;
                gap: 10px;
            }
            .meteogram-head {
                display: flex;
                flex-wrap: wrap;
                justify-content: space-between;
                align-items: center;
                gap: 8px;
            }
            .meteogram-title {
                font-size: 13px;
                font-weight: 600;
            }
            .legend {
                display: flex;
                flex-wrap: wrap;
                gap: 6px 14px;
                font-size: 12px;
                color: var(--hd-muted);
            }
            .legend li {
                display: inline-flex;
                align-items: center;
                gap: 6px;
            }
            .temperature-key {
                width: 14px;
                height: 3px;
                border-radius: 2px;
                background: var(--hd-temp-line);
            }
            /* The three intensity colours, light at the bottom as in the plot */
            .precipitation-key {
                width: 10px;
                height: 10px;
                border-radius: 2px;
                background: linear-gradient(
                    to top,
                    var(--hd-meteo-rain-light) 0 34%,
                    var(--hd-meteo-rain-moderate) 34% 67%,
                    var(--hd-meteo-rain-heavy) 67%
                );
            }
            .chart {
                display: grid;
                /* The rain axis holds words, their width depends on the language */
                grid-template-columns: 34px minmax(0, 1fr) auto;
                column-gap: 6px;
                row-gap: 6px;
            }
            .chart.no-rain {
                grid-template-columns: 34px minmax(0, 1fr);
            }
            .axis,
            .plot {
                height: var(--plot-height);
            }
            .axis {
                display: flex;
                flex-direction: column;
                justify-content: space-between;
                font-size: 11px;
                color: var(--hd-muted);
            }
            /* The line's scale in the line's colour, as in the climate card */
            .temperature-axis {
                color: var(--hd-temp-text);
                text-align: end;
            }
            /* Each band label sits in the middle of its third */
            .precipitation-axis {
                display: grid;
                grid-template-rows: repeat(3, minmax(0, 1fr));
                align-items: center;
                white-space: nowrap;
            }
            .plot {
                position: relative;
                border-block: 1px solid var(--hd-border);
                /* Mirror in right-to-left languages, like the climate chart */
                transform: scaleX(var(--scale-direction, 1));
            }
            /* Borders between the intensity bands, behind the bars */
            .plot.rain-bands::before {
                content: "";
                position: absolute;
                inset: calc(100% / 3) 0;
                border-block: 1px dashed var(--hd-border);
            }
            .bars span {
                position: absolute;
                bottom: 0;
                /* Drizzle stays visible */
                min-height: 2px;
                box-sizing: border-box;
                border-inline: 1.5px solid transparent;
                background-clip: padding-box;
                border-radius: 3px 3px 0 0;
            }
            .bars .light {
                background-color: var(--hd-meteo-rain-light);
            }
            .bars .moderate {
                background-color: var(--hd-meteo-rain-moderate);
            }
            .bars .heavy {
                background-color: var(--hd-meteo-rain-heavy);
            }
            .plot svg {
                position: absolute;
                inset: 0;
                width: 100%;
                height: 100%;
                overflow: visible;
            }
            .temperature-line {
                fill: none;
                stroke: var(--hd-temp-line);
                stroke-width: 2.5;
                stroke-linejoin: round;
                vector-effect: non-scaling-stroke;
            }
            .ticks {
                grid-column: 2;
                position: relative;
                height: 14px;
                font-size: 11px;
                color: var(--hd-muted);
            }
            .ticks span {
                position: absolute;
                transform: translateX(calc(-50% * var(--scale-direction, 1)));
                white-space: nowrap;
            }
            .chart-placeholder {
                /* Plot plus the hour labels below it */
                height: calc(var(--plot-height) + 20px);
                display: grid;
                place-items: center;
            }

            /* Very narrow cards: hour labels every 12 hours, "12:00 AM" needs room */
            @container (max-width: 360px) {
                .ticks span:nth-child(even) {
                    display: none;
                }
            }

            /* Narrow cards, e.g. on phones */
            @container (max-width: 400px) {
                ha-card {
                    gap: 16px;
                    --days-height: 68px;
                    --plot-height: 150px;
                }
                .temperature {
                    font-size: 44px;
                }
                .unit {
                    font-size: 18px;
                }
                .icon {
                    width: 52px;
                    height: 52px;
                }
                .days {
                    gap: 2px;
                }
                .days li {
                    padding: 8px 0;
                    border-radius: var(--hd-radius-xs);
                }
                .high {
                    margin-top: 4px;
                    font-size: 14px;
                    letter-spacing: -0.01em;
                }
            }

            /* Very narrow cards, after the rules above: frost values such as "−9,8°" still fit */
            @container (max-width: 340px) {
                ha-card {
                    --days-height: 65px;
                }
                .high {
                    font-size: 13px;
                }
                .low {
                    font-size: 11px;
                }
            }
        `,
    ];
}

declare global {
    interface HTMLElementTagNameMap {
        "ha-dashboard-weather-card": HaDashboardWeatherCard;
    }
}
