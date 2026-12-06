import { LitElement, css, html, nothing, svg, type PropertyValues, type TemplateResult } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import type { HomeAssistant } from "../ha-types";
import { areasWithClimateSensors, findAreaSensor } from "../areas";
import { cardBase, tokens, applyTheme, enablePressedStates } from "../theme";
import { formatNumber, formatPercent, formatTime, percentSuffix, t } from "../localize/localize";
import {
    appendLiveValue,
    currentValue,
    historyWindow,
    loadHistory,
    sampleSeries,
    seriesStats,
    sourceUnit,
    valueSource,
    type HistoryPoint,
    type ValueSource,
} from "../history";
import "./climate-card-editor";
import { openMoreInfo } from "../actions";
import { placeName, type ClimateCardConfig, type ClimatePlace } from "../climate-places";

type HumidityStatus = "dry" | "humid" | "in-range";

const defaultHumidityMin = 40;
const defaultHumidityMax = 60;
// Chart: 5-minute steps over 24 hours, drawn into a 240 × 100 view box
const chartSteps = 288;
const chartWidth = 240;
const chartHeight = 100;
// Temperature axis padding and minimum span, in °C (scaled for °F)
const temperaturePadding = 1;
const temperatureMinSpan = 2;
const fahrenheitFactor = 1.8;
// Hour labels every 6 hours; labels closer than this to "now" are hidden, in px
const tickHours = 6;
const tickGap = 8;
// History is fetched again when the page was in the background this long
const refetchAge = 10 * 60 * 1000;
// The chart moves on even if no value changes
const redrawInterval = 5 * 60 * 1000;

const statusKeys = {
    dry: "room_card.humidity_too_dry",
    humid: "room_card.humidity_too_humid",
    "in-range": "room_card.humidity_in_range",
} as const;

interface PlaceHistory {
    temperature: HistoryPoint[];
    humidity: HistoryPoint[];
}

/** Polyline points for each unbroken run of samples; gaps split the line. */
function runs(samples: (number | null)[], y: (value: number) => number): string[] {
    const result: string[] = [];
    let current: string[] = [];
    for (const [index, value] of samples.entries()) {
        if (value === null) {
            if (current.length > 0) {
                result.push(current.join(" "));
            }
            current = [];
            continue;
        }
        const x = (index / (samples.length - 1)) * chartWidth;
        current.push(`${x.toFixed(2)},${y(value).toFixed(2)}`);
    }
    if (current.length > 0) {
        result.push(current.join(" "));
    }
    return result;
}

/**
 * Climate card: humidity and temperature of several places, with a 24 hour
 * chart against the humidity target range. Places are pills at the top.
 */
@customElement("ha-dashboard-climate-card")
export class HaDashboardClimateCard extends LitElement {
    @property({ attribute: false }) hass?: HomeAssistant;
    @state() private config?: ClimateCardConfig;
    @state() private selected = 0;
    @state() private history?: PlaceHistory;
    @state() private loadFailed = false;
    private loadedKey?: string;
    private redrawTimer?: number;
    private wasConnected = true;
    private tickObserver: ResizeObserver;
    private observedTicks?: Element;
    // Hour labels of the last render and of the last crowding check
    private ticksKey = "";
    private checkedTicksKey = "";

    constructor() {
        super();
        // Bound once so the same function can be added and removed as listener
        this.handleVisibilityChange = this.handleVisibilityChange.bind(this);
        this.hideCrowdedTicks = this.hideCrowdedTicks.bind(this);
        this.tickObserver = new ResizeObserver(this.hideCrowdedTicks);
        enablePressedStates(this);
    }

    setConfig(config: ClimateCardConfig): void {
        this.config = config;
        this.selected = Math.min(this.selected, Math.max(0, (config.places?.length ?? 1) - 1));
    }

    static getConfigElement(): HTMLElement {
        return document.createElement("ha-dashboard-climate-card-editor");
    }

