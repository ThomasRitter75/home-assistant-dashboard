import { LitElement, css, html, nothing, type PropertyValues } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import type { HassEntityState, HomeAssistant } from "../ha-types";
import { formatPercent, t, type TranslationKey } from "../localize/localize";
import { bulbIcon, fanFilledIcon, plugIcon, toggleIcon } from "../icons";
import type { Columns } from "../editor-helpers";

interface Swatch {
    id: string;
    label: TranslationKey;
    color: string;
    kelvin?: number;
    rgb?: [number, number, number];
}

// Colour choices from the design: four whites, then colours for RGB lights
const whiteSwatches: Swatch[] = [
    { id: "k2200", label: "device_list.warm_white", color: "#ffb05a", kelvin: 2200 },
    { id: "k2700", label: "device_list.warm_white", color: "#ffc98a", kelvin: 2700 },
    { id: "k4000", label: "device_list.neutral_white", color: "#fff0d6", kelvin: 4000 },
    { id: "k6500", label: "device_list.cool_white", color: "#e6eeff", kelvin: 6500 },
];
const colorSwatches: Swatch[] = [
    { id: "red", label: "device_list.red", color: "#e5605a", rgb: [229, 96, 90] },
    { id: "green", label: "device_list.green", color: "#3fb37f", rgb: [63, 179, 127] },
    { id: "blue", label: "device_list.blue", color: "#4f7fe0", rgb: [79, 127, 224] },
    { id: "violet", label: "device_list.violet", color: "#9a6ad6", rgb: [154, 106, 214] },
];

const colorModes = ["hs", "rgb", "rgbw", "rgbww", "xy"];
// Only "unavailable" blocks a device. "unknown" stays switchable and reads as
// off, as in Home Assistant's own toggles and on the room card's buttons,
// since devices without state feedback report it
const unavailableStates = ["unavailable"];
// FanEntityFeature.SET_SPEED: the fan has a percentage
const fanSetSpeed = 1;
const gridGap = 10;
const autoTileWidth = 260;
const minTileWidth = 240;

type DeviceKind = "light" | "fan" | "plug" | "toggle";

/**
 * Lights and fans get their own controls. Everything else is plain on/off:
 * a plug for outlet switches, a toggle for other switches and helpers.
 */
function deviceKind(device: HassEntityState): DeviceKind {
    const entityId = device.entity_id;
    if (entityId.startsWith("light.")) {
        return "light";
    }
    if (entityId.startsWith("fan.")) {
        return "fan";
    }
    return device.attributes.device_class === "outlet" ? "plug" : "toggle";
}

/** Lights and fans; the summary and "All off" cover only these. */
function isSwitchable(device: HassEntityState): boolean {
    const kind = deviceKind(device);
    return kind === "light" || kind === "fan";
}

const deviceIcons: Record<DeviceKind, string> = {
    light: bulbIcon,
    fan: fanFilledIcon,
    plug: plugIcon,
    toggle: toggleIcon,
};

function fanHasSpeed(fan: HassEntityState): boolean {
    return ((fan.attributes.supported_features ?? 0) & fanSetSpeed) !== 0;
}

/** Grid columns: "auto" fits as many as possible, a number is the maximum. */
function gridColumns(columns: Columns): string {
    if (columns === "auto") {
        return `repeat(auto-fill, minmax(min(${autoTileWidth}px, 100%), 1fr))`;
    }
    // Columns narrower than minTileWidth wrap, so phones get one column
    const share = `calc((100% - ${(columns - 1) * gridGap}px) / ${columns})`;
    return `repeat(auto-fill, minmax(min(100%, max(${minTileWidth}px, ${share})), 1fr))`;
}
const kelvinTolerance = 150;
const rgbTolerance = 40;

export interface LightCapabilities {
    brightness: boolean;
    colorTemp: boolean;
    color: boolean;
}

