import type { HomeAssistant } from "./ha-types";
import { t } from "./localize/localize";

/** One field of a Home Assistant <ha-form> schema. */
export interface SchemaItem {
    name: string;
    selector: Record<string, unknown>;
}

/** Column choice: a fixed number of columns, or as many as fit. */
export type Columns = 1 | 2 | 3 | "auto";

/** Reads a columns option, which the select field stores as a string. */
export function parseColumns(value: unknown): Columns {
    const number = Number(value);
    return number === 1 || number === 2 || number === 3 ? number : "auto";
}

/** Select field for 1, 2, 3 or automatic columns. */
export function columnsField(hass: HomeAssistant | undefined, name: string): SchemaItem {
    return {
        name,
        selector: {
            select: {
                mode: "dropdown",
                options: [
                    { value: "auto", label: t(hass, "editor.columns_auto") },
                    { value: "1", label: "1" },
                    { value: "2", label: "2" },
                    { value: "3", label: "3" },
                ],
            },
        },
    };
}

/** Drops empty values so that cleared fields fall back to automatic detection. */
export function cleanConfig<Config extends object>(config: Config): Config {
    const entries = Object.entries(config).filter(
        ([, value]) =>
            value !== undefined &&
            value !== null &&
            value !== "" &&
            !(Array.isArray(value) && value.length === 0),
    );
    return Object.fromEntries(entries) as Config;
}

/** Tells Home Assistant's card editor about a changed config. */
export function fireConfigChanged(element: HTMLElement, config: object): void {
    element.dispatchEvent(
        new CustomEvent("config-changed", {
            detail: { config },
            bubbles: true,
            composed: true,
        }),
    );
}

/**
 * <ha-form> is loaded lazily by Home Assistant. Asking a built-in card for its
 * editor makes HA load it, a common pattern for custom card editors.
 */
export async function loadHaForm(): Promise<void> {
    if (customElements.get("ha-form")) {
        return;
    }
    const helpers = await (window as any).loadCardHelpers?.();
    const card = helpers?.createCardElement?.({ type: "entities", entities: [] });
    await card?.constructor?.getConfigElement?.();
}
