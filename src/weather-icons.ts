// Outline icons (24 × 24, drawn with a stroke) for the weather conditions
// Home Assistant reports. Own drawings in the style of the design

const cloud = "M7 18h10a4 4 0 0 0 .6-8 6 6 0 0 0-11.4 1.5A3.3 3.3 0 0 0 7 18z";
// The same cloud moved up, to make room for rain, snow or a bolt below it
const highCloud = "M7 14h10a4 4 0 0 0 .6-8 6 6 0 0 0-11.4 1.5A3.3 3.3 0 0 0 7 14z";
const sun =
    "M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4";
const moon = "M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z";
const wind = "M3 8h11a3 3 0 1 0-3-3M3 12h16a3 3 0 1 1-3 3M3 16h8";

/** A small snow cross centred on (x, y). */
const flake = (x: number, y: number) => `M${x} ${y - 1.5}v3M${x - 1.5} ${y}h3`;
/** A hail stone: a small circle of radius 1 centred on (x, y). */
const stone = (x: number, y: number) => `M${x - 1} ${y}a1 1 0 1 0 2 0a1 1 0 1 0-2 0`;

/** Path data per condition; unknown conditions get the cloud. */
export const weatherIcons: Record<string, string> = {
    "clear-night": moon,
    cloudy: cloud,
    exceptional: "M12 3l9.5 17h-19zM12 10v4M12 17h0",
    fog: `${highCloud}M5 18h14M7 21h10`,
    hail: `${highCloud}${stone(8, 18)}${stone(12, 18)}${stone(16, 18)}${stone(10, 21.5)}${stone(14, 21.5)}`,
    lightning: `${highCloud}M13 15l-3 4h4l-2 4`,
    "lightning-rainy": `${highCloud}M12.5 15l-2.5 3.5h3.5l-2 3.5M7.5 17l-1 3M17 17l-1 3`,
    partlycloudy:
        "M8 21h9a3.5 3.5 0 0 0 .5-7 5 5 0 0 0-9.5 1.3A2.9 2.9 0 0 0 8 21zM9 3v1.5M4.2 5.2l1 1M3 10h1.5M13.8 5.2l-1 1M6.3 12.2a3.5 3.5 0 1 1 6.2-3.2",
    pouring: `${highCloud}M7 17l-1.5 4M10.5 17l-1.5 4M14 17l-1.5 4M17.5 17l-1.5 4`,
    rainy: `${highCloud}M8 17l-1 3M12 17l-1 3M16 17l-1 3`,
    snowy: `${highCloud}${flake(8, 18)}${flake(16, 18)}${flake(12, 20.5)}`,
    "snowy-rainy": `${highCloud}M8 17l-1 3M16 17l-1 3${flake(12, 19.5)}`,
    sunny: sun,
    windy: wind,
    // Windy with clouds: wind lines under the high cloud
    "windy-variant": `${highCloud}M4 17h11a2 2 0 1 0-2-2M6 20.5h8`,
};

export function weatherIcon(condition: string | undefined): string {
    return condition && Object.hasOwn(weatherIcons, condition) ? weatherIcons[condition] : cloud;
}