    /** One place per area with climate sensors, plus a weather entity as "outside". */
    static getStubConfig(hass: HomeAssistant): ClimateCardConfig {
        const places: ClimatePlace[] = areasWithClimateSensors(hass)
            .slice(0, 3)
            .map((area) => ({
                name: hass.areas[area]?.name,
                temperature: findAreaSensor(hass, area, "temperature"),
                humidity: findAreaSensor(hass, area, "humidity"),
            }));
        const weather = Object.keys(hass.states)
            .filter((entityId) => entityId.startsWith("weather."))
            .sort()[0];
        if (weather) {
            places.push({
                name: t(hass, "climate_card.outside"),
                temperature: weather,
                humidity: weather,
                target: false,
            });
        }
        return { type: "custom:ha-dashboard-climate-card", places };
    }

    getCardSize(): number {
        return 7;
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
        document.addEventListener("visibilitychange", this.handleVisibilityChange);
        // Label widths change once the web font has loaded
        document.fonts?.addEventListener("loadingdone", this.hideCrowdedTicks);
        this.redrawTimer = window.setInterval(() => this.requestUpdate(), redrawInterval);
        // Observe the labels again, e.g. after the card was moved to another column
        this.requestUpdate();
    }

    override disconnectedCallback(): void {
        super.disconnectedCallback();
        document.removeEventListener("visibilitychange", this.handleVisibilityChange);
        window.clearInterval(this.redrawTimer);
        document.fonts?.removeEventListener("loadingdone", this.hideCrowdedTicks);
        this.tickObserver.disconnect();
        this.observedTicks = undefined;
        this.checkedTicksKey = "";
    }

    protected override updated(): void {
        // Lit also renders while disconnected; boxes are all zero then
        if (!this.isConnected) {
            return;
        }
        const ticks = this.renderRoot.querySelector(".ticks") ?? undefined;
        if (ticks !== this.observedTicks) {
            this.tickObserver.disconnect();
            if (ticks) {
                // Calls hideCrowdedTicks once right after observing
                this.tickObserver.observe(ticks);
            }
            this.observedTicks = ticks;
            this.checkedTicksKey = this.ticksKey;
        } else if (this.ticksKey !== this.checkedTicksKey) {
            this.checkedTicksKey = this.ticksKey;
            this.hideCrowdedTicks();
        }
    }

    /** Hides hour labels that would touch the "now" label at the current width. */
    private hideCrowdedTicks(): void {
        const now = this.renderRoot.querySelector(".ticks .now");
        if (!now) {
            return;
        }
        const nowBox = now.getBoundingClientRect();
        const ticks = [...this.renderRoot.querySelectorAll(".ticks .tick")];
        // Read all boxes before changing anything, to avoid repeated layouts
        const crowded = ticks.map((tick) => {
            const box = tick.getBoundingClientRect();
            return box.right + tickGap > nowBox.left && box.left - tickGap < nowBox.right;
        });
        for (const [index, tick] of ticks.entries()) {
            tick.toggleAttribute("data-crowded", crowded[index]);
        }
    }

    private get places(): ClimatePlace[] {
        return this.config?.places ?? [];
    }

    private get place(): ClimatePlace | undefined {
        return this.places[this.selected];
    }

    private sources(place: ClimatePlace | undefined) {
        return {
            temperature: place?.temperature
                ? valueSource(place.temperature, "temperature")
                : undefined,
            humidity: place?.humidity ? valueSource(place.humidity, "humidity") : undefined,
        };
    }

    // Loading history

    private handleVisibilityChange(): void {
        if (document.visibilityState === "visible") {
            this.loadHistory(refetchAge);
        }
    }

    private async loadHistory(maxAge = Infinity): Promise<void> {
        const hass = this.hass;
        const place = this.place;
        if (!hass || !place) {
            this.history = undefined;
            return;
        }
        const key = `${this.selected}|${place.temperature}|${place.humidity}`;
        if (key !== this.loadedKey) {
            this.history = undefined;
        }
        this.loadedKey = key;
        const { temperature, humidity } = this.sources(place);
        const load = (source: ValueSource | undefined) =>
            source ? loadHistory(hass, source, maxAge) : Promise.resolve([]);
        try {
            const [temperaturePoints, humidityPoints] = await Promise.all([
                load(temperature),
                load(humidity),
            ]);
            // The user may have picked another place in the meantime
            if (key === this.loadedKey) {
                this.loadFailed = false;
                this.history = { temperature: temperaturePoints, humidity: humidityPoints };
            }
        } catch (error) {
            console.error(error);
            if (key === this.loadedKey) {
                this.loadFailed = true;
            }
        }
    }

