import { LitElement, css, html, nothing, svg, type PropertyValues } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import type { HomeAssistant } from "../ha-types";
import { cardBase, tokens, applyTheme, enablePressedStates } from "../theme";
import { openMoreInfo } from "../actions";
import { timerIcon } from "../icons";
import { formatLongDate, formatTime, t } from "../localize/localize";
import { co2WarnLevel } from "../climate";
import {
    chipTypes,
    statusChips,
    statusSources,
    type ChipType,
    type StatusChip,
    type StatusOptions,
    type StatusSources,
} from "../home-status";
import {
    formatCountdown,
    nextCountdownStep,
    timerChips,
    timerWarnSeconds,
    type TimerChip,
} from "../timers";
import "./header-card-editor";

export interface HeaderCardConfig {
    type: string;
    /** Empty = the translated "Zu Hause" */
    title?: string;
    /** Default on */
    show_date?: boolean;
    /** Default on */
    show_clock?: boolean;
    /** Default all */
    chips?: ChipType[];
    /** CO₂ in ppm from which a room counts as elevated; default 900 */
    co2_threshold?: number;
    exclude_entities?: string[];
    exclude_areas?: string[];
    /**
     * timer.* entities, shown while they run or are paused, and sensors
     * with device class timestamp or duration, shown while time is left
     */
    timers?: string[];
}

const minute = 60 * 1000;

/**
 * Header for the dashboard: date and time, the title and status chips for
 * lights, heating and CO₂. Sits on the page background without a card frame.
 */
@customElement("ha-dashboard-header-card")
export class HaDashboardHeaderCard extends LitElement {
    @property({ attribute: false }) hass?: HomeAssistant;
    @state() private config?: HeaderCardConfig;
    @state() private now = new Date();
    private clockTimer?: number;
    private countdownTimer?: number;
    private timers: TimerChip[] = [];
    private chips: StatusChip[] = [];
    private chipsKey = "";
    // Area lookups scan the whole registry, so they are cached until the
    // registries or the config change
    private sourcesCache?: {
        entities: HomeAssistant["entities"];
        devices: HomeAssistant["devices"];
        areas: HomeAssistant["areas"];
        // Lights and sensors without a registry entry, or whose state arrives
        // after the registry (e.g. while HA starts), change only the states
        stateCount: number;
        config: HeaderCardConfig;
        result: StatusSources;
    };

    constructor() {
        super();
        // Bound once so the same function can be added and removed as listener
        this.handleVisibility = this.handleVisibility.bind(this);
        enablePressedStates(this);
    }

    setConfig(config: HeaderCardConfig): void {
        // Home Assistant shows its error card for a thrown error
        for (const key of ["chips", "exclude_entities", "exclude_areas", "timers"] as const) {
            if (config[key] !== undefined && !Array.isArray(config[key])) {
                throw new Error(`${key} must be a list`);
            }
        }
        this.config = config;
    }

    static getConfigElement(): HTMLElement {
        return document.createElement("ha-dashboard-header-card-editor");
    }

    static getStubConfig(): HeaderCardConfig {
        return { type: "custom:ha-dashboard-header-card" };
    }

    getCardSize(): number {
        return 1;
    }

    // Sections layout from HA 2024.11 on: as wide as the section
    getGridOptions() {
        return { columns: "full", rows: "auto" };
    }

    // Sections layout before HA 2024.11 (4 columns)
    getLayoutOptions() {
        return { grid_columns: 4, grid_rows: "auto" };
    }

    override connectedCallback(): void {
        super.connectedCallback();
        document.addEventListener("visibilitychange", this.handleVisibility);
        this.tick();
    }

    override disconnectedCallback(): void {
        super.disconnectedCallback();
        document.removeEventListener("visibilitychange", this.handleVisibility);
        window.clearTimeout(this.clockTimer);
        window.clearTimeout(this.countdownTimer);
    }

    // Clock: one update per minute, just after the minute turns. The delay is
    // worked out again each time, so it never drifts and recovers after sleep
    private tick(): void {
        window.clearTimeout(this.clockTimer);
        this.now = new Date();
        if (document.visibilityState === "hidden") {
            return;
        }
        const delay = minute - (Date.now() % minute) + 50;
        this.clockTimer = window.setTimeout(() => this.tick(), delay);
    }

    // Hidden tabs and apps throttle timers: stop, and catch up when visible again
    private handleVisibility(): void {
        if (document.visibilityState === "hidden") {
            window.clearTimeout(this.clockTimer);
            window.clearTimeout(this.countdownTimer);
        } else {
            this.tick();
            this.requestUpdate();
        }
    }

