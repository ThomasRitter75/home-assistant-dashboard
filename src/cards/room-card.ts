import { LitElement, css, html, nothing, svg, type PropertyValues, type TemplateResult } from "lit";
import { customElement, property, query, state } from "lit/decorators.js";
import type { HassEntityState, HomeAssistant } from "../ha-types";
import {
    areaEntities,
    areaSensors,
    areasWithClimateSensors,
    findAreaClimate,
    findAreaEntity,
} from "../areas";
import "./room-card-editor";
import "./device-list";
import { openMoreInfo, tapHold } from "../actions";
import { parseColumns, type Columns } from "../editor-helpers";
import { cardBase, tokens, applyTheme, enablePressedStates } from "../theme";
import { co2WarnLevel, heatingState, type HeatingState } from "../climate";
import { formatNumber, formatPercent, t, type TranslationKey } from "../localize/localize";
import en from "../localize/languages/en.json";
import {
    closeIcon,
    doorOpenIcon,
    fanIcon,
    lightIcon,
    moreIcon,
    presetIcons,
    radiatorIcon,
    windowOpenIcon,
    checkIcon,
} from "../icons";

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
    climate?: string;
    lights?: string[];
    /** Light the bulb button switches; without it, the button switches all lights */
    primary_light?: string;
    fan?: string;
    window?: string;
    /** More entities for the device popup, e.g. switches */
    popup_entities?: string[];
    popup_columns?: Columns;
    /** Editor only: offer only entities of the area in the pickers; default on */
    area_filter?: boolean;
}

type SensorKey = "temperature" | "humidity" | "co2";

interface Reading {
    value: number;
    unit?: string;
}

/** Entities the card shows, resolved from the config and the area */
interface ResolvedEntities {
    climate?: string;
    lights: string[];
    primaryLight?: string;
    popupEntities: string[];
    fan?: string;
    window?: string;
    // Sensor candidates: the configured sensor, or all matching ones in the area.
    // The first available one is picked at render time
    temperature: string[];
    humidity: string[];
    co2: string[];
}

interface StatusBadge {
    label: string;
    icon: string;
    className: string;
    slashed: boolean;
    /** Entity whose detail dialog opens on a click. */
    entity?: string;
}

// Popup width per column count: tile width, gap and dialog padding
const popupTileWidth = 300;
const popupGap = 10;
const popupPadding = 24;
const popupAutoWidth = 960;
const defaultHumidityMin = 40;
const defaultHumidityMax = 60;
const unavailableStates = ["unavailable", "unknown"];
const offPreset = "off";
// Presets whose Home Assistant translation does not fit the card ("None")
const ownPresetLabels = ["none", offPreset];
const sensorDeviceClasses: Record<SensorKey, string> = {
    temperature: "temperature",
    humidity: "humidity",
    co2: "carbon_dioxide",
};

const heatingLabels: Record<HeatingState, TranslationKey> = {
    heating: "room_card.heating_heating",
    cooling: "room_card.heating_cooling",
    idle: "room_card.heating_idle",
    off: "room_card.heating_off",
};

/** Translated name of a climate preset, preferring Home Assistant's own translation. */
function presetLabel(
    hass: HomeAssistant,
    climate: HassEntityState | undefined,
    preset: string,
): string {
    if (!ownPresetLabels.includes(preset) && climate && hass.formatEntityAttributeValue) {
        return hass.formatEntityAttributeValue(climate, "preset_mode", preset);
    }
    const key = `room_card.preset.${preset}`;
    if (Object.hasOwn(en, key)) {
        return t(hass, key as TranslationKey);
    }
    return preset;
}

/**
 * Room card: name, status icons for heating and open windows, buttons for
 * lights and fan, temperature, humidity, CO₂ and the thermostat preset.
 */
@customElement("ha-dashboard-room-card")
export class HaDashboardRoomCard extends LitElement {
    @property({ attribute: false }) hass?: HomeAssistant;
    @state() private config?: RoomCardConfig;
    @state() private menuOpen = false;
    @state() private popupOpen = false;
    // Where the last press inside the dialog started, see handleDialogClick
    private dialogPressTarget?: EventTarget | null;
    @query(".preset-button") private presetButton?: HTMLButtonElement;
    @query("dialog") private dialog?: HTMLDialogElement;

    // Area lookups scan the whole entity registry, so they are cached until the
    // registry or the config changes
    private resolvedCache?: {
        entities: HomeAssistant["entities"];
        devices: HomeAssistant["devices"];
        config: RoomCardConfig;
        result: ResolvedEntities;
    };

    constructor() {
        super();
        // Bound once so the same function can be added and removed as listener
        this.handleOutsideClick = this.handleOutsideClick.bind(this);
        enablePressedStates(this);
    }