    /** Skips re-rendering when the selected place's entities did not change. */
    protected override shouldUpdate(changed: PropertyValues): boolean {
        applyTheme(this, this.hass);
        if (changed.size !== 1 || !changed.has("hass")) {
            return true;
        }
        const previous = changed.get("hass") as HomeAssistant | undefined;
        const hass = this.hass;
        if (
            !previous ||
            !hass ||
            previous.connected !== hass.connected ||
            previous.locale !== hass.locale ||
            previous.language !== hass.language
        ) {
            return true;
        }
        const place = this.place;
        return [place?.temperature, place?.humidity].some(
            (entityId) => entityId && previous.states[entityId] !== hass.states[entityId],
        );
    }

    protected override willUpdate(changed: PropertyValues): void {
        if (changed.has("config") || changed.has("selected")) {
            // Other places get no live values, so their cache may be outdated
            this.loadHistory(refetchAge);
            return;
        }
        if (!changed.has("hass") || !this.hass) {
            return;
        }
        // Fetch again after the connection was lost, values may be missing
        const connected = this.hass.connected !== false;
        const reconnected = connected && !this.wasConnected;
        this.wasConnected = connected;
        if (reconnected || (connected && this.loadFailed && !this.history)) {
            this.loadHistory(0);
            return;
        }
        if (!this.history) {
            return;
        }
        const { temperature, humidity } = this.sources(this.place);
        this.history = {
            temperature: temperature
                ? (appendLiveValue(this.hass, temperature) ?? this.history.temperature)
                : [],
            humidity: humidity
                ? (appendLiveValue(this.hass, humidity) ?? this.history.humidity)
                : [],
        };
    }

    // Place tabs

    private selectPlace(index: number): void {
        this.selected = index;
    }

    /** Arrow keys, Home and End move between the place tabs. */
    private handleTabKeydown(event: KeyboardEvent): void {
        const count = this.places.length;
        const rtl = getComputedStyle(this).direction === "rtl";
        const next = rtl ? "ArrowLeft" : "ArrowRight";
        const previous = rtl ? "ArrowRight" : "ArrowLeft";
        const targets: Record<string, number> = {
            [next]: (this.selected + 1) % count,
            [previous]: (this.selected - 1 + count) % count,
            Home: 0,
            End: count - 1,
        };
        if (!Object.hasOwn(targets, event.key)) {
            return;
        }
        event.preventDefault();
        this.selected = targets[event.key];
        this.updateComplete.then(() => {
            this.shadowRoot
                ?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')
                ?.focus();
        });
    }

    // Rendering

    private humidityStatus(humidity: number, min: number, max: number): HumidityStatus {
        if (humidity < min) {
            return "dry";
        }
        return humidity > max ? "humid" : "in-range";
    }

    /**
     * A current value with its label. With a source it is a button that opens
     * Home Assistant's detail dialog for that sensor (or weather entity).
     */
    private renderReading(
        source: string | undefined,
        label: string,
        value: TemplateResult,
    ): TemplateResult {
        const content = html`<span class="label">${label}</span>${value}`;
        if (!source) {
            return html`<div class="reading">${content}</div>`;
        }
        return html`<button
            class="reading"
            title=${t(this.hass, "actions.show_details")}
            @click=${() => openMoreInfo(this, source)}
        >
            ${content}
        </button>`;
    }

    private format(value: number | undefined | null, digits: number): string {
        return value === undefined || value === null
            ? "–"
            : formatNumber(this.hass, value, {
                  minimumFractionDigits: digits,
                  maximumFractionDigits: digits,
              });
    }