/** What a light can do, derived from `supported_color_modes`. */
export function lightCapabilities(light: HassEntityState): LightCapabilities {
    const modes: string[] = light.attributes.supported_color_modes ?? [];
    const color = modes.some((mode) => colorModes.includes(mode));
    const colorTemp = modes.includes("color_temp");
    const brightness =
        color || colorTemp || modes.some((mode) => mode !== "onoff" && mode !== "unknown");
    return { brightness, colorTemp, color };
}

function brightnessPercent(light: HassEntityState): number | undefined {
    const brightness = light.attributes.brightness;
    return typeof brightness === "number"
        ? Math.max(1, Math.round((brightness / 255) * 100))
        : undefined;
}

/** Translated swatch name, with the colour temperature for whites. */
function swatchLabel(hass: HomeAssistant | undefined, swatch: Swatch): string {
    const name = t(hass, swatch.label);
    return swatch.kelvin ? `${name} ${swatch.kelvin} K` : name;
}

/** The swatch that matches the light's current colour, if any. */
function activeSwatch(light: HassEntityState): Swatch | undefined {
    const attributes = light.attributes;
    if (
        attributes.color_mode === "color_temp" &&
        typeof attributes.color_temp_kelvin === "number"
    ) {
        return whiteSwatches.find(
            (swatch) =>
                Math.abs((swatch.kelvin ?? 0) - attributes.color_temp_kelvin) <= kelvinTolerance,
        );
    }
    const rgb: number[] | undefined = attributes.rgb_color;
    if (!rgb) {
        return undefined;
    }
    return colorSwatches.find((swatch) =>
        swatch.rgb?.every((value, index) => Math.abs(value - rgb[index]) <= rgbTolerance),
    );
}

/**
 * List of lights and fans with on/off switches, plus plain switches and
 * toggles if the room card adds them. Controls appear only for
 * devices that are on, and only those the device supports. Used inside the
 * room card's popup and in the device list card.
 */
@customElement("ha-dashboard-device-list")
export class HaDashboardDeviceList extends LitElement {
    @property({ attribute: false }) hass?: HomeAssistant;
    @property({ attribute: false }) entities: string[] = [];
    /** Number of columns, or "auto" for as many as fit */
    @property({ attribute: false }) columns: Columns = "auto";
    // Slider values while dragging, kept until Home Assistant reports a new
    // state for the entity, so the thumb does not jump back in between
    @state() private pending: Record<string, { value: number; base: HassEntityState }> = {};

    private get devices(): HassEntityState[] {
        return this.entities
            .map((entityId) => this.hass?.states[entityId])
            .filter((entity): entity is HassEntityState => entity !== undefined);
    }

    /** Calls a service. Home Assistant shows its own error message on failure. */
    private async callService(
        domain: string,
        service: string,
        data: Record<string, unknown>,
    ): Promise<void> {
        try {
            await this.hass?.callService(domain, service, data);
        } catch (error) {
            console.error(error);
        }
    }

    private async toggle(device: HassEntityState): Promise<void> {
        const domain = device.entity_id.split(".")[0];
        const service = device.state === "on" ? "turn_off" : "turn_on";
        await this.callService(domain, service, { entity_id: device.entity_id });
    }

    private async allOff(): Promise<void> {
        const devices = this.devices.filter((device) => device.state === "on");
        // Never switches: see the summary in render()
        for (const domain of ["light", "fan"]) {
            const entityIds = devices
                .map((device) => device.entity_id)
                .filter((entityId) => entityId.startsWith(`${domain}.`));
            if (entityIds.length > 0) {
                await this.callService(domain, "turn_off", { entity_id: entityIds });
            }
        }
    }

    protected override willUpdate(changed: PropertyValues): void {
        if (!changed.has("hass")) {
            return;
        }
        const entries = Object.entries(this.pending);
        const current = entries.filter(
            ([entityId, { base }]) => this.hass?.states[entityId] === base,
        );
        if (current.length !== entries.length) {
            this.pending = Object.fromEntries(current);
        }
    }