    private get options(): StatusOptions {
        const config = this.config;
        const chips = config?.chips?.filter((chip) => chipTypes.includes(chip));
        return {
            chips: chips ?? chipTypes,
            // Values below 400 ppm are typing in progress or a mistake
            co2Threshold:
                Number(config?.co2_threshold) >= 400 ? Number(config?.co2_threshold) : co2WarnLevel,
            excludeEntities: config?.exclude_entities ?? [],
            excludeAreas: config?.exclude_areas ?? [],
        };
    }

    private get sources(): StatusSources | undefined {
        const { config, hass } = this;
        if (!config || !hass) {
            return undefined;
        }
        const cache = this.sourcesCache;
        const stateCount = Object.keys(hass.states).length;
        if (
            cache &&
            cache.stateCount === stateCount &&
            cache.entities === hass.entities &&
            cache.devices === hass.devices &&
            cache.areas === hass.areas &&
            cache.config === config
        ) {
            return cache.result;
        }
        const result = statusSources(hass, this.options);
        this.sourcesCache = {
            entities: hass.entities,
            devices: hass.devices,
            areas: hass.areas,
            stateCount,
            config,
            result,
        };
        return result;
    }

    /** Works out the chips; true if their text changed. */
    private updateChips(): boolean {
        const { hass } = this;
        const sources = this.sources;
        this.chips = hass && sources ? statusChips(hass, sources, this.options) : [];
        const key = this.chips.map((chip) => `${chip.kind}:${chip.label}`).join("|");
        const changed = key !== this.chipsKey;
        this.chipsKey = key;
        return changed;
    }

    /**
     * Skips re-rendering unless a watched entity changed in a way that
     * changes a chip; brightness or colour changes of lights never do.
     */
    protected override shouldUpdate(changed: PropertyValues): boolean {
        applyTheme(this, this.hass);
        // The next second of the countdowns: requestUpdate() without a property
        if (changed.size === 0) {
            return true;
        }
        if (changed.size !== 1 || !changed.has("hass")) {
            this.updateChips();
            return true;
        }
        const previous = changed.get("hass") as HomeAssistant | undefined;
        const hass = this.hass;
        if (
            !previous ||
            !hass ||
            previous.entities !== hass.entities ||
            previous.devices !== hass.devices ||
            previous.areas !== hass.areas ||
            previous.locale !== hass.locale ||
            previous.language !== hass.language
        ) {
            this.updateChips();
            return true;
        }
        const timers = this.config?.timers ?? [];
        if (timers.some((entityId) => previous.states[entityId] !== hass.states[entityId])) {
            this.updateChips();
            return true;
        }
        const watched = this.sources?.watched ?? [];
        if (watched.every((entityId) => previous.states[entityId] === hass.states[entityId])) {
            return false;
        }
        return this.updateChips();
    }

    private renderDate() {
        const { config, hass, now } = this;
        const showDate = config?.show_date !== false;
        const showClock = config?.show_clock !== false;
        if (!showDate && !showClock) {
            return nothing;
        }
        const time = showClock ? formatTime(hass, now) : "";
        const text = (style: "long" | "short") =>
            [showDate ? formatLongDate(hass, now, style) : "", time].filter(Boolean).join(" · ");
        // Long on wide cards, short on narrow ones; switched in CSS, so only
        // one of them is visible to screen readers too
        return html`<p class="date">
            <time datetime=${now.toISOString()}>
                <span class="long">${text("long")}</span>
                <span class="short">${text("short")}</span>
            </time>
        </p>`;
    }

    // The next countdown step is planned after each render, from what it showed
    protected override updated(): void {
        window.clearTimeout(this.countdownTimer);
        const step = nextCountdownStep(this.timers);
        if (step !== undefined && document.visibilityState !== "hidden") {
            // A little late rather than early, so the second has surely turned
            this.countdownTimer = window.setTimeout(() => this.requestUpdate(), step + 20);
        }
    }

    private renderRing(timer: TimerChip, duration: number) {
        const left = duration > 0 ? Math.min(1, timer.remaining / duration) : 0;
        return html`<svg class="ring" viewBox="0 0 22 22" aria-hidden="true">
            <circle class="track" cx="11" cy="11" r="9"></circle>
            <circle
                class="left"
                cx="11"
                cy="11"
                r="9"
                pathLength="100"
                stroke-dasharray="${(left * 100).toFixed(1)} 100"
            ></circle>
            ${timer.paused ? svg`<path class="pause" d="M9 8v6M13 8v6"></path>` : nothing}
        </svg>`;
    }