    private renderChart(
        name: string,
        history: PlaceHistory,
        range: [number, number] | undefined,
        fahrenheit: boolean,
    ) {
        const end = Date.now();
        const start = end - historyWindow;
        const humidity = sampleSeries(history.humidity, start, end, chartSteps);
        const temperature = sampleSeries(history.temperature, start, end, chartSteps);

        const scale = fahrenheit ? fahrenheitFactor : 1;
        const values = temperature.filter((value): value is number => value !== null);
        let low = Math.floor(Math.min(...values) - temperaturePadding * scale);
        let high = Math.ceil(Math.max(...values) + temperaturePadding * scale);
        if (values.length === 0) {
            low = fahrenheit ? 60 : 15;
            high = fahrenheit ? 80 : 25;
        }
        if (high - low < temperatureMinSpan * scale) {
            high = low + Math.ceil(temperatureMinSpan * scale);
        }
        const yHumidity = (value: number) => chartHeight - value;
        const yTemperature = (value: number) =>
            chartHeight - ((value - low) / (high - low)) * chartHeight;

        const humidityRuns = runs(humidity, yHumidity);
        const temperatureRuns = runs(temperature, yTemperature);
        const area = (points: string) => {
            const first = points.split(" ")[0].split(",")[0];
            const last = points.split(" ").at(-1)!.split(",")[0];
            return `${first},${chartHeight} ${points} ${last},${chartHeight}`;
        };

        // Hour labels at multiples of six hours, plus "now" at the right edge
        const ticks: { position: number; label: string }[] = [];
        const first = new Date(start);
        first.setMinutes(0, 0, 0);
        first.setHours(Math.ceil(first.getHours() / tickHours) * tickHours);
        for (let time = first.getTime(); time < end;) {
            if (time > start) {
                ticks.push({
                    position: (time - start) / historyWindow,
                    label: formatTime(this.hass, new Date(time)),
                });
            }
            const next = new Date(time);
            next.setHours(next.getHours() + tickHours);
            time = next.getTime();
        }

        // Positions move slowly with the time; a new key triggers a crowding check
        this.ticksKey = ticks
            .map((tick) => `${tick.label}@${tick.position.toFixed(2)}`)
            .concat(t(this.hass, "climate_card.now"))
            .join("|");

        const label = range
            ? t(this.hass, "climate_card.chart_label", {
                  place: name,
                  min: range[0],
                  max: range[1],
              })
            : t(this.hass, "climate_card.chart_label_no_target", { place: name });
        return html`<div class="chart">
            <div class="axis temperature-axis" aria-hidden="true">
                <span>${formatNumber(this.hass, high)}°</span>
                <span>${formatNumber(this.hass, low)}°</span>
            </div>
            <svg
                viewBox="0 0 ${chartWidth} ${chartHeight}"
                preserveAspectRatio="none"
                role="img"
                aria-label=${label}
            >
                ${range ? this.renderBand(range) : nothing}
                ${humidityRuns.map(
                    (points) => svg`
                        <polygon class="humidity-area" points=${area(points)} />
                        <polyline class="humidity-line" points=${points} />
                    `,
                )}
                ${temperatureRuns.map(
                    (points) => svg`<polyline class="temperature-line" points=${points} />`,
                )}
            </svg>
            <div class="axis humidity-axis" aria-hidden="true">
                <span>${formatPercent(this.hass, 100)}</span>
                <span>${formatNumber(this.hass, 50)}</span>
                <span>${formatNumber(this.hass, 0)}</span>
            </div>
            <div class="ticks" aria-hidden="true">
                ${ticks.map(
                    (tick) =>
                        html`<span class="tick" style="inset-inline-start: ${tick.position * 100}%"
                            >${tick.label}</span
                        >`,
                )}
                <span class="now">${t(this.hass, "climate_card.now")}</span>
            </div>
        </div>`;
    }

    private renderBand([min, max]: [number, number]) {
        const top = chartHeight - max;
        const bottom = chartHeight - min;
        return svg`
            <rect class="band" x="0" y=${top} width=${chartWidth} height=${bottom - top} />
            <line class="band-edge" x1="0" x2=${chartWidth} y1=${top} y2=${top} />
            <line class="band-edge" x1="0" x2=${chartWidth} y1=${bottom} y2=${bottom} />
        `;
    }

    /** Short visible label; screen readers get the full one, e.g. "Humidity min–max". */
    private statLabel(
        key:
            | "climate_card.time_in_range"
            | "climate_card.humidity_range"
            | "climate_card.temperature_range",
    ) {
        return html`<span aria-hidden="true">${t(this.hass, key)}</span
            ><span class="visually-hidden">${t(this.hass, `${key}_full`)}</span>`;
    }

