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

// Card picker entries. hass is not available yet, so use the page language
const language = documentLanguage();
window.customCards ??= [];
window.customCards.push({
    type: "ha-dashboard-header-card",
    name: localize(language, "picker.header_card.name"),
    description: localize(language, "picker.header_card.description"),
});
window.customCards.push({
    type: "ha-dashboard-room-card",
    name: localize(language, "picker.room_card.name"),
    description: localize(language, "picker.room_card.description"),
});
window.customCards.push({
    type: "ha-dashboard-climate-card",
    name: localize(language, "picker.climate_card.name"),
    description: localize(language, "picker.climate_card.description"),
});
window.customCards.push({
    type: "ha-dashboard-weather-card",
    name: localize(language, "picker.weather_card.name"),
    description: localize(language, "picker.weather_card.description"),
});
window.customCards.push({
    type: "ha-dashboard-device-list-card",
    name: localize(language, "picker.device_list_card.name"),
    description: localize(language, "picker.device_list_card.description"),
});

console.info(
    `%c HA-DASHBOARD %c ${__VERSION__} `,
    "background:#2f6fd6;color:#fff",
    "background:#f0f2f5;color:#16191f",
);
