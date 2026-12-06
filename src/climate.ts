// Rules shared by the room card and the header card, so both read a
// thermostat and a CO₂ sensor the same way

import type { HassEntityState } from "./ha-types";

export type HeatingState = "heating" | "cooling" | "idle" | "off";

/** CO₂ in ppm above which a room counts as stuffy. */
export const co2WarnLevel = 900;

/** Heating state of a thermostat, or undefined if it does not say. */
export function heatingState(climate: HassEntityState): HeatingState | undefined {
    const action = climate.attributes.hvac_action;
    if (climate.state === "off" || action === "off") {
        return "off";
    }
    if (action === "heating" || action === "preheating") {
        return "heating";
    }
    if (action === "cooling") {
        return "cooling";
    }
    return action ? "idle" : undefined;
}