    private renderStats(history: PlaceHistory, range: [number, number] | undefined, unit: string) {
        const end = Date.now();
        const start = end - historyWindow;
        const humidity = seriesStats(history.humidity, start, end, range);
        const temperature = seriesStats(history.temperature, start, end);
        const share =
            humidity.inRange === undefined ? "–" : formatPercent(this.hass, humidity.inRange * 100);
        const span = (low: string, high: string, suffix: string) =>
            low === "–" ? "–" : `${low}–${high}${suffix}`;
        return html`<dl class="stats">
            ${
                range
                    ? html`<div>
                          <dt>${this.statLabel("climate_card.time_in_range")}</dt>
                          <dd>${share}</dd>
                      </div>`
                    : nothing
            }
            <div>
                <dt>${this.statLabel("climate_card.humidity_range")}</dt>
                <dd>
                    ${span(this.format(humidity.min, 0), this.format(humidity.max, 0), percentSuffix(this.hass))}
                </dd>
            </div>
            <div>
                <dt>${this.statLabel("climate_card.temperature_range")}</dt>
                <dd>
                    ${span(this.format(temperature.min, 1), this.format(temperature.max, 1), unit)}
                </dd>
            </div>
        </dl>`;
    }

    protected override render() {
        const { config, hass } = this;
        if (!config || !hass) {
            return nothing;
        }
        const places = this.places;
        const title = config.title ?? t(hass, "climate_card.title");
        if (places.length === 0) {
            return html`<ha-card>
                ${title ? html`<h2 class="section-title">${title}</h2>` : nothing}
                <p class="hint">${t(hass, "climate_card.no_places")}</p>
            </ha-card>`;
        }
        const place = this.place ?? places[0];
        const name = placeName(hass, place, this.selected);
        // Swapped if entered the wrong way round
        const limits = [
            place.humidity_min ?? defaultHumidityMin,
            place.humidity_max ?? defaultHumidityMax,
        ].sort((a, b) => a - b);
        const range: [number, number] | undefined =
            place.target === false ? undefined : [limits[0], limits[1]];
        const sources = this.sources(place);
        const humidity = sources.humidity ? currentValue(hass, sources.humidity) : undefined;
        const temperature = sources.temperature
            ? currentValue(hass, sources.temperature)
            : undefined;
        const unit = (sources.temperature && sourceUnit(hass, sources.temperature)) ?? "°C";
        const status =
            humidity === undefined || humidity === null || !range
                ? undefined
                : this.humidityStatus(humidity, range[0], range[1]);
        const history = this.history;

        return html`<ha-card>
            ${title ? html`<h2 class="section-title">${title}</h2>` : nothing}
            ${
                places.length > 1
                    ? html`<div
                          class="tabs"
                          role="tablist"
                          aria-label=${t(hass, "climate_card.places")}
                          @keydown=${this.handleTabKeydown}
                      >
                          ${places.map(
                              (entry, index) =>
                                  html`<button
                                      role="tab"
                                      id="tab-${index}"
                                      aria-selected=${String(index === this.selected)}
                                      aria-controls="panel"
                                      tabindex=${index === this.selected ? 0 : -1}
                                      @click=${() => this.selectPlace(index)}
                                  >
                                      ${placeName(hass, entry, index)}
                                  </button>`,
                          )}
                      </div>`
                    : nothing
            }
            <div
                id="panel"
                class="panel"
                role=${places.length > 1 ? "tabpanel" : nothing}
                aria-labelledby=${places.length > 1 ? `tab-${this.selected}` : nothing}
            >
                <div class="current">
                    ${this.renderReading(
                        sources.humidity?.entityId,
                        t(hass, "climate_card.humidity"),
                        html`<span class="value humidity"
                            >${this.format(humidity, 0)}<span class="unit"
                                >${percentSuffix(hass)}</span
                            ></span
                        >`,
                    )}
                    ${this.renderReading(
                        sources.temperature?.entityId,
                        t(hass, "climate_card.temperature"),
                        html`<span class="value temperature"
                            >${this.format(temperature, 1)}<span class="unit"
                                >&nbsp;<bdi dir="ltr">${unit}</bdi></span
                            ></span
                        >`,
                    )}
                    ${
                        status
                            ? html`<p class="status ${status}">${t(hass, statusKeys[status])}</p>`
                            : nothing
                    }
                </div>
                ${
                    history
                        ? html`
                              ${this.renderChart(name, history, range, unit === "°F")}
                              ${this.renderStats(history, range, unit === "°F" ? "°F" : "°")}
                          `
                        : html`<p class="hint chart-placeholder">
                              ${t(
                                  hass,
                                  this.loadFailed
                                      ? "climate_card.history_failed"
                                      : "climate_card.loading",
                              )}
                          </p>`
                }
                <ul class="legend">
                    <li>
                        <span class="key humidity-key"></span>${t(hass, "climate_card.humidity")}
                    </li>
                    <li>
                        <span class="key temperature-key"></span
                        >${t(hass, "climate_card.temperature")}
                    </li>
                    ${
                        range
                            ? html`<li>
                                  <span class="key band-key"></span>${t(
                                      hass,
                                      "climate_card.target_range",
                                      { min: range[0], max: range[1] },
                                  )}
                              </li>`
                            : nothing
                    }
                </ul>
            </div>
        </ha-card>`;
    }