    private renderTimers() {
        const { hass, timers } = this;
        if (!hass || timers.length === 0) {
            return nothing;
        }
        return html`<ul class="timers" role="list" aria-label=${t(hass, "header_card.timers")}>
            ${timers.map((timer) => {
                const time = formatCountdown(timer.remaining);
                const warn = !timer.paused && timer.remaining <= timerWarnSeconds * 1000;
                const { duration } = timer;
                const label = t(
                    hass,
                    timer.paused ? "header_card.timer_paused_label" : "header_card.timer_label",
                    { name: timer.name, time },
                );
                return html`<li>
                    <button
                        type="button"
                        class="timer ${timer.paused ? "paused" : ""} ${warn ? "warn" : ""}"
                        aria-label=${label}
                        @click=${() => openMoreInfo(this, timer.entityId)}
                    >
                        ${
                            duration === undefined
                                ? // A device sensor knows its end but not its start: a stopwatch, no ring
                                  html`<svg class="ring" viewBox="0 0 24 24" aria-hidden="true">
                                      <path class="watch" d=${timerIcon}></path>
                                  </svg>`
                                : this.renderRing(timer, duration)
                        }
                        <span class="timer-name">${timer.name}</span>
                        <span class="countdown">${time}</span>
                        ${
                            timer.paused
                                ? html`<span class="timer-state"
                                      >${t(hass, "header_card.timer_paused")}</span
                                  >`
                                : nothing
                        }
                    </button>
                </li>`;
            })}
        </ul>`;
    }

    protected override render() {
        const { config, hass } = this;
        if (!config || !hass) {
            return nothing;
        }
        this.timers = timerChips(hass, config.timers ?? [], Date.now());
        const title = config.title || t(hass, "header_card.title");
        return html`<header>
                <div class="heading">
                    ${this.renderDate()}
                    <h2 class="title">${title}</h2>
                </div>
                ${
                    this.chips.length > 0
                        ? html`<ul
                              class="chips"
                              role="list"
                              aria-label=${t(hass, "header_card.status")}
                          >
                              ${this.chips.map(
                                  (chip) =>
                                      html`<li class="chip ${chip.kind}" title=${chip.label}>
                                          <span class="dot" aria-hidden="true"></span
                                          ><span class="label">${chip.label}</span>
                                      </li>`,
                              )}
                          </ul>`
                        : nothing
                }
            </header>
            ${this.renderTimers()}`;
    }

