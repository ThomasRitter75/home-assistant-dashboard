import { LitElement, css, html, nothing, type PropertyValues } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import type { HassEntityState, HomeAssistant } from "../ha-types";
import { formatPercent, t, type TranslationKey } from "../localize/localize";
import { openMoreInfo, tapHold } from "../actions";
import {
    alertIcon,
    bulbIcon,
    checkIcon,
    chevronIcon,
    fanFilledIcon,
    infoIcon,
    listIcon,
    plugIcon,
    toggleIcon,
} from "../icons";
import type { Columns } from "../editor-helpers";
import {
    confirmationText,
    haptic,
    runSpecialAction,
    showsFeedback,
    specialActionIcon,
    specialActionName,
    specialActionsFor,
    type SpecialAction,
} from "../special-actions";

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
// How long the tile shows that a special function ran or failed
const doneDuration = 3000;
const failedDuration = 5000;

interface Feedback {
    ok: boolean;
    text: string;
}

type DeviceKind = "light" | "fan" | "plug" | "toggle";

/**
 * Lights and fans get their own controls. Everything else is plain on/off:
 * a plug for outlet switches, a toggle for all other devices.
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
 * List of lights and fans, plus other on/off entities if the room card adds
 * them. The icon is the on/off button; holding it runs the device's special
 * function if it has one (a menu if it has several), else opens Home
 * Assistant's detail dialog. A tap on the name always opens that dialog.
 * Controls appear only for devices that are on, and only those the device
 * supports. Used inside the room card's popup and in the device list card.
 */
@customElement("ha-dashboard-device-list")
export class HaDashboardDeviceList extends LitElement {
    @property({ attribute: false }) hass?: HomeAssistant;
    @property({ attribute: false }) entities: string[] = [];
    /** Number of columns, or "auto" for as many as fit */
    @property({ attribute: false }) columns: Columns = "auto";
    /** Special functions on hold, per device */
    @property({ attribute: false }) specialActions: SpecialAction[] = [];
    // Slider values while dragging, kept until Home Assistant reports a new
    // state for the entity, so the thumb does not jump back in between
    @state() private pending: Record<string, { value: number; base: HassEntityState }> = {};
    /** Device whose icon is pressed; its special function shows a progress ring */
    @state() private pressing?: string;
    /** Device whose menu of special functions is open */
    @state() private menuFor?: string;
    /** Special function waiting for the user's confirmation in its tile */
    @state() private confirming?: { entityId: string; special: SpecialAction; text: string };
    /** Recent outcome of a special function, per device */
    @state() private feedback: Record<string, Feedback> = {};
    /** Read out by screen readers: the latest outcome */
    @state() private announcement = "";
    private feedbackTimers = new Map<string, number>();

    override disconnectedCallback(): void {
        super.disconnectedCallback();
        for (const timer of this.feedbackTimers.values()) {
            window.clearTimeout(timer);
        }
        this.feedbackTimers.clear();
        this.closeMenu(false);
    }

    private specialsOf(entityId: string): SpecialAction[] {
        return specialActionsFor(this.specialActions, entityId);
    }

    /** Holding the icon: the special function, a menu of several, or the details. */
    private handleHold(device: HassEntityState): void {
        const specials = this.specialsOf(device.entity_id);
        if (specials.length === 0) {
            openMoreInfo(this, device.entity_id);
            return;
        }
        if (specials.length > 1) {
            void this.openMenu(device.entity_id);
            return;
        }
        void this.startSpecial(device.entity_id, specials[0]);
    }

    /** Asks first if the function wants a confirmation, else runs it. */
    private async startSpecial(entityId: string, special: SpecialAction): Promise<void> {
        this.closeMenu(false);
        const text = confirmationText(this.hass, special);
        if (!text) {
            await this.runSpecial(entityId, special);
            return;
        }
        this.confirming = { entityId, special, text };
        await this.updateComplete;
        this.renderRoot.querySelector<HTMLElement>(".confirm button")?.focus();
    }

