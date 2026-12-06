import type { HomeAssistant } from "./ha-types";
import { t } from "./localize/localize";

// Keys are Home Assistant config options, so they stay snake_case
export interface ClimatePlace {
    name?: string;
    temperature?: string;
    humidity?: string;
    humidity_min?: number;
    humidity_max?: number;
    /** Show the humidity target range; off e.g. for outside. Default on */
    target?: boolean;
}

export interface ClimateCardConfig {
    type: string;
    title?: string;
    places?: ClimatePlace[];
}

/** Name of a place: configured, or the friendly name of its humidity sensor. */
export function placeName(
    hass: HomeAssistant | undefined,
    place: ClimatePlace,
    index: number,
): string {
    const entityId = place.humidity ?? place.temperature;
    return (
        place.name ??
        (entityId ? hass?.states[entityId]?.attributes.friendly_name : undefined) ??
        t(hass, "climate_card.place_number", { number: index + 1 })
    );
}
