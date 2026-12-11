import { css } from "lit";

// Design tokens: light mode, and night mode on the [hd-dark] host attribute
export const tokens = css`
    :host {
        /* Native controls (sliders, scrollbars) follow the card's mode */
        color-scheme: light;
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
        --hd-fan-icon: #1d4fa8;
        /* Accent for sliders, the check mark and the selected swatch; the same in the night */
        --hd-accent: #2f6fd6;
        --hd-swatch-border: rgba(0, 0, 0, 0.12);
        --hd-backdrop: rgba(15, 20, 30, 0.4);
        --hd-focus: #2f6fd6;
        /* Overlays for hover and pressed buttons, laid over the fill as a
           background-image so filled buttons keep their colour */
        --hd-hover: rgba(22, 25, 31, 0.08);
        --hd-press: rgba(22, 25, 31, 0.12);
        /* On the yellow light fill (from its dark text) and on blue accent
           fills (from their white text); the same in the night */
        --hd-hover-on-light: rgba(26, 20, 4, 0.08);
        --hd-press-on-light: rgba(26, 20, 4, 0.14);
        --hd-hover-on-accent: rgba(255, 255, 255, 0.12);
        --hd-press-on-accent: rgba(255, 255, 255, 0.2);
        /* Warnings in text, e.g. elevated CO₂ or a missing entity */
        --hd-warn-text: #b45309;
        --hd-menu-shadow: 0 12px 32px rgba(15, 20, 30, 0.16);
        --hd-menu-border: #e2e5ea;
        --hd-humidity: #2f6fd6;
        /* Temperature, the same red in the climate and the weather card */
        --hd-temp-line: #d9534a;
        --hd-temp-text: #c0392b;
        /* Greens by role: target band in charts, text on white, text on the badge */
        --hd-target: #1f8a6f;
        --hd-heating: #c2410c;
        --hd-heating-idle: #a9afb8;
        --hd-window-open: #1d4fa8;
        /* Rain intensity in the meteogram: darker means more */
        --hd-meteo-rain-light: #9dbcf0;
        --hd-meteo-rain-moderate: #4a7fd8;
        --hd-meteo-rain-heavy: #1d3d94;
        --hd-cooling: #1d4fa8;
        /* Warning marks: values outside their range, the CO₂ chip's dot */
        --hd-warn: #c87421;
        --hd-ok: #187a62;
        --hd-dry-bg: #fdeedd;
        --hd-dry-text: #9a4d00;
        --hd-humid-bg: #e3ecfb;
        --hd-humid-text: #1d4fa8;
        --hd-in-range-bg: #dff3ec;
        --hd-in-range-text: #13694f;
        /* Timers in the header: time left, the empty ring, paused */
        --hd-timer: #2f6fd6;
        --hd-timer-track: #e2e5ea;
        --hd-timer-paused: #a9afb8;
        --hd-font: "HD Inter", system-ui, sans-serif;
        --hd-font-num: "HD Space Grotesk", "HD Inter", system-ui, sans-serif;
    }

    /* Night mode: follows Home Assistant's dark mode (see applyTheme). Base
       colours from the design's "nacht" branch; the accents are lighter
       variants with at least 4.5 : 1 for text and 3 : 1 for graphics */
    :host([hd-dark]) {
        color-scheme: dark;
        --hd-bg: #0f1115;
        --hd-card: #181b21;
        --hd-border: #262a33;
        --hd-border-strong: #3a3f49;
        --hd-surface: #111317;
        --hd-text: #e8eaed;
        --hd-muted: #9aa0aa;
        --hd-fan-icon-bg: #1c2a44;
        --hd-fan-icon: #6b9bf0;
        --hd-swatch-border: rgba(255, 255, 255, 0.18);
        --hd-backdrop: rgba(0, 0, 0, 0.6);
        --hd-focus: #6b9bf0;
        --hd-hover: rgba(255, 255, 255, 0.08);
        --hd-press: rgba(255, 255, 255, 0.12);
        --hd-warn-text: #f0a050;
        --hd-menu-shadow: 0 12px 32px rgba(0, 0, 0, 0.5);
        /* Stronger than the card border: the menu may lie over another card */
        --hd-menu-border: #3a3f49;
        --hd-humidity: #5b8fe0;
        --hd-temp-line: #f07068;
        --hd-temp-text: #f07068;
        --hd-target: #2fae8c;
        --hd-heating: #f0703a;
        /* Idle stays deliberately quiet: on dark that means darker */
        --hd-heating-idle: #6b7280;
        /* The blues of window, cooling, fan icon and focus are one value on purpose */
        --hd-window-open: #6b9bf0;
        /* On dark, more rain is lighter */
        --hd-meteo-rain-light: #3b5a8f;
        --hd-meteo-rain-moderate: #6f9fee;
        --hd-meteo-rain-heavy: #c4dbff;
        --hd-cooling: #6b9bf0;
        /* The same orange as the warning text: amber would match the lights dot */
        --hd-warn: #f0a050;
        --hd-ok: #3cc49c;
        --hd-dry-bg: #3a2a17;
        --hd-dry-text: #f5b26b;
        --hd-humid-bg: #1c2a44;
        --hd-humid-text: #8db4f5;
        --hd-in-range-bg: #15342b;
        --hd-in-range-text: #6fd4b0;
        --hd-timer: #6b9bf0;
        --hd-timer-track: #3a3f49;
        --hd-timer-paused: #6b7280;
    }
`;

/**
 * Switches an element to the night colours while Home Assistant is in dark
 * mode (theme setting or the app's system setting). Cheap, so cards call it
 * on every update, before deciding whether to re-render.
 */
export function applyTheme(
    element: HTMLElement,
    hass: { themes?: { darkMode?: boolean } } | undefined,
): void {
    element.toggleAttribute("hd-dark", hass?.themes?.darkMode === true);
}

/**
 * Lets iOS show the pressed (:active) state of the card's buttons: WebKit
 * applies :active only below an element with a touch listener. Call once in
 * the card's constructor.
 */
export function enablePressedStates(element: HTMLElement): void {
    element.addEventListener("touchstart", () => {}, { passive: true });
}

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
    /* Pressed states replace the grey flash of mobile browsers */
    button {
        -webkit-tap-highlight-color: transparent;
    }
    @container (max-width: 400px) {
        ha-card {
            padding: var(--hd-pad-compact);
        }
    }
`;