    private handleOutsideClick(event: MouseEvent): void {
        if (!event.composedPath().includes(this)) {
            this.menuOpen = false;
        }
    }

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

    // Sections layout from HA 2024.11 on (12 columns)
    getGridOptions() {
        return { columns: 6, min_columns: 4, rows: "auto" };
    }

    // Sections layout before HA 2024.11 (4 columns)
    getLayoutOptions() {
        return { grid_columns: 2, grid_min_columns: 2, grid_rows: "auto" };
    }

    override disconnectedCallback(): void {
        super.disconnectedCallback();
        document.removeEventListener("click", this.handleOutsideClick);
        // HA moves cards between views; a reattached card starts closed
        this.menuOpen = false;
        this.popupOpen = false;
    }

    /** Skips re-rendering when none of the card's entities changed. */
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
            previous.entities !== hass.entities ||
            previous.devices !== hass.devices ||
            previous.areas !== hass.areas ||
            previous.locale !== hass.locale ||
            previous.language !== hass.language
        ) {
            return true;
        }
        const resolved = this.resolved;
        const watched = [
            resolved.climate,
            ...resolved.lights,
            resolved.primaryLight,
            ...resolved.popupEntities,
            resolved.fan,
            resolved.window,
            ...resolved.temperature,
            ...resolved.humidity,
            ...resolved.co2,
        ];
        return watched.some(
            (entityId) => entityId && previous.states[entityId] !== hass.states[entityId],
        );
    }

    protected override updated(changed: PropertyValues): void {
        if (changed.has("popupOpen")) {
            this.syncDialog();
        }
        if (!changed.has("menuOpen")) {
            return;
        }
        this.toggleAttribute("menu-open", this.menuOpen);
        if (this.menuOpen) {
            document.addEventListener("click", this.handleOutsideClick);
            this.shadowRoot?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
        } else {
            document.removeEventListener("click", this.handleOutsideClick);
        }
    }

    // Entity lookup: configured entity first, otherwise found in the area

    private get resolved(): ResolvedEntities {
        const { config, hass } = this;
        if (!config || !hass) {
            return { lights: [], popupEntities: [], temperature: [], humidity: [], co2: [] };
        }
        const cache = this.resolvedCache;
        if (
            cache &&
            cache.entities === hass.entities &&
            cache.devices === hass.devices &&
            cache.config === config
        ) {
            return cache.result;
        }
        const area = config.area;
        const sensor = (key: SensorKey): string[] => {
            const configured = config[key];
            if (configured) {
                return [configured];
            }
            return area ? areaSensors(hass, area, sensorDeviceClasses[key]) : [];
        };
        const result: ResolvedEntities = {
            climate: config.climate ?? (area ? findAreaClimate(hass, area) : undefined),
            lights: config.lights?.length
                ? config.lights
                : area
                  ? areaEntities(hass, area, "light")
                  : [],
            primaryLight: config.primary_light,
            popupEntities: config.popup_entities ?? [],
            fan: config.fan ?? (area ? findAreaEntity(hass, area, "fan") : undefined),
            window: config.window,
            temperature: sensor("temperature"),
            humidity: sensor("humidity"),
            co2: sensor("co2"),
        };
        this.resolvedCache = {
            entities: hass.entities,
            devices: hass.devices,
            config,
            result,
        };
        return result;
    }

    private entity(entityId: string | undefined): HassEntityState | undefined {
        return entityId ? this.hass?.states[entityId] : undefined;
    }

    /** The configured sensor, or the area's first available one. */
    private sensorEntity(key: SensorKey): string | undefined {
        const candidates = this.resolved[key];
        // Same rule as findAreaSensor, but against the current states
        return (
            candidates.find(
                (candidate) => !unavailableStates.includes(this.entity(candidate)?.state ?? ""),
            ) ?? candidates[0]
        );
    }

    /** Value and unit of the configured sensor, or the area's default sensor. */
    private readSensor(key: SensorKey): Reading | undefined {
        const entityState = this.entity(this.sensorEntity(key));
        if (!entityState || unavailableStates.includes(entityState.state)) {
            return undefined;
        }
        const value = Number(entityState.state);
        if (!Number.isFinite(value)) {
            return undefined;
        }
        return { value, unit: entityState.attributes.unit_of_measurement };
    }

    /** The thermostat, unless it is missing or unavailable. */
    private get climate(): HassEntityState | undefined {
        const climate = this.entity(this.resolved.climate);
        return climate && !unavailableStates.includes(climate.state) ? climate : undefined;
    }

    private windowOpen(climate: HassEntityState | undefined): boolean {
        const windowSensor = this.entity(this.resolved.window);
        if (windowSensor) {
            return windowSensor.state === "on";
        }
        // Better Thermostat reports its window contact as an attribute
        return climate?.attributes.window_open === true;
    }

    private statusBadges(climate: HassEntityState | undefined): StatusBadge[] {
        const badges: StatusBadge[] = [];
        const heating = climate ? heatingState(climate) : undefined;
        if (heating) {
            badges.push({
                label: t(this.hass, heatingLabels[heating]),
                icon: radiatorIcon,
                className: `heating-${heating}`,
                slashed: heating === "off",
                entity: climate?.entity_id,
            });
        }
        if (this.windowOpen(climate)) {
            badges.push({
                label: t(this.hass, "room_card.window_open"),
                icon: windowOpenIcon,
                className: "window-open",
                slashed: false,
            });
        }
        // Better Thermostat 2.x reports a door contact separately
        if (climate?.attributes.door_open === true) {
            badges.push({
                label: t(this.hass, "room_card.door_open"),
                icon: doorOpenIcon,
                className: "window-open",
                slashed: false,
            });
        }
        return badges;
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

    private presets(climate: HassEntityState): string[] {
        const presets: string[] = [...(climate.attributes.preset_modes ?? [])];
        if ((climate.attributes.hvac_modes ?? []).includes("off")) {
            presets.push(offPreset);
        }
        return presets;
    }

    private activePreset(climate: HassEntityState): string {
        if (climate.state === "off") {
            return offPreset;
        }
        return climate.attributes.preset_mode ?? "none";
    }

    // Actions

    /** Calls a service. Home Assistant shows its own error message on failure. */
    private async callService(
        domain: string,
        service: string,
        data: Record<string, unknown>,
    ): Promise<boolean> {
        try {
            await this.hass?.callService(domain, service, data);
            return true;
        } catch (error) {
            console.error(error);
            return false;
        }
    }

    /** Lights the bulb button switches: the primary light, or all of them. */
    private get buttonLights(): string[] {
        const { primaryLight, lights } = this.resolved;
        return primaryLight ? [primaryLight] : lights;
    }

    /**
     * A button target counts as usable unless it is missing or unavailable.
     * "unknown" stays usable, as in Home Assistant's own toggles, since devices
     * without state feedback report it.
     */
    private isUsable(entityId: string | undefined): boolean {
        const state = this.entity(entityId)?.state;
        return state !== undefined && state !== "unavailable";
    }

    private async toggleLights(): Promise<void> {
        const lights = this.buttonLights;
        if (!lights.some((entityId) => this.isUsable(entityId))) {
            return;
        }
        const anyOn = lights.some((entityId) => this.entity(entityId)?.state === "on");
        // Plain on/off without brightness, so Adaptive Lighting keeps control
        await this.callService("light", anyOn ? "turn_off" : "turn_on", { entity_id: lights });
    }

    private async toggleFan(): Promise<void> {
        if (!this.isUsable(this.resolved.fan)) {
            return;
        }
        await this.callService("fan", "toggle", { entity_id: this.resolved.fan });
    }

    private async selectPreset(preset: string): Promise<void> {
        this.menuOpen = false;
        this.presetButton?.focus();
        const climate = this.climate;
        if (!climate) {
            return;
        }
        const entityId = climate.entity_id;
        if (preset === offPreset) {
            await this.callService("climate", "set_hvac_mode", {
                entity_id: entityId,
                hvac_mode: "off",
            });
            return;
        }
        if (climate.state === "off") {
            const modes: string[] = climate.attributes.hvac_modes ?? [];
            const mode = modes.includes("heat") ? "heat" : modes.find((name) => name !== "off");
            const switchedOn =
                mode &&
                (await this.callService("climate", "set_hvac_mode", {
                    entity_id: entityId,
                    hvac_mode: mode,
                }));
            if (!switchedOn) {
                return;
            }
        }
        await this.callService("climate", "set_preset_mode", {
            entity_id: entityId,
            preset_mode: preset,
        });
    }

    // Device popup

    /**
     * Devices in the popup, in this order: the primary light, the other
     * lights, the fan, then the extra entities. Each appears once.
     */
    private get devices(): string[] {
        const { primaryLight, lights, fan, popupEntities } = this.resolved;
        const devices = [primaryLight, ...lights, fan, ...popupEntities].filter(
            (entityId): entityId is string => Boolean(entityId),
        );
        return [...new Set(devices)];
    }

    private openPopup(): void {
        this.menuOpen = false;
        this.popupOpen = true;
    }

    private closePopup(): void {
        this.popupOpen = false;
    }

    /** Opens or closes the native dialog to match the state. */
    private syncDialog(): void {
        const dialog = this.dialog;
        if (!dialog) {
            return;
        }
        if (this.popupOpen && !dialog.open) {
            dialog.showModal();
        } else if (!this.popupOpen && dialog.open) {
            dialog.close();
        }
    }

    /**
     * A device in the popup asks for Home Assistant's detail dialog. Our modal
     * dialog would sit above it and make it inert, so it closes first; the
     * event goes on to Home Assistant.
     */
    private handleMoreInfo(): void {
        this.dialog?.close();
        this.popupOpen = false;
    }

    /** The dialog closed itself, e.g. with Escape. */
    private handleDialogClose(): void {
        this.popupOpen = false;
    }

    private handleDialogPointerDown(event: PointerEvent): void {
        this.dialogPressTarget = event.target;
    }

    /**
     * A click on the backdrop targets the dialog element itself. So does a
     * slider drag that ends outside the dialog, hence the press must have
     * started on the backdrop too.
     */
    private handleDialogClick(event: MouseEvent): void {
        const pressedBackdrop = this.dialogPressTarget === this.dialog;
        this.dialogPressTarget = undefined;
        if (pressedBackdrop && event.target === this.dialog) {
            this.popupOpen = false;
        }
    }

    private popupWidth(columns: Columns): string {
        const width =
            columns === "auto"
                ? popupAutoWidth
                : columns * popupTileWidth + (columns - 1) * popupGap + 2 * popupPadding;
        return `${width}px`;
    }

    private renderPopup(name: string) {
        const columns = parseColumns(this.config?.popup_columns);
        return html`<dialog
            aria-labelledby="popup-title"
            style="--popup-width: ${this.popupWidth(columns)}"
            @close=${this.handleDialogClose}
            @hass-more-info=${this.handleMoreInfo}
            @pointerdown=${this.handleDialogPointerDown}
            @click=${this.handleDialogClick}
        >
            ${
                this.popupOpen
                    ? html`<div class="popup">
                          <div class="popup-head">
                              <h2 id="popup-title">${name}</h2>
                              <button
                                  class="round"
                                  aria-label=${t(this.hass, "room_card.close")}
                                  title=${t(this.hass, "room_card.close")}
                                  @click=${this.closePopup}
                              >
                                  ${this.renderIcon(closeIcon, 20)}
                              </button>
                          </div>
                          <ha-dashboard-device-list
                              .hass=${this.hass}
                              .entities=${this.devices}
                              .columns=${columns}
                          ></ha-dashboard-device-list>
                      </div>`
                    : nothing
            }
        </dialog>`;
    }

    private toggleMenu(event: Event): void {
        event.stopPropagation();
        this.menuOpen = !this.menuOpen;
    }

    /** Escape works from the button too, which keeps focus in Safari. */
    private handlePresetKeydown(event: KeyboardEvent): void {
        if (event.key === "Escape" && this.menuOpen) {
            event.preventDefault();
            this.menuOpen = false;
            this.presetButton?.focus();
        }
    }

    private handleMenuKeydown(event: KeyboardEvent): void {
        if (event.key === "Escape") {
            return;
        }
        const options = [
            ...(this.shadowRoot?.querySelectorAll<HTMLElement>('[role="option"]') ?? []),
        ];
        const current = options.indexOf(this.shadowRoot?.activeElement as HTMLElement);
        const targets: Record<string, number> = {
            ArrowDown: (current + 1) % options.length,
            ArrowUp: (current - 1 + options.length) % options.length,
            Home: 0,
            End: options.length - 1,
        };
        if (!Object.hasOwn(targets, event.key)) {
            return;
        }
        event.preventDefault();
        // Roving tab stop: only the focused option is reachable with Tab
        for (const [index, option] of options.entries()) {
            option.tabIndex = index === targets[event.key] ? 0 : -1;
        }
        options[targets[event.key]]?.focus();
    }

    /** Closes the menu when focus moves outside the preset control. */
    private handlePresetFocusOut(event: FocusEvent): void {
        // Safari and Firefox on macOS do not focus buttons on click, so a click
        // inside the menu blurs to null. Only close when focus moved somewhere
        // else; outside clicks are handled by the document listener
        const next = event.relatedTarget as Node | null;
        const preset = this.shadowRoot?.querySelector(".preset");
        if (this.menuOpen && next && !preset?.contains(next)) {
            this.menuOpen = false;
        }
    }

    // Rendering

    private renderIcon(path: string, size: number, strokeWidth = 1.8) {
        return html`<svg
            width=${size}
            height=${size}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width=${strokeWidth}
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
        >
            <path d=${path} />
        </svg>`;
    }

    private renderBadge(badge: StatusBadge) {
        const slash = svg`
            <path class="slash-gap" d="M3.5 3.5l17 17" />
            <path class="slash" d="M3.5 3.5l17 17" />
        `;
        const icon = html`<svg
            width="17"
            height="17"
            viewBox="0 0 24 24"
            fill="currentColor"
            fill-rule="evenodd"
            role="img"
            aria-label=${badge.label}
        >
            <path d=${badge.icon} />
            ${badge.slashed ? slash : nothing}
        </svg>`;
        const entity = badge.entity;
        if (!entity) {
            return html`<li class=${badge.className} title=${badge.label}>${icon}</li>`;
        }
        const label = `${badge.label} – ${t(this.hass, "actions.show_details")}`;
        return html`<li class=${badge.className}>
            <button
                class="badge-button"
                aria-label=${label}
                title=${label}
                @click=${(event: Event) => openMoreInfo(event.currentTarget as HTMLElement, entity)}
            >
                ${icon}
            </button>
        </li>`;
    }

    private renderButtons(name: string) {
        const lights = this.buttonLights;
        const lightsOn = lights.some((entityId) => this.entity(entityId)?.state === "on");
        // One rule for both buttons: blocked when no target is usable. They
        // stay focusable (aria-disabled), so screen readers still find them
        // and hear why they do nothing
        const lightsUnavailable = !lights.some((entityId) => this.isUsable(entityId));
        const fan = this.entity(this.resolved.fan);
        const fanOn = fan?.state === "on";
        const fanUnavailable = !this.isUsable(this.resolved.fan);
        const label = (
            key: "room_card.light_button" | "room_card.fan_button",
            unavailable: boolean,
        ) => {
            const text = t(this.hass, key, { room: name });
            return unavailable ? `${text} – ${t(this.hass, "device_list.unavailable")}` : text;
        };
        // The hold hint on a line of its own, so it does not chain dashes
        const hint = (text: string) => `${text}\n${t(this.hass, "actions.hold_for_details")}`;
        // Holding the bulb shows the primary light, or the first light
        const detailLight = this.resolved.primaryLight ?? lights[0];
        return html`<div class="buttons">
            ${
                lights.length > 0
                    ? html`<button
                          class="round ${lightsOn ? "light-on" : ""}"
                          aria-pressed=${String(lightsOn)}
                          aria-disabled=${String(lightsUnavailable)}
                          aria-label=${label("room_card.light_button", lightsUnavailable)}
                          title=${hint(label("room_card.light_button", lightsUnavailable))}
                          ${tapHold(
                              () => void this.toggleLights(),
                              () => openMoreInfo(this, detailLight),
                          )}
                      >
                          ${this.renderIcon(lightIcon, 22)}
                      </button>`
                    : nothing
            }
            ${
                fan
                    ? html`<button
                          class="round ${fanOn ? "fan-on" : ""}"
                          aria-pressed=${String(fanOn)}
                          aria-disabled=${String(fanUnavailable)}
                          aria-label=${label("room_card.fan_button", fanUnavailable)}
                          title=${hint(label("room_card.fan_button", fanUnavailable))}
                          ${tapHold(
                              () => void this.toggleFan(),
                              () => openMoreInfo(this, fan.entity_id),
                          )}
                      >
                          ${this.renderIcon(fanIcon, 22)}
                      </button>`
                    : nothing
            }
            ${
                this.devices.length > 0
                    ? html`<button
                          class="round"
                          aria-haspopup="dialog"
                          aria-label=${t(this.hass, "room_card.devices_button", { room: name })}
                          title=${t(this.hass, "room_card.devices_button", { room: name })}
                          @click=${this.openPopup}
                      >
                          ${this.renderIcon(moreIcon, 22, 3)}
                      </button>`
                    : nothing
            }
        </div>`;
    }

    private renderPreset(climate: HassEntityState, name: string) {
        const hass = this.hass!;
        const active = this.activePreset(climate);
        const activeLabel = presetLabel(hass, climate, active);
        return html`<div
            class="preset"
            @focusout=${this.handlePresetFocusOut}
            @keydown=${this.handlePresetKeydown}
        >
            <button
                class="preset-button ${this.menuOpen ? "open" : ""}"
                aria-haspopup="listbox"
                aria-expanded=${String(this.menuOpen)}
                aria-label=${t(hass, "room_card.preset_button", {
                    room: name,
                    preset: activeLabel,
                })}
                @click=${this.toggleMenu}
            >
                ${this.renderIcon(presetIcons[active] ?? presetIcons.none, 28, 1.7)}
                <span class="preset-label">${activeLabel}</span>
            </button>
            ${
                this.menuOpen
                    ? html`<div
                          class="menu"
                          role="listbox"
                          aria-label=${t(hass, "room_card.preset_list")}
                          @keydown=${this.handleMenuKeydown}
                      >
                          ${this.presets(climate).map(
                              (preset) =>
                                  html`<button
                                      role="option"
                                      aria-selected=${String(preset === active)}
                                      tabindex=${preset === active ? 0 : -1}
                                      @click=${() => this.selectPreset(preset)}
                                  >
                                      ${this.renderIcon(presetIcons[preset] ?? presetIcons.none, 20, 1.7)}
                                      ${presetLabel(hass, climate, preset)}
                                      ${
                                          preset === active
                                              ? html`<span class="check" aria-hidden="true"
                                                    >${this.renderIcon(checkIcon, 16, 2)}</span
                                                >`
                                              : nothing
                                      }
                                  </button>`,
                          )}
                      </div>`
                    : nothing
            }
        </div>`;
    }

    /**
     * A reading. With a sensor it is a button that opens Home Assistant's
     * detail dialog for it, which shows the sensor's history.
     */
    private renderReading(key: SensorKey, className: string, content: TemplateResult) {
        const entityId = this.sensorEntity(key);
        if (!entityId || !this.entity(entityId)) {
            return html`<div class="reading ${className}">${content}</div>`;
        }
        return html`<button
            class="reading ${className}"
            title=${t(this.hass, "actions.show_details")}
            @click=${() => openMoreInfo(this, entityId)}
        >
            ${content}
        </button>`;
    }

    protected override render() {
        const { config, hass } = this;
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
        const climate = this.climate;
        const badges = this.statusBadges(climate);
        const temperatureReading = this.readSensor("temperature");
        const temperature = temperatureReading?.value;
        const humidity = this.readSensor("humidity")?.value;
        const co2Reading = this.readSensor("co2");
        const co2 = co2Reading?.value;
        const humidityMin = config.humidity_min ?? defaultHumidityMin;
        const humidityMax = config.humidity_max ?? defaultHumidityMax;

        const target = t(hass, "room_card.humidity_target", {
            min: humidityMin,
            max: humidityMax,
        });
        const humidityInRange =
            humidity === undefined || (humidity >= humidityMin && humidity <= humidityMax);
        const humidityStatus =
            humidity === undefined
                ? undefined
                : this.humidityStatus(humidity, humidityMin, humidityMax);
        const humidityTitle = humidityStatus ? `${humidityStatus} · ${target}` : target;
        const co2High = co2 !== undefined && co2 > co2WarnLevel;

        return html`
            <ha-card>
                <div class="head">
                    <div class="title">
                        <h3 class="name">${name}</h3>
                        ${
                            badges.length > 0
                                ? html`<ul
                                      class="badges"
                                      aria-label=${t(hass, "room_card.status", { room: name })}
                                  >
                                      ${badges.map((badge) => this.renderBadge(badge))}
                                  </ul>`
                                : nothing
                        }
                    </div>
                    ${this.renderButtons(name)}
                </div>
                <div class="readings">
                    <div class="values">
                        ${this.renderReading(
                            "temperature",
                            "temperature-reading",
                            html`<span class="visually-hidden"
                                    >${t(hass, "climate_card.temperature")}</span
                                ><span class="temperature"
                                    >${
                                        temperature === undefined
                                            ? "–"
                                            : formatNumber(hass, temperature, {
                                                  minimumFractionDigits: 1,
                                                  maximumFractionDigits: 1,
                                              })
                                    }<span class="temperature-unit"
                                        >&nbsp;<bdi dir="ltr"
                                            >${temperatureReading?.unit ?? "°C"}</bdi
                                        ></span
                                    ></span
                                >`,
                        )}
                        <div class="secondary">
                            ${this.renderReading(
                                "humidity",
                                "",
                                html`<span class="label"
                                        >${t(hass, "room_card.humidity_label")}</span
                                    >
                                    <span
                                        class="value ${humidityInRange ? "" : "out-of-range"}"
                                        title=${humidityTitle}
                                    >
                                        ${
                                            humidity === undefined
                                                ? "–"
                                                : formatPercent(hass, humidity)
                                        }${
                                            humidityStatus && !humidityInRange
                                                ? html`<span class="visually-hidden">
                                                      (${humidityStatus})</span
                                                  >`
                                                : nothing
                                        }
                                    </span>`,
                            )}
                            ${
                                co2 === undefined
                                    ? nothing
                                    : this.renderReading(
                                          "co2",
                                          "",
                                          html`<span class="label"
                                                  >${t(hass, "room_card.co2_label")}</span
                                              >
                                              <span
                                                  class="value ${co2High ? "co2-high" : "co2-ok"}"
                                                  title=${
                                                      co2High
                                                          ? t(hass, "room_card.co2_elevated")
                                                          : nothing
                                                  }
                                              >
                                                  ${formatNumber(hass, co2, {
                                                      maximumFractionDigits: 0,
                                                  })}
                                                  <span class="unit"
                                                      >${co2Reading?.unit ?? "ppm"}</span
                                                  >${
                                                      co2High
                                                          ? html`<span class="visually-hidden">
                                                                (${t(hass, "room_card.co2_elevated")})</span
                                                            >`
                                                          : nothing
                                                  }
                                              </span>`,
                                      )
                            }
                        </div>
                    </div>
                    ${
                        climate?.attributes.preset_modes?.length
                            ? this.renderPreset(climate, name)
                            : nothing
                    }
                </div>
            </ha-card>
            ${this.devices.length > 0 ? this.renderPopup(name) : nothing}
        `;
    }

    static override styles = [
        tokens,
        cardBase,
        css`
            /* The container query creates a stacking context: lift the whole
               card while its menu is open so later cards cannot cover it */
            :host([menu-open]) {
                position: relative;
                z-index: 1;
            }
            ha-card {
                display: flex;
                flex-direction: column;
                gap: 16px;
            }
            p,
            h3 {
                margin: 0;
            }
            button {
                font: inherit;
                cursor: pointer;
            }
            .hint {
                color: var(--hd-muted);
                font-size: 14px;
            }

            /* Header: name, status icons, buttons */
            .head {
                display: flex;
                justify-content: space-between;
                align-items: flex-start;
                gap: 10px;
            }
            .title {
                min-width: 0;
            }
            .name {
                font-size: 17px;
                font-weight: 600;
            }
            .badges {
                list-style: none;
                margin: 8px 0 0;
                padding: 0;
                display: flex;
                flex-wrap: wrap;
                gap: 10px;
            }
            .badges li {
                display: flex;
            }
            /* The radiator opens the thermostat's detail dialog; the icon
               keeps its size, the button shape is 33 px and takes taps on 44 px */
            .badge-button {
                position: relative;
                margin: -8px;
                padding: 8px;
                border: 0;
                border-radius: var(--hd-radius-xs);
                display: flex;
                background: transparent;
                color: inherit;
            }
            .badge-button::before {
                content: "";
                position: absolute;
                inset: -5.5px;
            }
            .heating-heating {
                color: var(--hd-heating);
            }
            .heating-cooling {
                color: var(--hd-cooling);
            }
            .heating-idle {
                color: var(--hd-heating-idle);
            }
            .heating-off {
                color: var(--hd-muted);
            }
            .window-open {
                color: var(--hd-window-open);
            }
            .slash-gap,
            .slash {
                fill: none;
                stroke-linecap: round;
            }
            .slash-gap {
                stroke: var(--hd-card);
                stroke-width: 5;
            }
            .slash {
                stroke: currentColor;
                stroke-width: 2.2;
            }
            .buttons {
                display: flex;
                gap: 8px;
            }
            .round {
                /* Holding the bulb or fan must not open the iOS callout */
                -webkit-touch-callout: none;
                -webkit-user-select: none;
                user-select: none;
                width: 44px;
                height: 44px;
                border-radius: var(--hd-radius-sm);
                display: grid;
                place-items: center;
                padding: 0;
                border: 1px solid var(--hd-border);
                background: var(--hd-surface);
                color: var(--hd-muted);
            }
            .round[aria-disabled="true"] {
                cursor: default;
                opacity: 0.5;
            }
            /* The popup has the page colour, so its close button needs the card colour */
            .popup-head .round {
                background: var(--hd-card);
            }
            .round.light-on {
                border-color: var(--hd-light-on);
                background: var(--hd-light-on);
                color: var(--hd-light-on-text);
            }
            .round.fan-on {
                border-color: var(--hd-fan-on);
                background: var(--hd-fan-on);
                color: var(--hd-fan-on-text);
            }

            /* Readings and preset */
            .readings {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 12px;
            }
            .values {
                display: flex;
                align-items: flex-end;
                flex-wrap: wrap;
                gap: 20px;
            }
            /* A reading with a sensor is a button to its history */
            .reading {
                margin: -6px -8px;
                padding: 6px 8px;
                border: 0;
                border-radius: var(--hd-radius-xs);
                background: transparent;
                color: inherit;
                text-align: start;
            }
            .temperature {
                display: block;
                font-family: var(--hd-font-num);
                font-size: 56px;
                font-weight: 500;
                line-height: 1;
                letter-spacing: -1px;
            }
            .temperature-unit {
                font-size: 20px;
                color: var(--hd-muted);
                letter-spacing: 0;
            }
            .secondary {
                display: flex;
                gap: 18px;
                padding-bottom: 2px;
            }
            .label {
                display: block;
                font-size: 12px;
                color: var(--hd-muted);
            }
            .value {
                display: block;
                margin-top: 2px;
                font-size: 16px;
                font-weight: 600;
            }
            .value.out-of-range {
                text-decoration: underline wavy var(--hd-warn);
                text-underline-offset: 4px;
            }
            .co2-ok {
                color: var(--hd-ok);
            }
            .co2-high {
                color: var(--hd-warn-text);
                /* Not only colour: the same marker as humidity out of range */
                text-decoration: underline wavy var(--hd-warn);
                text-underline-offset: 4px;
            }
            .unit {
                font-size: 12px;
                font-weight: 400;
                color: var(--hd-muted);
            }
            .preset {
                position: relative;
                flex: none;
            }
            .preset-button {
                width: 64px;
                height: 64px;
                border-radius: var(--hd-radius-md);
                display: flex;
                flex-direction: column;
                align-items: center;
                justify-content: center;
                gap: 2px;
                padding: 0 4px;
                border: 1px solid var(--hd-border);
                background: var(--hd-surface);
                color: var(--hd-text);
            }
            .preset-button.open {
                border-color: var(--hd-focus);
            }
            .preset-label {
                max-width: 100%;
                overflow: hidden;
                text-overflow: ellipsis;
                white-space: nowrap;
                font-size: 10px;
                font-weight: 600;
            }
            .menu {
                position: absolute;
                z-index: 5;
                top: calc(100% + 8px);
                inset-inline-end: 0;
                width: 220px;
                box-sizing: border-box;
                padding: 6px;
                display: flex;
                flex-direction: column;
                gap: 2px;
                background: var(--hd-card);
                border: 1px solid var(--hd-menu-border);
                border-radius: var(--hd-radius-md);
                box-shadow: var(--hd-menu-shadow);
            }
            .menu [role="option"] {
                display: flex;
                align-items: center;
                gap: 12px;
                min-height: 44px;
                padding: 0 12px;
                border: 0;
                border-radius: var(--hd-radius-xs);
                background: transparent;
                color: var(--hd-text);
                font-size: 14px;
                text-align: start;
            }
            .menu [aria-selected="true"] {
                background: var(--hd-surface);
                font-weight: 600;
            }
            /* Not only fill and weight: a hovered option must not look selected */
            .menu .check {
                display: flex;
                margin-inline-start: auto;
                color: var(--hd-accent);
            }

            /* Device popup */
            dialog {
                box-sizing: border-box;
                width: min(var(--popup-width), calc(100vw - 32px));
                max-width: none;
                max-height: calc(100dvh - 32px);
                padding: 0;
                border: 1px solid var(--hd-border);
                border-radius: var(--hd-radius);
                background: var(--hd-bg);
                color: var(--hd-text);
                font-family: var(--hd-font);
                box-shadow: var(--hd-menu-shadow);
            }
            dialog::backdrop {
                /* ::backdrop inherits custom properties only in newer browsers */
                background: var(--hd-backdrop, rgba(15, 20, 30, 0.4));
            }
            .popup {
                display: flex;
                flex-direction: column;
                gap: 16px;
                padding: 24px;
            }
            .popup-head {
                display: flex;
                justify-content: space-between;
                align-items: center;
                gap: 12px;
            }
            .popup-head h2 {
                margin: 0;
                font-size: 20px;
                font-weight: 600;
            }

            @media (max-width: 480px) {
                .popup {
                    padding: 16px;
                }
            }

            /* Narrow cards, e.g. on phones */
            @container (max-width: 400px) {
                .temperature {
                    font-size: 42px;
                }
                .preset-button {
                    width: 52px;
                    height: 52px;
                }
                /* Preset names are too long for the small button; the icon
                   stays alone in the middle, the name is in the aria-label */
                .preset-label {
                    display: none;
                }
            }

            /* Hover and pressed states; after the other rules, so they win over the
               background shorthand of filled buttons. Hover only with a real pointer,
               so touch screens keep no stuck hover */
            /* Filled buttons take the overlay from their text colour, as HA's
               ripple does; a light overlay would vanish on the yellow */
            .round.light-on {
                --hd-hover: var(--hd-hover-on-light);
                --hd-press: var(--hd-press-on-light);
            }
            .round.fan-on {
                --hd-hover: var(--hd-hover-on-accent);
                --hd-press: var(--hd-press-on-accent);
            }
            @media (hover: hover) {
                .round:not([aria-disabled="true"]):hover,
                .badge-button:hover,
                button.reading:hover,
                .preset-button:hover,
                .menu [role="option"]:hover {
                    background-image: linear-gradient(var(--hd-hover), var(--hd-hover));
                }
            }
            .round:not([aria-disabled="true"]):active,
            .badge-button:active,
            button.reading:active,
            .preset-button:active,
            .menu [role="option"]:active {
                background-image: linear-gradient(var(--hd-press), var(--hd-press));
            }
            @media (prefers-reduced-motion: no-preference) {
                .round,
                .badge-button,
                button.reading,
                .preset-button {
                    transition: transform 80ms ease-out;
                }
                .round:not([aria-disabled="true"]):active,
                .badge-button:active,
                button.reading:active,
                .preset-button:active {
                    transform: scale(0.97);
                }
            }
        `,
    ];
}

declare global {
    interface HTMLElementTagNameMap {
        "ha-dashboard-room-card": HaDashboardRoomCard;
    }
}
