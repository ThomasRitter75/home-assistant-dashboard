import { css } from "lit";

// Design tokens (light mode). A dark night mode will follow
export const tokens = css`
    :host {
        --hd-bg: #f3f4f6;
        --hd-card: #ffffff;
        --hd-border: #e2e5ea;
        --hd-radius: 20px;
        --hd-surface: #f0f2f5;
        --hd-text: #16191f;
        --hd-muted: #5c6370;
        --hd-light-on: #f5b63c;
        --hd-humidity: #2f6fd6;
        --hd-temp-line: #d9822b;
        --hd-temp-text: #b5651d;
        --hd-target: #1f8a6f;
        --hd-heating: #c2410c;
        --hd-heating-idle: #a9afb8;
        --hd-window-open: #1d4fa8;
        --hd-warn: #d9822b;
        --hd-ok: #1f8a6f;
        --hd-font: "Inter", system-ui, sans-serif;
        --hd-font-num: "Space Grotesk", "Inter", system-ui, sans-serif;
    }
`;
