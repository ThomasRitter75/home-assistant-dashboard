// Minimal types for the parts of the Home Assistant frontend we use.
// Kept small on purpose instead of depending on an external type library

export interface HassEntityState {
    entity_id: string;
    state: string;
    attributes: Record<string, any>;
    last_changed: string;
    last_updated: string;
}

export interface HassEntityRegistryEntry {
    entity_id: string;
    device_id?: string | null;
    area_id?: string | null;
    hidden?: boolean;
    entity_category?: string | null;
    /** Integration that provides the entity, e.g. "better_thermostat" */
    platform?: string;
}

export interface HassDeviceRegistryEntry {
    id: string;
    area_id?: string | null;
    name?: string | null;
    /** Name the user gave the device; wins over `name` */
    name_by_user?: string | null;
}

export interface HassAreaRegistryEntry {
    area_id: string;
    name: string;
    icon?: string | null;
    floor_id?: string | null;
}

export interface HomeAssistant {
    states: Record<string, HassEntityState>;
    entities: Record<string, HassEntityRegistryEntry>;
    devices: Record<string, HassDeviceRegistryEntry>;
    areas: Record<string, HassAreaRegistryEntry>;
    language: string;
    /** User profile settings (HA 2023.x+). Preferred over `language`. */
    locale?: {
        language: string;
        number_format?:
            | "language"
            | "system"
            | "comma_decimal"
            | "decimal_comma"
            | "space_comma"
            | "quote_decimal"
            | "none";
        time_format?: "language" | "system" | "12" | "24";
        /** "local" (browser) or "server" (HA's time zone) */
        time_zone?: "local" | "server";
    };
    config?: { time_zone?: string };
    /** Websocket connection; it reconnects by itself and keeps its identity */
    connection?: {
        subscribeMessage<T>(
            callback: (message: T) => void,
            message: { type: string; [key: string]: unknown },
        ): Promise<() => Promise<void>>;
    };
    themes: { darkMode: boolean };
    /** The signed-in user, e.g. for exemptions from a confirmation */
    user?: { id: string; name?: string };
    /** False while the websocket connection is down */
    connected?: boolean;
    /**
     * Translated attribute value, including translations of custom
     * integrations (HA 2023.9+). Not available in the local preview.
     */
    formatEntityAttributeValue?(
        entityState: HassEntityState,
        attribute: string,
        value?: unknown,
    ): string;
    /** Translated state, e.g. a weather condition (HA 2023.12+). */
    formatEntityState?(entityState: HassEntityState, state?: string): string;
    localize?(key: string): string;
    callWS<T>(message: { type: string; [key: string]: unknown }): Promise<T>;
    callService(
        domain: string,
        service: string,
        data?: Record<string, unknown>,
        target?: Record<string, unknown>,
    ): Promise<unknown>;
}

export interface LovelaceCardConfig {
    type: string;
    [key: string]: unknown;
}