    private showPending(device: HassEntityState, event: Event): void {
        const value = Number((event.target as HTMLInputElement).value);
        this.pending = { ...this.pending, [device.entity_id]: { value, base: device } };
    }

    private async commitSlider(device: HassEntityState, event: Event): Promise<void> {
        const value = Number((event.target as HTMLInputElement).value);
        if (device.entity_id.startsWith("fan.")) {
            await this.callService("fan", "set_percentage", {
                entity_id: device.entity_id,
                percentage: value,
            });
        } else {
            await this.callService("light", "turn_on", {
                entity_id: device.entity_id,
                brightness_pct: value,
            });
        }
    }

    private async pickSwatch(device: HassEntityState, swatch: Swatch): Promise<void> {
        const data: Record<string, unknown> = { entity_id: device.entity_id };
        if (swatch.kelvin) {
            const min = device.attributes.min_color_temp_kelvin ?? swatch.kelvin;
            const max = device.attributes.max_color_temp_kelvin ?? swatch.kelvin;
            data.color_temp_kelvin = Math.min(max, Math.max(min, swatch.kelvin));
        } else {
            data.rgb_color = swatch.rgb;
        }
        await this.callService("light", "turn_on", data);
    }

    private stateText(device: HassEntityState): string {
        if (unavailableStates.includes(device.state)) {
            return t(this.hass, "device_list.unavailable");
        }
        if (device.state !== "on") {
            return t(this.hass, "device_list.off");
        }
        if (!isSwitchable(device)) {
            return t(this.hass, "device_list.on");
        }
        if (device.entity_id.startsWith("fan.")) {
            const percentage = fanHasSpeed(device) ? device.attributes.percentage : undefined;
            return typeof percentage === "number"
                ? t(this.hass, "device_list.fan_state", {
                      percentage: formatPercent(this.hass, percentage),
                  })
                : t(this.hass, "device_list.on");
        }
        const brightness = brightnessPercent(device);
        if (brightness === undefined) {
            return t(this.hass, "device_list.on");
        }
        const swatch = activeSwatch(device);
        const text = t(this.hass, "device_list.light_state", {
            brightness: formatPercent(this.hass, brightness),
        });
        return swatch ? `${text} · ${swatchLabel(this.hass, swatch)}` : text;
    }

    private renderSlider(device: HassEntityState, label: string, value: number, step: number) {
        const id = `slider-${device.entity_id}`;
        const pending = this.pending[device.entity_id];
        const shown = pending?.base === device ? pending.value : value;
        const name = device.attributes.friendly_name ?? device.entity_id;
        return html`<div class="control">
            <label for=${id}>${label}</label>
            <input
                id=${id}
                type="range"
                aria-label=${`${label} ${name}`}
                aria-valuetext=${formatPercent(this.hass, shown)}
                min=${step > 1 ? step : 1}
                max="100"
                step=${step}
                .value=${String(value)}
                @input=${(event: Event) => this.showPending(device, event)}
                @change=${(event: Event) => this.commitSlider(device, event)}
            />
            <span class="control-value" aria-hidden="true">${formatPercent(this.hass, shown)}</span>
        </div>`;
    }

    private renderSwatches(device: HassEntityState, capabilities: LightCapabilities) {
        const swatches = capabilities.color ? [...whiteSwatches, ...colorSwatches] : whiteSwatches;
        const label = t(
            this.hass,
            capabilities.color ? "device_list.color" : "device_list.color_temp",
        );
        const name = device.attributes.friendly_name ?? device.entity_id;
        const active = activeSwatch(device);
        // Radio group pattern: one tab stop, arrow keys move between swatches
        const tabStop = active ? swatches.indexOf(active) : 0;
        return html`<div
            class="control"
            role="radiogroup"
            aria-label=${`${label} ${name}`}
            @keydown=${this.handleSwatchKeydown}
        >
            <span class="control-label">${label}</span>
            <div class="swatches">
                ${swatches.map(
                    (swatch, index) =>
                        html`<button
                            class="swatch"
                            role="radio"
                            aria-checked=${String(swatch.id === active?.id)}
                            tabindex=${index === tabStop ? 0 : -1}
                            aria-label=${swatchLabel(this.hass, swatch)}
                            title=${swatchLabel(this.hass, swatch)}
                            @click=${() => this.pickSwatch(device, swatch)}
                        >
                            <span class="dot" style="background: ${swatch.color}"></span>
                        </button>`,
                )}
            </div>
        </div>`;
    }

