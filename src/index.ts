import { registerFonts } from "./fonts";
import "./cards/header-card";
import "./cards/room-card";
import "./cards/device-list-card";
import "./cards/climate-card";
import "./cards/weather-card";
import { documentLanguage, localize } from "./localize/localize";

declare const __VERSION__: string;

interface CustomCardEntry {
    type: string;
    name: string;
    description?: string;
    preview?: boolean;
}

declare global {
    interface Window {
        customCards?: CustomCardEntry[];
    }
}

registerFonts();

// Card picker entries. hass is not available yet, so use the page language.
// HA shows no pictures there; with preview it renders each card live from
// its getStubConfig() instead
const language = documentLanguage();
window.customCards ??= [];
for (const card of ["header", "room", "climate", "weather", "device_list"] as const) {
    window.customCards.push({
        type: `ha-dashboard-${card.replace("_", "-")}-card`,
        name: localize(language, `picker.${card}_card.name`),
        description: localize(language, `picker.${card}_card.description`),
        preview: true,
    });
}

console.info(
    `%c HA-DASHBOARD %c ${__VERSION__} `,
    "background:#2f6fd6;color:#fff",
    "background:#f0f2f5;color:#16191f",
);
