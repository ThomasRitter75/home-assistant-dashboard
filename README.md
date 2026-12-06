# HomeAssistant Dashboard

Cards for Home Assistant: room cards with temperature, humidity, CO₂, heating status, thermostat presets and buttons for lights and fan. Climate history, weather and a device list will follow. Add them to any dashboard with the visual editor, no YAML needed. They work on phones as well as large screens.

> Early development version. Included so far: the room card.

## Installation via HACS

[![Open your Home Assistant instance and open this repository in HACS.](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=ThomasRitter75&repository=home-assistant-dashboard&category=plugin)

Or manually:

1. HACS → ⋮ → **Custom repositories**
2. Add `https://github.com/ThomasRitter75/home-assistant-dashboard` with type **Dashboard**
3. Download "HomeAssistant Dashboard". HACS registers the resource for you.
4. Reload the browser.

## Room card

Shows per room:

- **Status icons** below the name: heating (orange = heating, grey = idle, crossed out = off) and an open window. Built for [Better Thermostat](https://github.com/KartoffelToby/better_thermostat), works with any climate entity.
- **Buttons** for the lights of the room (on/off only, so [Adaptive Lighting](https://github.com/basnijholt/adaptive-lighting) keeps control of brightness and colour) and for a fan, if there is one.
- **Temperature, humidity and CO₂.** CO₂ above 900 ppm turns orange, humidity outside the target range is underlined.
- **Preset button** with the thermostat's presets plus "Off".

Add it like any built-in card. The _Sections_ dashboard layout works well: it shows several columns on large screens and stacks the cards on phones.

To add a card: _Edit dashboard → Add card → "Home: Room card"_. Everything is set in the visual editor, no YAML needed.

- **Area:** pre-filled with the first area that has climate sensors.
- **Sensors:** leave them empty and the card picks the area's temperature, humidity and CO₂ sensor on its own (the editor shows which one). If a room has several sensors of a kind, choose the one you want.
- **Humidity target:** minimum and maximum in %, default 40–60.
- **Thermostat, lights, fan:** taken from the area unless you pick them. Lights: all lights of the area by default.
- **Window contact:** by default the one Better Thermostat reports. Pick a window sensor to use that instead.

The same options in YAML, if you prefer:

```yaml
type: custom:ha-dashboard-room-card
area: living_room
humidity: sensor.living_room_humidity # optional, otherwise automatic
humidity_min: 40
humidity_max: 60
```

| Option                           | Meaning                                                    |
| -------------------------------- | ---------------------------------------------------------- |
| `area`                           | Area whose sensors are picked automatically                |
| `name`                           | Display name (default: the area's name)                    |
| `temperature`, `humidity`, `co2` | Use a specific sensor instead of the automatic choice      |
| `humidity_min`, `humidity_max`   | Target humidity range in %, default 40–60                  |
| `climate`                        | Thermostat (climate entity) for heating status and presets |
| `lights`                         | List of lights for the light button                        |
| `fan`                            | Fan entity for the fan button                              |
| `window`                         | Window or door sensor for the window icon                  |

## Languages

The cards follow the language and number format set in your Home Assistant user profile. 30 languages are included:

Arabic, Bulgarian, Chinese (Simplified), Chinese (Traditional), Czech, Danish, Dutch, English, Finnish, French, German, Greek, Hindi, Hungarian, Indonesian, Italian, Japanese, Korean, Norwegian Bokmål, Polish, Portuguese, Portuguese (Brazil), Romanian, Russian, Slovak, Spanish, Swedish, Turkish, Ukrainian, Vietnamese.

Unknown languages fall back to English. Corrections are welcome.

### Adding or fixing a translation

1. Copy `src/localize/languages/en.json` to `<code>.json`, using the language code Home Assistant uses (for example `pt-BR` or `zh-Hant`).
2. Translate the values and keep placeholders such as `{min}` unchanged.
3. Register the file in `src/localize/languages.ts`.
4. Run `npm run check:i18n`. It reports missing keys, unknown keys and changed placeholders.

## Development

```bash
npm install
npm run build        # checks translations, then writes dist/ha-dashboard.js
npm run typecheck
npm run check:i18n
npm run format       # Prettier, 4-space indentation
```

Code follows the [MDN JavaScript code style guide](https://developer.mozilla.org/en-US/docs/MDN/Writing_guidelines/Code_style_guide/JavaScript). Formatting is handled by Prettier, and CI checks it.

Preview without Home Assistant: run `npm run dev`, serve the project folder with any static web server and open `dev/index.html`. The page uses test data and has a language switcher.

To copy a test build straight into Home Assistant, set `HA_WWW_DIR` (mounted Samba share) or `HA_SSH` in `.env`, then run `npm run deploy`. Do not load `/local/ha-dashboard-dev/ha-dashboard.js` together with the HACS version.

## Release

Publish a GitHub release with a tag `vX.Y.Z`. The workflow builds the bundle and attaches `ha-dashboard.js`, and HACS then offers the update.

## License

MIT. The bundle includes [Lit](https://lit.dev) (BSD-3-Clause), whose license notice is kept in the built file.