    private async runSpecial(entityId: string, special: SpecialAction): Promise<void> {
        if (!this.hass) {
            return;
        }
        const name = specialActionName(this.hass, special);
        try {
            await runSpecialAction(this, this.hass, special);
            haptic(this, "success");
            if (showsFeedback(special)) {
                this.showFeedback(entityId, {
                    ok: true,
                    text: t(this.hass, "special_actions.done", { name }),
                });
            }
        } catch (error) {
            console.error(error);
            haptic(this, "failure");
            this.showFeedback(entityId, {
                ok: false,
                text: t(this.hass, "special_actions.failed", { name }),
            });
        }
    }

    private showFeedback(entityId: string, feedback: Feedback): void {
        window.clearTimeout(this.feedbackTimers.get(entityId));
        this.feedback = { ...this.feedback, [entityId]: feedback };
        this.announcement = feedback.text;
        const timer = window.setTimeout(
            () => {
                this.feedbackTimers.delete(entityId);
                const { [entityId]: _done, ...rest } = this.feedback;
                this.feedback = rest;
            },
            feedback.ok ? doneDuration : failedDuration,
        );
        this.feedbackTimers.set(entityId, timer);
    }

    private async confirmSpecial(): Promise<void> {
        const confirming = this.confirming;
        this.confirming = undefined;
        if (confirming) {
            this.focusIcon(confirming.entityId);
            await this.runSpecial(confirming.entityId, confirming.special);
        }
    }

    private cancelConfirmation(): void {
        const entityId = this.confirming?.entityId;
        this.confirming = undefined;
        if (entityId) {
            this.focusIcon(entityId);
        }
    }

    private async focusIcon(entityId: string): Promise<void> {
        await this.updateComplete;
        const icons = this.renderRoot.querySelectorAll<HTMLElement>(".device-icon");
        [...icons].find((icon) => icon.dataset.entity === entityId)?.focus();
    }

    /** A press outside the open menu closes it. */
    private handleOutsidePress = (event: Event): void => {
        const menu = this.renderRoot.querySelector(".menu");
        if (menu && !event.composedPath().includes(menu)) {
            this.closeMenu(false);
        }
    };

    private async openMenu(entityId: string): Promise<void> {
        this.confirming = undefined;
        this.menuFor = entityId;
        window.addEventListener("pointerdown", this.handleOutsidePress, true);
        await this.updateComplete;
        this.renderRoot.querySelector<HTMLElement>('.menu [role="menuitem"]')?.focus();
    }

    private closeMenu(returnFocus: boolean): void {
        window.removeEventListener("pointerdown", this.handleOutsidePress, true);
        const entityId = this.menuFor;
        this.menuFor = undefined;
        if (returnFocus && entityId) {
            this.focusIcon(entityId);
        }
    }

    /** Arrow keys move through the menu; Escape and Tab close it. */
    private handleMenuKeydown(event: KeyboardEvent): void {
        const items = [...this.renderRoot.querySelectorAll<HTMLElement>('.menu [role="menuitem"]')];
        const current = items.indexOf(event.target as HTMLElement);
        const last = items.length - 1;
        const targets: Record<string, number> = {
            ArrowDown: current === last ? 0 : current + 1,
            ArrowUp: current <= 0 ? last : current - 1,
            Home: 0,
            End: last,
        };
        if (event.key === "Escape") {
            // Keeps the room card's dialog open: it would close on Escape too
            event.preventDefault();
            event.stopPropagation();
            this.closeMenu(true);
            return;
        }
        if (event.key === "Tab") {
            this.closeMenu(false);
            return;
        }
        if (Object.hasOwn(targets, event.key)) {
            event.preventDefault();
            items[targets[event.key]]?.focus();
        }
    }

