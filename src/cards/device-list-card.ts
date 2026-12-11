import { LitElement, css, html, nothing, type PropertyValues } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import type { HomeAssistant } from "../ha-types";
import { areaDevices } from "../areas";
import { cardBase, tokens, applyTheme, enablePressedStates } from "../theme";
import { t } from "../localize/localize";
import { parseColumns, type Columns } from "../editor-helpers";
import "./device-list";
import "./device-list-card-editor";
import type { SpecialAction } from "../special-actions";

// Keys are Home Assistant config options, so they stay snake_case
export interface DeviceListCardConfig {
    type: string;
    area?: string;
    name?: string;
    entities?: string[];
    columns?: Columns;
    /** Special functions on hold, per device */
    special_actions?: SpecialAction[];
}

/**
 * Device list card: the lights and fans of one room under a heading. Meant
 * for a "Lights" view on the phone, one card per room.
 */
@customElement("ha-dashboard-device-list-card")
export class HaDashboardDeviceListCard extends LitElement {
    @property({ attribute: false }) hass?: HomeAssistant;
    @state() private config?: DeviceListCardConfig;

    // Area lookups scan the whole entity registry, so they are cached until the
    // registry or the config changes
    private devicesCache?: {
        entities: HomeAssistant["entities"];
        devices: HomeAssistant["devices"];
        config: DeviceListCardConfig;
        result: string[];
    };

    constructor() {
        super();
        enablePressedStates(this);
    }

    setConfig(config: DeviceListCardConfig): void {
        this.config = config;
    }

    static getConfigElement(): HTMLElement {
        return document.createElement("ha-dashboard-device-list-card-editor");
    }

    /** Starts with the first area that has lights or fans. */
    static getStubConfig(hass: HomeAssistant): DeviceListCardConfig {
        const area = Object.keys(hass.areas ?? {}).find(
            (areaId) => areaDevices(hass, areaId).length > 0,
        );
        return { type: "custom:ha-dashboard-device-list-card", ...(area ? { area } : {}) };
    }

    getCardSize(): number {
        return 1 + this.devices.length;
    }

    // Sections layout from HA 2024.11 on (12 columns)
    getGridOptions() {
        return { columns: 12, min_columns: 6 };
    }

    // Sections layout before HA 2024.11 (4 columns)
    getLayoutOptions() {
        return { grid_columns: 4, grid_min_columns: 2 };
    }

    /** Skips re-rendering when none of the listed devices changed. */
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
        return this.devices.some((entityId) => previous.states[entityId] !== hass.states[entityId]);
    }

    private get devices(): string[] {
        const { config, hass } = this;
        if (!config || !hass) {
            return [];
        }
        if (config.entities?.length) {
            return config.entities;
        }
        const cache = this.devicesCache;
        if (
            cache &&
            cache.entities === hass.entities &&
            cache.devices === hass.devices &&
            cache.config === config
        ) {
            return cache.result;
        }
        const result = config.area ? areaDevices(hass, config.area) : [];
        this.devicesCache = {
            entities: hass.entities,
            devices: hass.devices,
            config,
            result,
        };
        return result;
    }

    protected override render() {
        const { config, hass } = this;
        if (!config || !hass) {
            return nothing;
        }
        if (!config.area && !config.entities?.length) {
            return html`<ha-card>
                <p class="hint">${t(hass, "room_card.choose_area")}</p>
            </ha-card>`;
        }
        const name = config.name ?? (config.area ? hass.areas?.[config.area]?.name : undefined);
        return html`<ha-card>
            ${name ? html`<h3 class="section-title">${name}</h3>` : nothing}
            <ha-dashboard-device-list
                .hass=${hass}
                .entities=${this.devices}
                .columns=${parseColumns(config.columns)}
                .specialActions=${config.special_actions ?? []}
            ></ha-dashboard-device-list>
        </ha-card>`;
    }

    static override styles = [
        tokens,
        cardBase,
        css`
            ha-card {
                display: flex;
                flex-direction: column;
                gap: 12px;
            }
            .hint {
                margin: 0;
                color: var(--hd-muted);
                font-size: 14px;
            }
        `,
    ];
}

declare global {
    interface HTMLElementTagNameMap {
        "ha-dashboard-device-list-card": HaDashboardDeviceListCard;
    }
}
