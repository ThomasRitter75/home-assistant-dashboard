# HomeAssistant Dashboard

Cards for Home Assistant: room cards with temperature, humidity, CO₂, heating status, thermostat presets and buttons for lights and fan, a climate card with the last 24 hours of humidity and temperature, and a device list for lights and fans. Weather will follow. Add them to any dashboard with the visual editor, no YAML needed. They work on phones as well as large screens.

> Early development version. Included so far: the room card, the climate card and the device list card.

## About this project

I designed these cards for my own home and the way I use Home Assistant. They are highly opinionated: the layout, the colours and what each card shows follow my own needs, for example humidity always comes first, and the heating parts are built around [Better Thermostat](https://github.com/KartoffelToby/better_thermostat).

Anyone who finds them useful is welcome to use them. They are not meant to cover every setup or use case, though, and there are few options to change how they look or behave. If something does not fit your home, a more general card is probably the better choice.

## Installation via HACS

[![Open your Home Assistant instance and open this repository in HACS.](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=ThomasRitter75&repository=home-assistant-dashboard&category=plugin)

Or manually:

1. HACS → ⋮ → **Custom repositories**
2. Add `https://github.com/ThomasRitter75/home-assistant-dashboard` with type **Dashboard**
3. Download "HomeAssistant Dashboard". HACS registers the resource for you.
4. Reload the browser.

The cards bring their own fonts (Inter and Space Grotesk). They come with every release. If you install from a branch instead of a release, or copy only `ha-dashboard.js` by hand, the cards use the system font.

When you add the resource by hand (Settings → Dashboards → ⋮ → Resources), choose the type **JavaScript module**. As a plain "JavaScript" resource the cards do not load.

## Header card

The top of the dashboard: date and time, a title and status chips for the whole home. It sits on the page background without a card frame.

- **Date and time:** long on wide screens ("Sunday, December 6 · 01:18"), short on phones. The time follows your Home Assistant time format and updates every minute.
- **Status chips**, the most important first:
    - **CO₂:** rooms whose CO₂ sensor is above the threshold (default 900 ppm).
    - **Heating:** rooms whose thermostat is heating; otherwise "Heating idle" or "Heating off". One thermostat per area, Better Thermostat preferred, as in the room card.
    - **Lights:** how many lights are on. Light groups count as their lamps, so a group never counts twice. Hidden entities and entity categories (config, diagnostic) are left out.

On phones only the first chip is shown. A chip without anything to report is not shown at all.

Groups from ZHA or Zigbee2MQTT carry no marker Home Assistant exposes; if such a group is counted as an extra light, add it under _Ignore these entities_.

Add it with _Edit dashboard → Add card → "Home: Header"_. In a sections dashboard, make its section span the full width (Home Assistant 2024.10 and newer) so the header runs across the page.

| Option             | Meaning                                                          |
| ------------------ | ---------------------------------------------------------------- |
| `title`            | Title (default: "Home" in your language)                         |
| `show_date`        | Show the date (default `true`)                                   |
| `show_clock`       | Show the time (default `true`)                                   |
| `chips`            | Which chips may appear: `lights`, `heating`, `co2` (default all) |
| `co2_threshold`    | CO₂ in ppm from which a room counts as elevated (default 900)    |
| `exclude_entities` | Entities to leave out, e.g. a light group                        |
| `exclude_areas`    | Areas to leave out completely                                    |

```yaml
type: custom:ha-dashboard-header-card
chips: [co2, heating]
```

## Room card

Shows per room:

- **Status icons** below the name: heating (orange = heating, grey = idle, blue = cooling, crossed out = off), an open window and an open door. Built for [Better Thermostat](https://github.com/KartoffelToby/better_thermostat), works with any climate entity.
- **Buttons** for the lights of the room (on/off only, so [Adaptive Lighting](https://github.com/basnijholt/adaptive-lighting) keeps control of brightness and colour) and for a fan, if there is one.
- **Temperature, humidity and CO₂.** CO₂ above 900 ppm turns orange, humidity outside the target range is underlined.
- **Preset button** with the thermostat's presets plus "Off".
- **Three dots** open a popup with the room's [device list](#device-list-card). Set the number of columns in the editor: 1, 2, 3 or automatic.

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
| `popup_columns`                  | Columns in the device popup: 1, 2 or 3 (default automatic) |

## Climate card

Humidity and temperature of several places over the last 24 hours, for example the rooms and outside. Pick a place with the buttons at the top.

- **Current values:** humidity large, temperature smaller, and whether the humidity is too dry, too humid or in the target range.
- **Chart of the last 24 hours:** humidity as a blue area (right axis, 0–100 %), temperature as a line (left axis, scaled to the values), the humidity target range as a green band. Gaps where a sensor was unavailable stay empty.
- **Key figures:** share of time the humidity was in the target range, humidity minimum–maximum, temperature minimum–maximum.

The history comes from Home Assistant's recorder, so the sensors must be recorded (they are by default).

Add it with _Edit dashboard → Add card → "Home: Room climate"_. It starts with one place per area that has climate sensors, plus your weather entity as "Outside". In the editor you can add, remove and reorder places. Per place:

- **Name:** shown on the button, default the sensor's name.
- **Temperature, humidity:** a sensor, or a weather entity, whose temperature and humidity are then used.
- **Humidity target:** minimum and maximum in %, default 40–60. Switch it off for places where it makes no sense, such as outside; the band, the status and the time in range are then hidden.

```yaml
type: custom:ha-dashboard-climate-card
places:
    - name: Living room
      temperature: sensor.living_room_temperature
      humidity: sensor.living_room_humidity
    - name: Outside
      temperature: weather.home
      humidity: weather.home
      target: false # no target range outside
```

## Weather card

Current weather, the forecast for the coming days and a meteogram for the next 24 hours.

- **Current values:** temperature, condition and humidity, with an icon for the condition.
- **Forecast:** up to seven days with high and low; today is highlighted. Some weather services send fewer days; the row then shows those.
- **Meteogram:** precipitation as bars (right axis) and temperature as a line (left axis) for the next 24 hours. It needs an hourly forecast; weather services without one show no meteogram.

Units come from the weather entity, so °F and inches work as well. The forecast is fetched live from Home Assistant (`weather/subscribe_forecast`), which needs Home Assistant 2024.3 or newer; the cards need 2024.8 anyway.

Add it with _Edit dashboard → Add card → "Home: Weather"_. In the editor you pick the weather entity, an optional title, and whether the forecast and the meteogram are shown.

```yaml
type: custom:ha-dashboard-weather-card
entity: weather.home
show_meteogram: true # default
```

## Device list card

The lights and fans of one room under a heading, with a switch per device and "All off". Meant for a lights view on the phone, one card per room. The same list opens in the room card's popup.

Controls appear only while a device is on, and only those it supports:

- **Dimmable lights:** brightness 1–100 %.
- **Lights with colour temperature:** four whites (2200, 2700, 4000 and 6500 K).
- **Colour lights:** the whites plus red, green, blue and violet.
- **Fans:** speed in the fan's own steps.

What a light supports comes from Home Assistant (`supported_color_modes`), so lights without dimming show only the switch. With [Adaptive Lighting](https://github.com/basnijholt/adaptive-lighting), changing brightness or colour here counts as a manual change, and Adaptive Lighting leaves that light alone until it is switched off or reset.

Add it with _Edit dashboard → Add card → "Home: Device list"_. Pick an area, and the card lists all its lights and fans. To show only some, choose them under _Lights and fans_.

| Option     | Meaning                                                |
| ---------- | ------------------------------------------------------ |
| `area`     | Area whose lights and fans are listed                  |
| `name`     | Heading (default: the area's name)                     |
| `entities` | Lights and fans to show instead of the whole area      |
| `columns`  | Columns: 1, 2 or 3 (default automatic, as many as fit) |

```yaml
type: custom:ha-dashboard-device-list-card
area: living_room
```

## Night mode

The cards switch to dark colours when Home Assistant is in dark mode: with the default theme set to dark or to auto (then it follows your phone or computer), or with a theme that has a dark mode (`modes: dark`). There is no switch in the cards.

Older dark themes without `modes` tell Home Assistant they are light, so the cards stay light with them. The header card, which has no frame, then shows dark text on a dark page. Use a theme with `modes: dark` instead.

The card host gets the attribute `hd-dark` in night mode, which card-mod can select.

## Languages

The cards follow the language and number format set in your Home Assistant user profile. 30 languages are included:

Arabic, Bulgarian, Chinese (Simplified), Chinese (Traditional), Czech, Danish, Dutch, English, Finnish, French, German, Greek, Hindi, Hungarian, Indonesian, Italian, Japanese, Korean, Norwegian Bokmål, Polish, Portuguese, Portuguese (Brazil), Romanian, Russian, Slovak, Spanish, Swedish, Turkish, Ukrainian, Vietnamese.

Unknown languages fall back to English. Corrections are welcome.

### Adding or fixing a translation

1. Copy `src/localize/languages/en.json` to `<code>.json`, using the language code Home Assistant uses (for example `pt-BR` or `zh-Hant`).
2. Translate the values and keep placeholders such as `{min}` unchanged.
   Keys ending in `_one`, `_other` and so on are plural forms: give every form your language uses (`npm run check:i18n` lists the missing ones). Languages without plural forms, such as Japanese, only need `_other`.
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

Publish a GitHub release with a tag `vX.Y.Z`. The workflow builds the bundle and attaches `ha-dashboard.js`, the font files and their licence, and HACS then offers the update.

## License

MIT. The bundle includes [Lit](https://lit.dev) (BSD-3-Clause), whose license notice is kept in the built file.

### Third-party fonts

The release ships these fonts as separate files, taken from [Fontsource](https://fontsource.org):

- [Inter](https://github.com/rsms/inter), © The Inter Project Authors. Its subscript digits (the 2 in "CO₂") are missing from Fontsource's files, so they are cut from the official [Inter 4.1 release](https://github.com/rsms/inter/releases/tag/v4.1) by `scripts/subset-inter-subscript.py`, under the same license
- [Space Grotesk](https://github.com/floriankarsten/space-grotesk), © The Space Grotesk Project Authors

Both are licensed under the [SIL Open Font License 1.1](https://openfont.org). The full licence text is in `ha-dashboard-fonts-OFL.txt` next to the bundle.