    /** Arrow keys, Home and End move focus within a swatch group. */
    private handleSwatchKeydown(event: KeyboardEvent): void {
        const group = event.currentTarget as HTMLElement;
        const swatches = [...group.querySelectorAll<HTMLElement>('[role="radio"]')];
        const current = swatches.indexOf(event.target as HTMLElement);
        if (current < 0) {
            return;
        }
        // In right-to-left layouts the visual order of left and right flips
        const forward = getComputedStyle(this).direction === "rtl" ? "ArrowLeft" : "ArrowRight";
        const backward = forward === "ArrowRight" ? "ArrowLeft" : "ArrowRight";
        const last = swatches.length - 1;
        const targets: Record<string, number> = {
            [forward]: current === last ? 0 : current + 1,
            ArrowDown: current === last ? 0 : current + 1,
            [backward]: current === 0 ? last : current - 1,
            ArrowUp: current === 0 ? last : current - 1,
            Home: 0,
            End: last,
        };
        if (!Object.hasOwn(targets, event.key)) {
            return;
        }
        event.preventDefault();
        for (const [index, swatch] of swatches.entries()) {
            swatch.tabIndex = index === targets[event.key] ? 0 : -1;
        }
        swatches[targets[event.key]].focus();
    }

    private renderDevice(device: HassEntityState) {
        const kind = deviceKind(device);
        const isFan = kind === "fan";
        const on = device.state === "on";
        const available = !unavailableStates.includes(device.state);
        const name = device.attributes.friendly_name ?? device.entity_id;
        const capabilities = kind === "light" ? lightCapabilities(device) : undefined;
        const rgb: number[] | undefined = device.attributes.rgb_color;
        const tint = rgb ? `rgb(${rgb.join(", ")})` : "var(--hd-light-on)";
        const iconStyle = on && kind === "light" ? `background: ${tint}` : "";

        return html`<article class="device ${on ? "on" : ""} ${kind}">
            <div class="device-head">
                <span class="device-icon" style=${iconStyle}>
                    <svg
                        width="20"
                        height="20"
                        viewBox="0 0 24 24"
                        fill="currentColor"
                        aria-hidden="true"
                    >
                        <path d=${deviceIcons[kind]} />
                    </svg>
                </span>
                <div class="device-text">
                    <p class="device-name">${name}</p>
                    <p class="device-state">${this.stateText(device)}</p>
                </div>
                <button
                    class="switch"
                    role="switch"
                    aria-checked=${String(on)}
                    aria-label=${name}
                    ?disabled=${!available}
                    @click=${() => this.toggle(device)}
                >
                    <span class="knob"></span>
                </button>
            </div>
            ${
                on && isFan && fanHasSpeed(device)
                    ? this.renderSlider(
                          device,
                          t(this.hass, "device_list.level"),
                          device.attributes.percentage ?? 0,
                          // Not rounded: a step of 33.33 must still reach 100
                          Math.max(1, device.attributes.percentage_step ?? 1),
                      )
                    : nothing
            }
            ${
                on && capabilities?.brightness
                    ? this.renderSlider(
                          device,
                          t(this.hass, "device_list.brightness"),
                          brightnessPercent(device) ?? 100,
                          1,
                      )
                    : nothing
            }
            ${
                on && capabilities && (capabilities.colorTemp || capabilities.color)
                    ? this.renderSwatches(device, capabilities)
                    : nothing
            }
        </article>`;
    }

