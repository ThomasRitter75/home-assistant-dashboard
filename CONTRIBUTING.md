# Contributing

Thank you for helping. This file covers translations, building the cards, the preview page and releases. For how to install and use the cards, see the [README](README.md).

Please open an [issue](https://github.com/ThomasRitter75/home-assistant-dashboard/issues) before larger changes. The cards are opinionated (see [About these cards](README.md#about-these-cards)), so not every feature will fit.

## Adding or fixing a translation

The texts live in `src/localize/languages/`, one JSON file per language. English (`en.json`) is the reference.

1. Copy `src/localize/languages/en.json` to `<code>.json`. Use the language code Home Assistant uses, for example `pt-BR` or `zh-Hant`.
2. Translate the values. Keep placeholders such as `{min}` unchanged.
3. Keys ending in `_one`, `_other` and so on are plural forms. Give every form your language uses; `npm run check:i18n` lists the missing ones. Languages without plural forms, such as Japanese, only need `_other`.
4. Register the file in `src/localize/languages.ts`.
5. Run `npm run check:i18n`. It reports missing keys, unknown keys and changed placeholders.

To fix an existing translation, edit its file and run step 5.

Add new texts next to the texts of the same card, not at the end of the file. Branches that both add texts would otherwise conflict in every language file. For merging such branches, `scripts/merge-i18n.mjs` is a Git merge driver that merges the files key by key; its header explains the one-time setup.

## Building

You need Node.js 18 or newer.

```bash
npm install
npm run build        # checks translations, then writes dist/ha-dashboard.js
npm run typecheck
npm run check:i18n
npm run format       # Prettier, 4-space indentation
```

Code follows the [MDN JavaScript code style guide](https://developer.mozilla.org/en-US/docs/MDN/Writing_guidelines/Code_style_guide/JavaScript). Prettier handles formatting, and CI checks it (`npm run format:check`).

## Preview without Home Assistant

1. Run `npm run dev`. It rebuilds on every change.
2. Serve the project folder with any static web server.
3. Open `dev/index.html`. The page uses test data and has a language switcher.

## Testing in your own Home Assistant

`npm run deploy` builds the cards and copies the bundle, the font files and their license to `/config/www/ha-dashboard-dev/` in Home Assistant. Set one of these in `.env` first:

- `HA_WWW_DIR`: path to the mounted `config/www` folder, for example over the Samba share.
- `HA_SSH`: SSH target such as `root@homeassistant.local`, for the SSH add-on with key-based login.

Then add `/local/ha-dashboard-dev/ha-dashboard.js` as a **JavaScript module** resource. Do not load it together with the HACS version: both register the same cards.

## Fonts

The fonts come from the Fontsource packages in `package.json` and are copied next to the bundle at build time. Fontsource's Inter files lack the subscript digits (the 2 in "CO₂"). `scripts/subset-inter-subscript.py` cuts them from the official [Inter 4.1 release](https://github.com/rsms/inter/releases/tag/v4.1) into `fonts/inter-subscript-wght-normal.woff2`, which is checked in. You only need to run it again when the Inter version changes. It needs fontTools and brotli and takes `InterVariable.ttf` from the Inter release of the same version as Fontsource's Inter:

```bash
python3 -I scripts/subset-inter-subscript.py path/to/InterVariable.ttf
```

## Screenshots

The README images in `docs/images/` are rendered from the test data, so they show no real names. After a change that is visible on a card, build and render them again, then check the images before committing:

```bash
npm run build
scripts/screenshots.sh
```

The script serves the project on `127.0.0.1:5199` (`SCREENSHOT_PORT` to change it), opens `dev/screenshot.html` once per image in headless Chromium (`CHROMIUM` for another binary) at twice the size, and trims the empty page below the cards. It needs Python 3 with Pillow; `optipng` is used when installed.

## Releasing

Publish a GitHub release with a tag `vX.Y.Z`. The release workflow builds the bundle and attaches `ha-dashboard.js`, the font files and their license. HACS then offers the update.
