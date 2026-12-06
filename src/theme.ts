import { css } from "lit";

// Design tokens (light mode). A dark night mode will follow
export const tokens = css`
    :host {
        --hd-bg: #f3f4f6;
        --hd-card: #ffffff;
        --hd-border: #e2e5ea;
        --hd-border-strong: #c9cfd8;
        --hd-radius: 20px;
        --hd-radius-md: 16px;
        --hd-radius-sm: 12px;
        --hd-radius-xs: 10px;
        --hd-pad: 22px;
        --hd-pad-compact: 16px;
        --hd-surface: #f0f2f5;
        --hd-text: #16191f;
        --hd-muted: #5c6370;
        --hd-light-on: #f5b63c;
        --hd-light-on-text: #1a1404;
        --hd-fan-on: #2f6fd6;
        --hd-fan-on-text: #ffffff;
        --hd-light-icon-on: #3b2a07;
        --hd-fan-icon-bg: #dbe7fb;
        --hd-switch-off: #c9ced6;
        --hd-switch-knob: #ffffff;
        --hd-switch-knob-shadow: 0 1px 3px rgba(0, 0, 0, 0.25);
        --hd-swatch-border: rgba(0, 0, 0, 0.12);
        --hd-backdrop: rgba(15, 20, 30, 0.4);
        --hd-focus: #2f6fd6;
        --hd-co2-warn: #b45309;
        /* Dot of the CO₂ chip in the header */
        --hd-co2-dot: #e08a2e;
        /* Dot of the idle heating chip in the header (green, as in the design) */
        --hd-heating-idle-dot: #1f8a6f;
        /* General warnings in text, e.g. a missing entity */
        --hd-warn-text: #b45309;
        --hd-menu-shadow: 0 12px 32px rgba(15, 20, 30, 0.16);
        --hd-humidity: #2f6fd6;
        --hd-temp-line: #bd6b1e;
        --hd-temp-text: #a65a17;
        /* Greens by role: target band in charts, text on white, text on the badge */
        --hd-target: #1f8a6f;
        --hd-heating: #c2410c;
        --hd-heating-idle: #a9afb8;
        --hd-window-open: #1d4fa8;
        --hd-meteo-temperature: #d9534a;
        --hd-meteo-precipitation: #5b8fe0;
        --hd-meteo-precipitation-opacity: 0.55;
        --hd-cooling: #1d4fa8;
        /* Marker for values outside their range; not the temperature colour */
        --hd-warn: #d9822b;
        --hd-ok: #187a62;
        --hd-dry-bg: #fdeedd;
        --hd-dry-text: #9a4d00;
        --hd-humid-bg: #e3ecfb;
        --hd-humid-text: #1d4fa8;
        --hd-in-range-bg: #dff3ec;
        --hd-in-range-text: #13694f;
        --hd-font: "HD Inter", system-ui, sans-serif;
        --hd-font-num: "HD Space Grotesk", "HD Inter", system-ui, sans-serif;
    }
`;

/**
 * Shared card frame. Cards switch to the compact layout at a card width of
 * 400px; keep that number the same in every card's @container query.
 */
export const cardBase = css`
    :host {
        display: block;
        container-type: inline-size;
    }
    ha-card {
        box-sizing: border-box;
        padding: var(--hd-pad);
        background: var(--hd-card);
        border: 1px solid var(--hd-border);
        border-radius: var(--hd-radius);
        box-shadow: none;
        color: var(--hd-text);
        font-family: var(--hd-font);
    }
    .visually-hidden {
        position: absolute;
        width: 1px;
        height: 1px;
        overflow: hidden;
        clip-path: inset(50%);
        white-space: nowrap;
    }
    .section-title {
        margin: 0;
        font-size: 13px;
        font-weight: 600;
        letter-spacing: 0.09em;
        text-transform: uppercase;
        color: var(--hd-muted);
    }
    button:focus-visible {
        outline: 2px solid var(--hd-focus);
        outline-offset: 2px;
    }
    @container (max-width: 400px) {
        ha-card {
            padding: var(--hd-pad-compact);
        }
    }
`;