    protected override render() {
        if (!this.hass) {
            return nothing;
        }
        const devices = this.devices;
        if (devices.length === 0) {
            return html`<p class="empty">${t(this.hass, "device_list.empty")}</p>`;
        }
        // Summary and "All off" cover lights and fans only: switches are often
        // plugs for a fridge or a router, which one tap must never cut. So the
        // switches get a group of their own below
        const switchable = devices.filter(isSwitchable);
        const others = devices.filter((device) => !isSwitchable(device));
        const onCount = switchable.filter((device) => device.state === "on").length;
        const grid = (items: HassEntityState[]) =>
            html`<div class="grid" style="grid-template-columns: ${gridColumns(this.columns)}">
                ${items.map((device) => this.renderDevice(device))}
            </div>`;
        return html`
            ${
                switchable.length > 0
                    ? html`<div class="summary">
                              <p>
                                  ${t(this.hass, "device_list.summary", {
                                      on: onCount,
                                      total: switchable.length,
                                  })}
                              </p>
                              <button
                                  class="all-off"
                                  ?disabled=${onCount === 0}
                                  aria-label=${t(this.hass, "device_list.all_off_label")}
                                  title=${t(this.hass, "device_list.all_off_label")}
                                  @click=${this.allOff}
                              >
                                  ${t(this.hass, "device_list.all_off")}
                              </button>
                          </div>
                          ${grid(switchable)}`
                    : nothing
            }
            ${
                others.length > 0
                    ? html`<h3 class="group-title ${switchable.length > 0 ? "divided" : ""}">
                              ${t(this.hass, "device_list.switches")}
                          </h3>
                          ${grid(others)}`
                    : nothing
            }
        `;
    }