    static override styles = [
        tokens,
        cardBase,
        css`
            header {
                display: flex;
                flex-wrap: wrap;
                align-items: flex-end;
                justify-content: space-between;
                gap: 16px;
                color: var(--hd-text);
                font-family: var(--hd-font);
            }
            .heading {
                min-width: 0;
            }
            .date {
                margin: 0 0 4px;
                font-size: 14px;
                color: var(--hd-muted);
            }
            .short {
                display: none;
            }
            .title {
                margin: 0;
                font-family: var(--hd-font-num);
                font-size: 40px;
                font-weight: 600;
                letter-spacing: -0.5px;
                line-height: 1.15;
                overflow-wrap: break-word;
            }
            .chips {
                display: flex;
                flex-wrap: wrap;
                gap: 10px;
                margin: 0;
                padding: 0;
                list-style: none;
                min-width: 0;
            }
            .chip {
                display: inline-flex;
                align-items: center;
                gap: 8px;
                min-width: 0;
                padding: 10px 16px;
                border-radius: 999px;
                background: var(--hd-card);
                border: 1px solid var(--hd-border);
                font-size: 14px;
            }
            .label {
                min-width: 0;
                overflow: hidden;
                text-overflow: ellipsis;
                white-space: nowrap;
            }
            .dot {
                flex: none;
                width: 8px;
                height: 8px;
                border-radius: 50%;
            }
            .co2 .dot {
                background: var(--hd-warn);
            }
            .heating .dot {
                background: var(--hd-heating);
            }
            .heating-idle .dot {
                background: var(--hd-heating-idle);
            }
            .heating-off .dot {
                background: var(--hd-muted);
            }
            .lights .dot {
                background: var(--hd-light-on);
            }

            /* Timers: chips like the status chips, below the header */
            .timers {
                display: flex;
                flex-wrap: wrap;
                gap: 10px;
                margin: 16px 0 0;
                padding: 0;
                list-style: none;
            }
            .timers li {
                display: flex;
                min-width: 0;
            }
            .timer {
                display: inline-flex;
                align-items: center;
                gap: 10px;
                min-width: 0;
                min-height: 44px;
                box-sizing: border-box;
                padding: 8px 16px 8px 10px;
                border-radius: 999px;
                background: var(--hd-card);
                border: 1px solid var(--hd-border);
                color: var(--hd-text);
                font: inherit;
                font-size: 14px;
                cursor: pointer;
            }
            .ring {
                flex: none;
                width: 22px;
                height: 22px;
                fill: none;
                stroke-width: 3;
            }
            .track {
                stroke: var(--hd-timer-track);
            }
            /* The time left, from twelve o'clock clockwise */
            .left {
                stroke: var(--hd-timer);
                stroke-linecap: round;
                transform: rotate(-90deg);
                transform-origin: center;
                transform-box: fill-box;
            }
            .watch {
                stroke: var(--hd-timer);
                stroke-width: 2;
                stroke-linecap: round;
                stroke-linejoin: round;
            }
            .warn .watch {
                stroke: var(--hd-warn);
            }
            .pause {
                stroke: var(--hd-muted);
                stroke-width: 2;
                stroke-linecap: round;
            }
            .timer-name {
                min-width: 0;
                max-width: 16em;
                overflow: hidden;
                text-overflow: ellipsis;
                white-space: nowrap;
            }
            .countdown {
                font-family: var(--hd-font-num);
                font-weight: 600;
                font-variant-numeric: tabular-nums;
            }
            .timer-state {
                color: var(--hd-muted);
            }
            /* The last minute */
            .timer.warn {
                border-color: var(--hd-warn);
            }
            .warn .left {
                stroke: var(--hd-warn);
            }
            .warn .countdown {
                color: var(--hd-warn-text);
            }
            /* Paused: grey, dashed and with a pause sign, not by colour alone */
            .timer.paused {
                border: 1px dashed var(--hd-border-strong);
            }
            .paused .left {
                stroke: var(--hd-timer-paused);
            }
            .paused .countdown {
                color: var(--hd-muted);
            }
            @media (hover: hover) {
                .timer:hover {
                    background-image: linear-gradient(var(--hd-hover), var(--hd-hover));
                }
            }
            .timer:active {
                background-image: linear-gradient(var(--hd-press), var(--hd-press));
            }

            /* Narrow cards, e.g. on phones: short date, smaller title, one chip */
            @container (max-width: 400px) {
                header {
                    flex-wrap: nowrap;
                    align-items: center;
                    gap: 12px;
                }
                .heading {
                    flex: 0 1 auto;
                    max-width: 60%;
                }
                .date {
                    margin: 0;
                    font-size: 13px;
                    white-space: nowrap;
                    overflow: hidden;
                    text-overflow: ellipsis;
                }
                .long {
                    display: none;
                }
                .short {
                    display: inline;
                }
                .title {
                    margin-top: 2px;
                    font-size: 28px;
                    letter-spacing: 0;
                }
                .chips {
                    flex: 1 1 0;
                    flex-wrap: nowrap;
                    justify-content: flex-end;
                    gap: 6px;
                }
                /* One row to swipe through; the padding keeps the focus ring visible */
                .timers {
                    flex-wrap: nowrap;
                    gap: 6px;
                    margin: 10px -2px 0;
                    padding: 2px;
                    overflow-x: auto;
                    scrollbar-width: none;
                }
                .timers::-webkit-scrollbar {
                    display: none;
                }
                .timers li {
                    flex: none;
                }
                .timer {
                    gap: 8px;
                    padding: 6px 12px 6px 8px;
                    border-radius: var(--hd-radius-md);
                    font-size: 13px;
                }
                .chip {
                    padding: 8px 12px;
                    border-radius: var(--hd-radius-md);
                    font-size: 13px;
                }
                /* Long labels such as "CO₂ elevated · Living room" get two lines */
                .label {
                    display: -webkit-box;
                    -webkit-box-orient: vertical;
                    -webkit-line-clamp: 2;
                    white-space: normal;
                    overflow-wrap: anywhere;
                }
                /* Only the first chip is shown; the others stay readable for screen readers */
                .chip:not(:first-child) {
                    position: absolute;
                    width: 1px;
                    height: 1px;
                    padding: 0;
                    border: 0;
                    overflow: hidden;
                    clip-path: inset(50%);
                    white-space: nowrap;
                }
            }
        `,
    ];
}

declare global {
    interface HTMLElementTagNameMap {
        "ha-dashboard-header-card": HaDashboardHeaderCard;
    }
}