    static override styles = [
        tokens,
        cardBase,
        css`
            ha-card {
                display: flex;
                flex-direction: column;
                gap: 18px;
            }
            p,
            dl,
            dd,
            ul {
                margin: 0;
            }
            .hint {
                color: var(--hd-muted);
                font-size: 14px;
            }
            button {
                font: inherit;
                cursor: pointer;
            }

            /* Place tabs; they wrap instead of scrolling */
            .tabs {
                display: flex;
                flex-wrap: wrap;
                gap: 6px;
            }
            [role="tab"] {
                flex: none;
                min-height: 44px;
                padding: 0 16px;
                border-radius: 999px;
                border: 1px solid var(--hd-border);
                background: transparent;
                color: var(--hd-text);
                font-size: 14px;
            }
            [role="tab"][aria-selected="true"] {
                border-color: var(--hd-text);
                background: var(--hd-text);
                color: var(--hd-card);
                font-weight: 600;
            }

            .panel {
                display: flex;
                flex-direction: column;
                gap: 18px;
            }

            /* Current values */
            .current {
                display: flex;
                flex-wrap: wrap;
                align-items: flex-end;
                gap: 12px 28px;
            }
            /* As a button it opens the detail dialog; it looks like plain text,
               the hover and press overlays reach a little past the text */
            .reading {
                margin: -6px -8px;
                padding: 6px 8px;
                border: 0;
                border-radius: var(--hd-radius-xs);
                background: transparent;
                color: inherit;
                font: inherit;
                text-align: start;
            }
            .label {
                display: block;
                font-size: 12px;
                color: var(--hd-muted);
            }
            .value {
                display: block;
                margin-top: 4px;
                font-family: var(--hd-font-num);
                font-weight: 500;
                line-height: 1;
            }
            .humidity {
                font-size: 52px;
                color: var(--hd-humidity);
            }
            .temperature {
                font-size: 36px;
                color: var(--hd-temp-text);
            }
            .unit {
                font-size: 18px;
                color: var(--hd-muted);
            }
            .humidity .unit {
                font-size: 20px;
            }
            .status {
                margin-inline-start: auto;
                display: inline-flex;
                align-items: center;
                gap: 8px;
                padding: 8px 14px;
                border-radius: 999px;
                font-size: 13px;
                font-weight: 600;
            }
            .status::before {
                content: "";
                width: 8px;
                height: 8px;
                border-radius: 50%;
                background: currentColor;
            }
            .status.dry {
                background: var(--hd-dry-bg);
                color: var(--hd-dry-text);
            }
            .status.humid {
                background: var(--hd-humid-bg);
                color: var(--hd-humid-text);
            }
            .status.in-range {
                background: var(--hd-in-range-bg);
                color: var(--hd-in-range-text);
            }

            /* Chart: temperature axis, plot, humidity axis; hour labels below */
            .chart {
                display: grid;
                grid-template-columns: 34px minmax(0, 1fr) 40px;
                column-gap: 6px;
                row-gap: 6px;
            }
            .chart svg,
            .axis {
                /* Grows with wide cards so the chart does not become a flat strip */
                height: clamp(190px, 30cqi, 280px);
            }
            .chart svg {
                width: 100%;
                border-block: 1px solid var(--hd-border);
                overflow: visible;
            }
            .axis {
                display: flex;
                flex-direction: column;
                justify-content: space-between;
                font-size: 11px;
            }
            .temperature-axis {
                color: var(--hd-temp-text);
                text-align: end;
            }
            .humidity-axis {
                color: var(--hd-humidity);
            }
            .band {
                fill: var(--hd-target);
                fill-opacity: 0.1;
            }
            .band-edge {
                stroke: var(--hd-target);
                stroke-dasharray: 3 3;
                vector-effect: non-scaling-stroke;
            }
            .humidity-area {
                fill: var(--hd-humidity);
                fill-opacity: 0.14;
            }
            .humidity-line,
            .temperature-line {
                fill: none;
                stroke-linejoin: round;
                vector-effect: non-scaling-stroke;
            }
            .humidity-line {
                stroke: var(--hd-humidity);
                stroke-width: 2.5;
            }
            .temperature-line {
                stroke: var(--hd-temp-line);
                stroke-width: 2.5;
            }
            /* Mirror the plot in right-to-left languages: "now" is on the left there.
               HA sets --scale-direction to -1 for those; works without :dir() */
            .chart svg {
                transform: scaleX(var(--scale-direction, 1));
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
            .ticks .now {
                inset-inline-end: 0;
                transform: none;
            }
            .ticks [data-crowded] {
                visibility: hidden;
            }
            .chart-placeholder {
                /* Chart height plus the hour labels, so nothing jumps when it loads */
                height: calc(clamp(190px, 30cqi, 280px) + 20px);
                display: grid;
                place-items: center;
            }

            /* Key figures */
            .stats {
                display: grid;
                /* Two or three figures, depending on the target range */
                grid-auto-flow: column;
                grid-auto-columns: minmax(0, 1fr);
                gap: 8px;
            }
            .stats div {
                padding: 10px 12px;
                border-radius: var(--hd-radius-sm);
                background: var(--hd-surface);
            }
            .stats dt {
                font-size: 11px;
                color: var(--hd-muted);
            }
            .stats dd {
                margin-top: 3px;
                font-size: 16px;
                font-weight: 600;
            }

            /* Legend */
            .legend {
                list-style: none;
                padding: 0;
                display: flex;
                flex-wrap: wrap;
                gap: 6px 16px;
                font-size: 12px;
                color: var(--hd-muted);
            }
            .legend li {
                display: inline-flex;
                align-items: center;
                gap: 6px;
            }
            .key {
                width: 14px;
                border-radius: 2px;
            }
            .humidity-key {
                height: 3px;
                background: var(--hd-humidity);
            }
            .temperature-key {
                height: 3px;
                background: var(--hd-temp-line);
            }
            .band-key {
                height: 10px;
                box-sizing: border-box;
                border: 1px dashed var(--hd-target);
                background: color-mix(in srgb, var(--hd-target) 15%, transparent);
            }

            /* Narrow cards, e.g. on phones */
            @container (max-width: 400px) {
                .humidity {
                    font-size: 40px;
                }
                .temperature {
                    font-size: 30px;
                }
                .chart svg,
                .axis {
                    height: 150px;
                }
                .chart-placeholder {
                    height: 170px;
                }
                .status {
                    margin-inline-start: 0;
                }
                /* Three columns as on wide cards; tighter, so that "19,6–23,2°"
                   stays on one line down to a card width of about 300px */
                .stats {
                    gap: 4px;
                }
                .stats div {
                    padding: 8px 7px;
                }
                .stats dd {
                    font-size: 14px;
                }
            }

            /* Hover and pressed states for unselected tabs; the selected (filled)
               tab gets none. Hover only with a real pointer, so touch screens keep
               no stuck hover */
            @media (hover: hover) {
                [role="tab"]:not([aria-selected="true"]):hover,
                button.reading:hover {
                    background-image: linear-gradient(var(--hd-hover), var(--hd-hover));
                }
            }
            [role="tab"]:not([aria-selected="true"]):active,
            button.reading:active {
                background-image: linear-gradient(var(--hd-press), var(--hd-press));
            }
            @media (prefers-reduced-motion: no-preference) {
                [role="tab"]:not([aria-selected="true"]),
                button.reading {
                    transition: transform 80ms ease-out;
                }
                [role="tab"]:not([aria-selected="true"]):active,
                button.reading:active {
                    transform: scale(0.97);
                }
            }
        `,
    ];
}

declare global {
    interface HTMLElementTagNameMap {
        "ha-dashboard-climate-card": HaDashboardClimateCard;
    }
}
