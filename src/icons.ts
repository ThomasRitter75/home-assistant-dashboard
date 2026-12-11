// SVG path data for the 24 × 24 icons used by the cards

// Filled status icons
export const radiatorIcon =
    "M3.5 6.5a2 2 0 0 1 4 0V17a2 2 0 0 1-4 0zM10 6.5a2 2 0 0 1 4 0V17a2 2 0 0 1-4 0zM16.5 6.5a2 2 0 0 1 4 0V17a2 2 0 0 1-4 0zM1.5 18.5h2v2h-2zM20.5 18.5h2v2h-2z";
export const doorOpenIcon =
    "M5 2h11v20H5zM13 11.5a1.25 1.25 0 1 0 0 2.5a1.25 1.25 0 1 0 0-2.5zM17.5 4H20v16h-2.5z";
export const windowOpenIcon =
    "M4 2h16v20H4zM6.5 4.5v6h4.25v-6zM13.25 4.5v6h4.25v-6zM6.5 13v6.5h4.25V13zM13.25 13v6.5h4.25V13z";

// Filled device icons for the device list
export const bulbIcon =
    "M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.2 1 2V17h6v-.3c0-.8.4-1.5 1-2A7 7 0 0 0 12 2zM9 19h6v1.2a1.8 1.8 0 0 1-1.8 1.8h-2.4A1.8 1.8 0 0 1 9 20.2z";
export const fanFilledIcon =
    "M12 9.5c-.3-4 .6-7.5 3.6-7.5 2.7 0 2.8 4.2-1.3 7.6.4.2.7.5 1 .9 4-.3 7.5.6 7.5 3.6 0 2.7-4.2 2.8-7.6-1.3-.2.4-.5.7-.9 1 .3 4-.6 7.5-3.6 7.5-2.7 0-2.8-4.2 1.3-7.6-.4-.2-.7-.5-1-.9-4 .3-7.5-.6-7.5-3.6 0-2.7 4.2-2.8 7.6 1.3.2-.4.5-.7.9-1zM12 10.6a1.4 1.4 0 1 0 0 2.8 1.4 1.4 0 0 0 0-2.8z";

// Plug for outlet switches; the prongs reach under the body, so no seam shows
export const plugIcon =
    "M8.25 2h2.5v6.5h-2.5zM13.25 2h2.5v6.5h-2.5zM6 7.5h12V11a6 6 0 0 1-4.75 5.87V22h-2.5v-5.13A6 6 0 0 1 6 11z";
// Toggle for other switches and toggle helpers; the knob is cut out (drawn
// the other way round, so the default fill rule leaves a hole)
export const toggleIcon =
    "M9 7h6a5 5 0 0 1 0 10H9A5 5 0 0 1 9 7zM15 9.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5z";

// Outline button icons
export const lightIcon =
    "M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z";
export const fanIcon =
    "M12 10c0-4 1-7 4-7s2 4-2 7M14 12c4 0 7 1 7 4s-4 2-7-2M12 14c0 4-1 7-4 7s-2-4 2-7M10 12c-4 0-7-1-7-4s4-2 7 2M10.4 12a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0-3.2 0";

// Three dots, drawn as round caps of zero-length strokes
export const moreIcon = "M5 12h0M12 12h0M19 12h0";
export const closeIcon = "M6 6l12 12M18 6L6 18";
export const arrowUpIcon = "M12 19V5M6 11l6-6 6 6";
export const arrowDownIcon = "M12 5v14M6 13l6 6 6-6";
export const deleteIcon = "M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3";
export const addIcon = "M12 5v14M5 12h14";
export const checkIcon = "M5 12.5l4.5 4.5L19 7.5";
export const chevronIcon = "M9 6l6 6-6 6";

// Outline icons for special functions on hold: the badge on a device icon and
// the entries of its menu
export const timerIcon = "M12 8v5l3 2M12 21a8 8 0 1 0 0-16a8 8 0 0 0 0 16zM10 2h4";
export const playIcon = "M8 5.5v13l10-6.5z";
export const sliderIcon = "M4 7h10M18 7h2M4 17h4M12 17h8M14 4.5v5M8 14.5v5";
export const linkIcon =
    "M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5";
export const listIcon = "M5 7h14M5 12h14M5 17h9";
export const alertIcon = "M12 6v8M12 18.5v.5";
export const infoIcon = "M12 11v6M12 7.5v.5M12 21a9 9 0 1 0 0-18a9 9 0 0 0 0 18z";

// Outline preset icons, keyed by climate preset mode
export const presetIcons: Record<string, string> = {
    none: "M4 12a8 8 0 1 0 16 0a8 8 0 1 0-16 0M12 12l4-3",
    comfort: "M4 11V8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v3M3 11h18v5H3zM5 16v3M19 16v3",
    home: "M3 11l9-7 9 7M5 10v10h14V10",
    eco: "M5 19c0-8 6-14 15-14 0 9-6 15-14 15M5 19l7-7",
    sleep: "M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z",
    away: "M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10",
    activity: "M3 12h4l3-8 4 16 3-8h4",
    boost: "M12 3c3 4 6 6 6 10a6 6 0 0 1-12 0c0-3 2-4 3-6 1 2 2 3 3 3 0-3-1-5 0-7z",
    off: "M12 3v9M6.3 6.3a8 8 0 1 0 11.4 0",
};