    private handleConfirmKeydown(event: KeyboardEvent): void {
        if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            this.cancelConfirmation();
        }
    }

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

    private renderStrokeIcon(path: string, size: number) {
        return html`<svg
            width=${size}
            height=${size}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2.4"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
        >
            <path d=${path} />
        </svg>`;
    }

    /** Marks a device with a special function, or shows how it went. */
    private renderBadge(specials: SpecialAction[], feedback: Feedback | undefined) {
        if (feedback) {
            return html`<span class="badge ${feedback.ok ? "done" : "failed"}" aria-hidden="true">
                ${this.renderStrokeIcon(feedback.ok ? checkIcon : alertIcon, 12)}
            </span>`;
        }
        if (specials.length === 0) {
            return nothing;
        }
        const icon = specials.length > 1 ? listIcon : specialActionIcon(specials[0]);
        return html`<span class="badge" aria-hidden="true"
            >${this.renderStrokeIcon(icon, 12)}</span
        >`;
    }

    private renderConfirmation(confirming: { special: SpecialAction; text: string }) {
        const confirmation = confirming.special.hold_action?.confirmation;
        const confirmText =
            typeof confirmation === "object" && confirmation.confirm_text
                ? confirmation.confirm_text
                : t(this.hass, "special_actions.run");
        return html`<div
            class="confirm"
            role="group"
            aria-label=${confirming.text}
            @keydown=${this.handleConfirmKeydown}
        >
            <p>${confirming.text}</p>
            <button class="secondary" @click=${this.cancelConfirmation}>
                ${t(this.hass, "special_actions.cancel")}
            </button>
            <button class="primary" @click=${this.confirmSpecial}>${confirmText}</button>
        </div>`;
    }

    private renderMenu(device: HassEntityState, specials: SpecialAction[]) {
        const name = device.attributes.friendly_name ?? device.entity_id;
        return html`<div
            class="menu"
            role="menu"
            aria-label=${t(this.hass, "special_actions.menu", { name })}
            @keydown=${this.handleMenuKeydown}
        >
            ${specials.map(
                (special) =>
                    html`<button
                        role="menuitem"
                        @click=${() => this.startSpecial(device.entity_id, special)}
                    >
                        ${this.renderStrokeIcon(specialActionIcon(special), 18)}
                        <span>${specialActionName(this.hass, special)}</span>
                    </button>`,
            )}
            <button
                role="menuitem"
                class="details"
                @click=${() => {
                    this.closeMenu(false);
                    openMoreInfo(this, device.entity_id);
                }}
            >
                ${this.renderStrokeIcon(infoIcon, 18)}
                <span>${t(this.hass, "actions.show_details")}</span>
            </button>
        </div>`;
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
        const iconStyle = on && kind === "light" ? `background-color: ${tint}` : "";
        const entityId = device.entity_id;
        const specials = this.specialsOf(entityId);
        const feedback = this.feedback[entityId];
        const holdHint =
            specials.length === 0
                ? t(this.hass, "actions.hold_for_details")
                : specials.length === 1
                  ? t(this.hass, "special_actions.hold_for", {
                        name: specialActionName(this.hass, specials[0]),
                    })
                  : t(this.hass, "special_actions.hold_for_menu");
        const outcome = feedback ? (feedback.ok ? "done" : "failed") : "";
        const confirming = this.confirming?.entityId === entityId ? this.confirming : undefined;

        return html`<article class="device ${on ? "on" : ""} ${kind} ${outcome}">
            <div class="device-head">
                <span class="icon-wrap ${this.pressing === entityId ? "pressing" : ""}">
                    <button
                        class="device-icon"
                        data-entity=${entityId}
                        style=${iconStyle}
                        aria-pressed=${String(on)}
                        aria-disabled=${String(!available)}
                        aria-label=${name}
                        aria-description=${specials.length > 0 ? holdHint : nothing}
                        aria-haspopup=${specials.length > 1 ? "menu" : nothing}
                        aria-expanded=${specials.length > 1 ? String(this.menuFor === entityId) : nothing}
                        title=${`${name}\n${holdHint}`}
                        ${tapHold(
                            () => {
                                if (available) {
                                    void this.toggle(device);
                                }
                            },
                            () => this.handleHold(device),
                            specials.length > 0
                                ? (pressing: boolean) => {
                                      this.pressing = pressing ? entityId : undefined;
                                  }
                                : undefined,
                        )}
                    >
                        <svg
                            width="20"
                            height="20"
                            viewBox="0 0 24 24"
                            fill="currentColor"
                            aria-hidden="true"
                        >
                            <path d=${deviceIcons[kind]} />
                        </svg>
                    </button>
                    ${
                        this.pressing === entityId
                            ? html`<svg class="ring" viewBox="0 0 52 52" aria-hidden="true">
                                  <rect
                                      class="ring-track"
                                      x="2"
                                      y="2"
                                      width="48"
                                      height="48"
                                      rx="17"
                                  />
                                  <rect
                                      class="ring-progress"
                                      x="2"
                                      y="2"
                                      width="48"
                                      height="48"
                                      rx="17"
                                      pathLength="100"
                                  />
                              </svg>`
                            : nothing
                    }
                    ${this.renderBadge(specials, feedback)}
                </span>
                <button
                    class="device-text"
                    title=${t(this.hass, "actions.show_details")}
                    @click=${() => openMoreInfo(this, entityId)}
                >
                    <span class="device-label">
                        <span class="device-name">${name}</span>
                        <span class="device-state">
                            ${feedback ? feedback.text : this.stateText(device)}
                        </span>
                        <span class="visually-hidden">${t(this.hass, "actions.show_details")}</span>
                    </span>
                    <svg class="chevron" viewBox="0 0 24 24" aria-hidden="true">
                        <path d=${chevronIcon} />
                    </svg>
                </button>
            </div>
            ${confirming ? this.renderConfirmation(confirming) : nothing}
            ${this.menuFor === entityId ? this.renderMenu(device, specials) : nothing}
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
        // Summary and "All off" cover lights and fans only: the other devices
        // are often plugs for a fridge or a router, which one tap must never
        // cut. So they get a group of their own below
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
                              ${t(this.hass, "device_list.other_devices")}
                          </h3>
                          ${grid(others)}`
                    : nothing
            }
            <p class="visually-hidden" role="status">${this.announcement}</p>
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
                position: relative;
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
            /* The icon is the on/off button; holding it opens the detail dialog */
            .device-icon {
                position: relative;
                width: 40px;
                height: 40px;
                padding: 0;
                border: 0;
                flex: none;
                -webkit-touch-callout: none;
                -webkit-user-select: none;
                user-select: none;
                border-radius: var(--hd-radius-sm);
                display: grid;
                place-items: center;
                background: var(--hd-surface);
                color: var(--hd-muted);
            }
            /* 40 px to see, 44 px to tap */
            .device-icon::before {
                content: "";
                position: absolute;
                inset: -2px;
            }
            .device-icon[aria-disabled="true"] {
                cursor: default;
                opacity: 0.5;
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
            /* Name and state: a tap opens the detail dialog */
            .device-text {
                flex: 1;
                min-width: 0;
                min-height: 44px;
                margin: -2px 0;
                padding: 0 0 0 2px;
                border: 0;
                border-radius: var(--hd-radius-xs);
                display: flex;
                align-items: center;
                gap: 6px;
                background: transparent;
                color: inherit;
                text-align: start;
            }
            .device-label {
                flex: 1;
                min-width: 0;
            }
            .device-name {
                display: block;
                font-size: 15px;
                font-weight: 600;
                overflow-wrap: anywhere;
            }
            .device-state {
                display: block;
                margin-top: 2px;
                font-size: 12px;
                color: var(--hd-muted);
            }
            .done .device-state {
                color: var(--hd-in-range-text);
                font-weight: 600;
            }
            .failed .device-state {
                color: var(--hd-warn-text);
                font-weight: 600;
            }
            .device.done {
                border-color: var(--hd-ok);
            }
            .device.failed {
                border-color: var(--hd-warn);
            }
            .chevron {
                width: 18px;
                height: 18px;
                flex: none;
                fill: none;
                stroke: var(--hd-muted);
                stroke-width: 2;
                stroke-linecap: round;
                stroke-linejoin: round;
            }
            .visually-hidden {
                position: absolute;
                width: 1px;
                height: 1px;
                overflow: hidden;
                clip-path: inset(50%);
                white-space: nowrap;
            }
            /* Icon with the progress ring of a hold and the badge of a special function */
            .icon-wrap {
                position: relative;
                flex: none;
                width: 40px;
                height: 40px;
            }
            .ring {
                position: absolute;
                left: -6px;
                top: -6px;
                width: 52px;
                height: 52px;
                pointer-events: none;
                fill: none;
                stroke-width: 3;
            }
            .ring-track {
                stroke: var(--hd-border);
            }
            .ring-progress {
                stroke: var(--hd-accent);
                stroke-linecap: round;
                stroke-dasharray: 100;
                stroke-dashoffset: 100;
            }
            /* A short tap shows nothing; the ring fills over the rest of the
               half second a hold takes */
            @media (prefers-reduced-motion: no-preference) {
                .ring-progress {
                    animation: hold-progress 350ms linear 150ms forwards;
                }
            }
            @media (prefers-reduced-motion: reduce) {
                .ring {
                    display: none;
                }
            }
            @keyframes hold-progress {
                to {
                    stroke-dashoffset: 0;
                }
            }
            .badge {
                position: absolute;
                right: -6px;
                bottom: -6px;
                width: 20px;
                height: 20px;
                box-sizing: border-box;
                border-radius: 50%;
                border: 2px solid var(--hd-card);
                display: grid;
                place-items: center;
                pointer-events: none;
                background: var(--hd-fan-icon-bg);
                color: var(--hd-fan-icon);
            }
            .pressing .badge {
                display: none;
            }
            .badge.done {
                background: var(--hd-in-range-bg);
                color: var(--hd-ok);
            }
            .badge.failed {
                background: var(--hd-dry-bg);
                color: var(--hd-warn-text);
            }
            /* Confirmation in the tile */
            .confirm {
                display: flex;
                flex-wrap: wrap;
                align-items: center;
                gap: 8px;
                padding: 10px 12px;
                border-radius: var(--hd-radius-sm);
                background: var(--hd-surface);
            }
            .confirm p {
                flex: 1 1 140px;
                font-size: 13px;
                font-weight: 500;
            }
            .confirm button {
                min-height: 44px;
                padding: 0 14px;
                border-radius: var(--hd-radius-sm);
                font-size: 13px;
            }
            .confirm .secondary {
                border: 1px solid var(--hd-border);
                background: var(--hd-card);
                color: var(--hd-text);
            }
            .confirm .primary {
                border: 0;
                background: var(--hd-accent);
                color: #ffffff;
                font-weight: 600;
            }
            /* Menu of several special functions, below the icon */
            .menu {
                position: absolute;
                z-index: 2;
                top: 62px;
                inset-inline-start: 10px;
                min-width: 230px;
                max-width: calc(100% - 20px);
                box-sizing: border-box;
                padding: 6px;
                border-radius: 14px;
                border: 1px solid var(--hd-menu-border);
                background: var(--hd-card);
                box-shadow: var(--hd-menu-shadow);
                display: flex;
                flex-direction: column;
            }
            .menu button {
                min-height: 44px;
                padding: 0 10px;
                border: 0;
                border-radius: var(--hd-radius-xs);
                display: flex;
                align-items: center;
                gap: 10px;
                background: transparent;
                color: var(--hd-text);
                font-size: 14px;
                text-align: start;
            }
            .menu button svg {
                flex: none;
                color: var(--hd-accent);
            }
            .menu .details {
                margin-top: 4px;
                border-radius: 0 0 var(--hd-radius-xs) var(--hd-radius-xs);
                box-shadow: 0 -1px 0 var(--hd-border);
            }
            .menu .details svg {
                color: var(--hd-muted);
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
            .light.on .device-icon {
                --hd-hover: var(--hd-hover-on-light);
                --hd-press: var(--hd-press-on-light);
            }
            .confirm .primary {
                --hd-hover: var(--hd-hover-on-accent);
                --hd-press: var(--hd-press-on-accent);
            }
            @media (hover: hover) {
                .all-off:not(:disabled):hover,
                .device-icon:not([aria-disabled="true"]):hover,
                .device-text:hover,
                .confirm button:hover,
                .menu button:hover,
                .swatch:not([aria-checked="true"]):hover {
                    background-image: linear-gradient(var(--hd-hover), var(--hd-hover));
                }
            }
            .all-off:not(:disabled):active,
            .device-icon:not([aria-disabled="true"]):active,
            .device-text:active,
            .confirm button:active,
            .menu button:active,
            .swatch:not([aria-checked="true"]):active {
                background-image: linear-gradient(var(--hd-press), var(--hd-press));
            }
            @media (prefers-reduced-motion: no-preference) {
                .all-off:not(:disabled),
                .device-icon {
                    transition: transform 80ms ease-out;
                }
                .all-off:not(:disabled):active,
                .device-icon:not([aria-disabled="true"]):active {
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
