import { css } from "lit";

// Design tokens (light mode). A dark night mode will follow
export const tokens = css`
    :host {
        --hd-bg: #f3f4f6;
        --hd-card: #ffffff;
        --hd-border: #e2e5ea;
        --hd-border-strong: #c9cfd8;
        --hd-radius: 20px;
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
        --hd-backdrop: rgba(15, 20, 30, 0.4);
        --hd-focus: #2f6fd6;
        --hd-co2-warn: #b45309;
        --hd-menu-shadow: 0 12px 32px rgba(15, 20, 30, 0.16);
        --hd-humidity: #2f6fd6;
        --hd-temp-line: #d9822b;
        --hd-temp-text: #b5651d;
        --hd-target: #1f8a6f;
        --hd-heating: #c2410c;
        --hd-heating-idle: #a9afb8;
        --hd-window-open: #1d4fa8;
        --hd-cooling: #1d4fa8;
        --hd-warn: #d9822b;
        --hd-ok: #187a62;
        --hd-dry-bg: #fdeedd;
        --hd-dry-text: #9a4d00;
        --hd-humid-bg: #e3ecfb;
        --hd-humid-text: #1d4fa8;
        --hd-in-range-bg: #dff3ec;
        --hd-in-range-text: #13694f;
        --hd-font: "Inter", system-ui, sans-serif;
        --hd-font-num: "Space Grotesk", "Inter", system-ui, sans-serif;
    }
`;
