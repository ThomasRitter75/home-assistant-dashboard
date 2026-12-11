import type { HomeAssistant } from "./ha-types";
import { openMoreInfo } from "./actions";
import { t } from "./localize/localize";
import { linkIcon, playIcon, sliderIcon, timerIcon } from "./icons";

// Keys are Home Assistant config options, so they stay snake_case

/** Home Assistant's own confirmation option of an action. */
export type ActionConfirmation =
    | boolean
    | {
          text?: string;
          confirm_text?: string;
          exemptions?: { user: string }[];
      };

/**
 * An action in Home Assistant's dashboard format, as the `ui_action`
 * selector writes it. Only the kinds the editor offers are run.
 */
export interface HoldActionConfig {
    action: string;
    perform_action?: string;
    /** Older name of `perform_action` */
    service?: string;
    data?: Record<string, unknown>;
    /** Older name of `data` */
    service_data?: Record<string, unknown>;
    target?: Record<string, unknown>;
    navigation_path?: string;
    navigation_replace?: boolean;
    url_path?: string;
    entity?: string;
    confirmation?: ActionConfirmation;
}

/** A special function on one device, run by holding its icon. */
export interface SpecialAction {
    entity?: string;
    name?: string;
    hold_action?: HoldActionConfig;
}

/** Action kinds offered in the editor. */
export const specialActionKinds = ["perform-action", "navigate", "url", "more-info", "toggle"];

/** The special functions of a device that have an action to run. */
export function specialActionsFor(
    actions: SpecialAction[] | undefined,
    entityId: string,
): SpecialAction[] {
    return (actions ?? []).filter(
        (special) =>
            special.entity === entityId &&
            special.hold_action !== undefined &&
            special.hold_action.action !== "none",
    );
}

/** The action Home Assistant runs, from either its current or its older name. */
function performedAction(action: HoldActionConfig): string | undefined {
    return action.perform_action ?? action.service;
}

/** Name of a special function: its own, else one derived from the action. */
export function specialActionName(hass: HomeAssistant | undefined, special: SpecialAction): string {
    if (special.name) {
        return special.name;
    }
    const action = special.hold_action;
    const performed = action ? performedAction(action) : undefined;
    if (performed) {
        const [domain, service] = performed.split(".");
        const translated = hass?.localize?.(`component.${domain}.services.${service}.name`);
        return translated || performed;
    }
    if (action?.action === "navigate" && action.navigation_path) {
        return action.navigation_path;
    }
    if (action?.action === "url" && action.url_path) {
        return action.url_path;
    }
    if (action?.action === "toggle") {
        return t(hass, "special_actions.toggle");
    }
    return t(hass, "actions.show_details");
}

/** Icon for the badge and the menu: what kind of thing the action does. */
export function specialActionIcon(special: SpecialAction): string {
    const action = special.hold_action;
    if (action?.action === "navigate" || action?.action === "url") {
        return linkIcon;
    }
    const performed = action ? (performedAction(action) ?? "") : "";
    if (performed.startsWith("timer.")) {
        return timerIcon;
    }
    const service = performed.split(".")[1] ?? "";
    if (service.startsWith("set_") || service.startsWith("select_")) {
        return sliderIcon;
    }
    return playIcon;
}

/**
 * The question to ask before running, or undefined to run at once. Users
 * on the exemption list are not asked, as in Home Assistant.
 */
export function confirmationText(
    hass: HomeAssistant | undefined,
    special: SpecialAction,
): string | undefined {
    const confirmation = special.hold_action?.confirmation;
    if (!confirmation) {
        return undefined;
    }
    if (confirmation !== true) {
        const userId = hass?.user?.id;
        if (userId && confirmation.exemptions?.some((exemption) => exemption.user === userId)) {
            return undefined;
        }
        if (confirmation.text) {
            return confirmation.text;
        }
    }
    return t(hass, "special_actions.confirm", { name: specialActionName(hass, special) });
}

/** Asks the Companion app for a vibration; browsers ignore it. */
export function haptic(node: HTMLElement, type: "light" | "success" | "failure"): void {
    node.dispatchEvent(new CustomEvent("haptic", { bubbles: true, composed: true, detail: type }));
}

/**
 * Runs a special function. Resolves once Home Assistant accepted it and
 * rejects when it failed, so the card can say which.
 */
export async function runSpecialAction(
    node: HTMLElement,
    hass: HomeAssistant,
    special: SpecialAction,
): Promise<void> {
    const action = special.hold_action;
    if (!action) {
        throw new Error("No action");
    }
    switch (action.action) {
        case "perform-action":
        case "call-service": {
            const performed = performedAction(action);
            if (!performed?.includes(".")) {
                throw new Error("No action to perform");
            }
            const [domain, service] = performed.split(".");
            await hass.callService(
                domain,
                service,
                action.data ?? action.service_data ?? {},
                action.target,
            );
            return;
        }
        case "toggle": {
            const entityId = action.entity ?? special.entity;
            if (!entityId) {
                throw new Error("No entity to toggle");
            }
            await hass.callService("homeassistant", "toggle", { entity_id: entityId });
            return;
        }
        case "navigate": {
            if (!action.navigation_path) {
                throw new Error("No navigation path");
            }
            const method = action.navigation_replace ? "replaceState" : "pushState";
            history[method](null, "", action.navigation_path);
            window.dispatchEvent(
                new CustomEvent("location-changed", {
                    detail: { replace: action.navigation_replace === true },
                }),
            );
            return;
        }
        case "url": {
            if (!action.url_path) {
                throw new Error("No URL");
            }
            window.open(action.url_path);
            return;
        }
        case "more-info": {
            const entityId = action.entity ?? special.entity;
            if (!entityId) {
                throw new Error("No entity for details");
            }
            openMoreInfo(node, entityId);
            return;
        }
        default:
            throw new Error(`Unsupported action: ${action.action}`);
    }
}

/** Whether a finished action deserves a visible confirmation in the tile. */
export function showsFeedback(special: SpecialAction): boolean {
    const kind = special.hold_action?.action;
    return kind === "perform-action" || kind === "call-service" || kind === "toggle";
}