    // No tokens of its own: the list only lives inside our cards and takes
    // their colours, so it follows their night mode without its own update
    static override styles = [
        css`
            :host {
                display: flex;
                flex-direction: column;
                gap: 10px;
                color: var(--hd-text);
                font-family: var(--hd-font);
            }
            p {
                margin: 0;
            }
            button {
                font: inherit;
                cursor: pointer;
            }
            /* Pressed states replace the grey flash of mobile browsers */
            button,
            input {
                -webkit-tap-highlight-color: transparent;
            }
            button:focus-visible,
            input:focus-visible {
                outline: 2px solid var(--hd-focus);
                outline-offset: 2px;
            }
            .summary {
                display: flex;
                justify-content: space-between;
                align-items: center;
                gap: 10px;
                font-size: 13px;
                color: var(--hd-muted);
            }
            .all-off {
                min-height: 44px;
                padding: 0 14px;
                border-radius: var(--hd-radius-sm);
                border: 1px solid var(--hd-border);
                background: var(--hd-card);
                color: var(--hd-text);
                font-size: 13px;
            }
            .all-off:disabled {
                cursor: default;
                color: var(--hd-muted);
            }
            .group-title {
                margin: 0;
                font-size: 13px;
                font-weight: 500;
                color: var(--hd-muted);
            }
            .group-title.divided {
                margin-top: 6px;
                padding-top: 16px;
                border-top: 1px solid var(--hd-border);
            }
            .grid {
                display: grid;
                gap: 10px;
                align-items: start;
            }
            .device {
                display: flex;
                flex-direction: column;
                gap: 12px;
                padding: 14px;
                border-radius: var(--hd-radius-md);
                border: 1px solid var(--hd-border);
                background: var(--hd-card);
            }
            .device.on {
                border-color: var(--hd-border-strong);
            }
            .device-head {
                display: flex;
                align-items: center;
                gap: 12px;
            }
            .device-icon {
                width: 40px;
                height: 40px;
                flex: none;
                border-radius: var(--hd-radius-sm);
                display: grid;
                place-items: center;
                background: var(--hd-surface);
                color: var(--hd-muted);
            }
            .light.on .device-icon {
                color: var(--hd-light-icon-on);
            }
            .fan.on .device-icon,
            .plug.on .device-icon,
            .toggle.on .device-icon {
                background: var(--hd-fan-icon-bg);
                color: var(--hd-fan-icon);
            }
            .device-text {
                flex: 1;
                min-width: 0;
            }
            .device-name {
                font-size: 15px;
                font-weight: 600;
                overflow-wrap: anywhere;
            }
            .device-state {
                margin-top: 2px;
                font-size: 12px;
                color: var(--hd-muted);
            }
            .switch {
                position: relative;
                flex: none;
                width: 52px;
                height: 32px;
                padding: 3px;
                border: 0;
                border-radius: 999px;
                display: flex;
                justify-content: flex-start;
                background: var(--hd-switch-off);
            }
            /* The switch looks 32px tall but takes taps on 44px */
            .switch::before {
                content: "";
                position: absolute;
                inset: -6px 0;
            }
            .switch:disabled {
                cursor: default;
                opacity: 0.5;
            }
            .switch[aria-checked="true"] {
                justify-content: flex-end;
                background: var(--hd-accent);
            }
            .knob {
                width: 26px;
                height: 26px;
                border-radius: 50%;
                background: var(--hd-switch-knob);
                box-shadow: var(--hd-switch-knob-shadow);
            }
            .control {
                display: grid;
                grid-template-columns: 82px minmax(0, 1fr) auto;
                align-items: center;
                gap: 8px;
            }
            .control label,
            .control-label {
                font-size: 12px;
                color: var(--hd-muted);
            }
            .control input {
                width: 100%;
                height: 44px;
                margin: 0;
                accent-color: var(--hd-accent);
                cursor: pointer;
            }
            .control-value {
                min-width: 40px;
                font-size: 13px;
                font-weight: 600;
                text-align: end;
            }
            .swatches {
                grid-column: 2 / 4;
                display: flex;
                flex-wrap: wrap;
                /* 32 px dots in 44 px touch targets: 8 px visible gap */
                margin: -6px;
            }
            .swatch {
                width: 44px;
                height: 44px;
                padding: 0;
                border: 0;
                border-radius: 50%;
                display: grid;
                place-items: center;
                background: transparent;
            }
            .dot {
                width: 32px;
                height: 32px;
                box-sizing: border-box;
                border-radius: 50%;
                border: 1px solid var(--hd-swatch-border);
            }
            .swatch[aria-checked="true"] .dot {
                box-shadow:
                    0 0 0 2px var(--hd-card),
                    0 0 0 4px var(--hd-accent);
            }
            .swatch:focus-visible {
                outline-offset: -2px;
            }
            .empty {
                color: var(--hd-muted);
                font-size: 14px;
            }

            /* Hover and pressed states; after the other rules, so they win over the
               background shorthand of filled buttons. Hover only with a real pointer,
               so touch screens keep no stuck hover. The selected swatch gets none:
               clicking it changes nothing */
            .switch[aria-checked="true"] {
                --hd-hover: var(--hd-hover-on-accent);
                --hd-press: var(--hd-press-on-accent);
            }
            @media (hover: hover) {
                .all-off:not(:disabled):hover,
                .switch:not(:disabled):hover,
                .swatch:not([aria-checked="true"]):hover {
                    background-image: linear-gradient(var(--hd-hover), var(--hd-hover));
                }
            }
            .all-off:not(:disabled):active,
            .switch:not(:disabled):active,
            .swatch:not([aria-checked="true"]):active {
                background-image: linear-gradient(var(--hd-press), var(--hd-press));
            }
            @media (prefers-reduced-motion: no-preference) {
                .all-off:not(:disabled) {
                    transition: transform 80ms ease-out;
                }
                .all-off:not(:disabled):active {
                    transform: scale(0.97);
                }
            }
        `,
    ];
}

declare global {
    interface HTMLElementTagNameMap {
        "ha-dashboard-device-list": HaDashboardDeviceList;
    }
}
