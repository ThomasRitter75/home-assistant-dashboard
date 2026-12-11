# HomeAssistant Dashboard

Five cards for your Home Assistant dashboard, built around room climate: a room card, a device list, a climate chart, a weather card and a header. You set them up in the visual editor, without YAML. They work on phones and on large screens, follow Home Assistant's dark mode and come in 30 languages.

<img src="https://raw.githubusercontent.com/ThomasRitter75/home-assistant-dashboard/main/docs/images/overview-light.png" width="1360" alt="Dashboard with the header, three room cards, the weather card with meteogram and the climate card with a 24-hour chart" />

## Contents

- [About these cards](#about-these-cards)
- [Install](#install)
- [Add a card to your dashboard](#add-a-card-to-your-dashboard)
- The cards: [room card](#room-card), [device list card](#device-list-card), [climate card](#climate-card), [weather card](#weather-card), [header card](#header-card)
- [Dark mode](#dark-mode)
- [Languages](#languages)
- [Troubleshooting](#troubleshooting)
- [License and third-party fonts](#license)

## About these cards

I designed these cards for my own home and the way I use Home Assistant. They are opinionated: the layout, the colours and what each card shows follow my own needs. For example, humidity always comes first, and the heating parts are built around [Better Thermostat](https://github.com/KartoffelToby/better_thermostat).

You are welcome to use them. They are not meant to cover every setup, though, and there are few options to change how they look or behave. If something does not fit your home, a more general card is probably the better choice.

| Card             | What it shows                                                                                  |
| ---------------- | ---------------------------------------------------------------------------------------------- |
| Room card        | Temperature, humidity and CO₂ of one room, heating status, presets, buttons for lights and fan |
| Device list card | The lights and fans of one room, with on/off, brightness and colour                            |
| Climate card     | Humidity and temperature of several places over the last 24 hours                              |
| Weather card     | Current weather, forecast for the coming days and a meteogram for the next 24 hours            |
| Header card      | Date, time, a title and status chips for the whole home                                        |

**Requirements:** Home Assistant 2024.8 or newer, and [HACS](https://hacs.xyz) if you want to install and update through it.

## Install

### With HACS

HACS (Home Assistant Community Store) installs the cards and tells you when an update is available. The cards are not in the HACS default list yet, so you add this repository as a custom repository first.

The quickest way is this button. It opens the repository in HACS on your Home Assistant:

[![Open your Home Assistant instance and open this repository in HACS.](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=ThomasRitter75&repository=home-assistant-dashboard&category=plugin)

Or add it by hand:

1. In Home Assistant, open **HACS**.
2. Select the three dots in the top-right corner, then **Custom repositories**.
3. Enter `https://github.com/ThomasRitter75/home-assistant-dashboard` and choose the type **Dashboard**.
4. Select **Add**, then close the dialog.
5. Search for **HomeAssistant Dashboard**, open it and select **Download**. HACS registers the card file for you (in dashboards edited in the UI; with a YAML dashboard, add the resource yourself as in the manual installation).
6. Reload the browser page, or restart the Home Assistant app on your phone.

### Manual installation

Use this only if you do not use HACS. You then have to repeat it for every update.

1. Open the [latest release](https://github.com/ThomasRitter75/home-assistant-dashboard/releases/latest) and download `ha-dashboard.js`, all `ha-dashboard-*.woff2` files and `ha-dashboard-fonts-OFL.txt`.
2. Copy all of them into one folder in your Home Assistant configuration, for example `/config/www/ha-dashboard/`. The font files must sit next to `ha-dashboard.js`.
3. Go to **Settings > Dashboards**, select the three dots in the top-right corner, then **Resources**. If you do not see **Resources**, turn on **Advanced mode** in your user profile.
4. Select **Add resource**, enter the URL `/local/ha-dashboard/ha-dashboard.js` and choose **JavaScript module**. As a plain "JavaScript" resource the cards do not load.
5. Reload the browser page.

The cards bring their own fonts (Inter and Space Grotesk). Without the `.woff2` files next to `ha-dashboard.js` they still work, but use your system font.

## Add a card to your dashboard

A few Home Assistant terms used below:

- An **entity** is a single sensor, light, thermostat or switch, for example `sensor.living_room_humidity`.
- An **area** is a room or space you set up under **Settings > Areas, labels & zones**. Assign your devices to areas, and the cards find the right sensors, lights and thermostats on their own.
- A **sections** dashboard arranges cards in sections on a grid. It shows several columns on large screens and stacks the cards on phones. These cards work well with it.

To add a card:

1. Open your dashboard and select the pencil icon (**Edit dashboard**) in the top-right corner.
2. Select **Add card**.
3. Search for **Home:**. All five cards start with it, for example **Home: Room card**. In other languages the word is translated, for example **Zu Hause:** in German.
4. Pick the card. It starts with sensible settings, such as the first area that has climate sensors.
5. Change the settings in the editor, then select **Save**.

Every option can be set in the visual editor. The YAML in this README is only for people who prefer the code editor. In YAML, an area is given by its ID, for example `living_room`. You find the ID in the address bar when you open the area under **Settings > Areas, labels & zones**.

## Room card

<img src="https://raw.githubusercontent.com/ThomasRitter75/home-assistant-dashboard/main/docs/images/room-card.png" alt="Room card for the living room: heating icon, light and fan buttons, 21.4 °C, humidity, elevated CO₂ and the Comfort preset" width="468" />

One card per room. It shows:

- **Status icons** below the name: heating (orange = heating, grey = idle, blue = cooling, crossed out = off), an open window and an open door. Built for Better Thermostat, works with any climate entity. The door icon needs Better Thermostat 2.x. Tap the heating icon to open the thermostat's details.
- **Buttons** for the room's lights and for a fan, if there is one. The light button switches all lights of the room, or only a main light if you choose one. It only switches on and off, so [Adaptive Lighting](https://github.com/basnijholt/adaptive-lighting) keeps control of brightness and colour. Press and hold a button (or right-click it, or press Shift+Enter) to open Home Assistant's details for the main light, or the first light, or the fan.
- **Temperature, humidity and CO₂.** CO₂ above 900 ppm turns orange; this limit is fixed in the room card (the header card's `co2_threshold` does not change it). Humidity outside the target range is underlined.
- **Preset button**, if the thermostat has presets, with "Off" when it can be switched off.
- **Three dots** that open a popup with the room's [device list](#device-list-card), plus any other devices you add, such as smart plugs, helpers or automations. "All off" and the "x of y on" count in the popup cover lights and fans only, so a smart plug for a fridge or router is never switched off by accident.

Add it with **Home: Room card**. Pick an area and leave the other fields empty: the card then finds the sensors, thermostat, lights and fan of that area. Below each empty field the editor shows what the card picked. If a room has several sensors of one kind, choose the one you want.

Once an area is chosen, the editor's pickers offer only entities of that area. To pick something from another room, switch off **Only offer entities of this area**. This only changes the editor; the card shows whatever you picked.

| Option           | Type               | Default                                                       | Description                                                                                                                                      |
| ---------------- | ------------------ | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `area`           | area ID            | none; pre-filled with the first area that has climate sensors | Area whose sensors and devices the card uses                                                                                                     |
| `area_filter`    | boolean            | `true`                                                        | Editor only: pickers offer only the area's entities                                                                                              |
| `name`           | string             | area name, or "Room"                                          | Name shown on the card                                                                                                                           |
| `temperature`    | entity ID          | first available temperature sensor in the area                | Temperature sensor                                                                                                                               |
| `humidity`       | entity ID          | first available humidity sensor in the area                   | Humidity sensor                                                                                                                                  |
| `co2`            | entity ID          | first available CO₂ sensor in the area                        | CO₂ sensor                                                                                                                                       |
| `humidity_min`   | number             | `40`                                                          | Lower end of the humidity target range, in %                                                                                                     |
| `humidity_max`   | number             | `60`                                                          | Upper end of the humidity target range, in %                                                                                                     |
| `climate`        | entity ID          | thermostat in the area, Better Thermostat preferred           | Thermostat for heating status and presets                                                                                                        |
| `lights`         | list of entity IDs | all lights in the area                                        | Lights for the light button and the popup                                                                                                        |
| `primary_light`  | entity ID          | none (the button switches all lights)                         | Main light: the light button switches only this one                                                                                              |
| `fan`            | entity ID          | first fan in the area                                         | Fan for the fan button                                                                                                                           |
| `window`         | entity ID          | window contact reported by Better Thermostat                  | Window, door or opening sensor for the window icon                                                                                               |
| `popup_entities` | list of entity IDs | none                                                          | Other on/off devices added to the device popup (switches, helpers, automations, sirens, humidifiers, remotes, and lights or fans of other rooms) |
| `popup_columns`  | `1`, `2` or `3`    | automatic (as many as fit)                                    | Columns in the device popup                                                                                                                      |

The card needs at least an `area`, a `temperature` or a `humidity` sensor. Hidden entities and configuration or diagnostic entities are not picked automatically.

```yaml
type: custom:ha-dashboard-room-card
area: living_room
```

With a specific sensor and a different target range:

```yaml
type: custom:ha-dashboard-room-card
area: bedroom
humidity: sensor.bedroom_humidity
humidity_min: 45
humidity_max: 55
```

With a main light for the button and a coffee machine plug in the popup:

```yaml
type: custom:ha-dashboard-room-card
area: living_room
primary_light: light.living_room_ceiling
popup_entities:
    - switch.living_room_coffee_machine
```

## Device list card

<img src="https://raw.githubusercontent.com/ThomasRitter75/home-assistant-dashboard/main/docs/images/device-list-card.png" alt="Device list of the living room: two lights on with brightness and colour controls, two lights off and a fan at 50 %" width="468" />

The lights and fans of one room under a heading, with **All off**. Tap a device's icon to switch it on or off; press and hold it (or right-click it, or press Shift+Enter) to open Home Assistant's details for that device. It is meant for a lights view on your phone, one card per room. The same list opens from the three dots on the room card.

Controls appear only while a device is on, and only those it supports:

- **Dimmable lights:** brightness 1–100 %.
- **Lights with colour temperature:** four whites (2200, 2700, 4000 and 6500 K).
- **Colour lights:** the whites plus red, green, blue and violet.
- **Fans:** speed in the fan's own steps.

What a light supports comes from Home Assistant, so a light without dimming shows only its name and state. With Adaptive Lighting (default settings), a change of brightness or colour here counts as a manual change: Adaptive Lighting leaves that light alone until it is switched off or reset.

Add it with **Home: Device list** and pick an area. To show only some devices, or to add smart plugs, helpers or automations, choose them under **Devices**. Those other devices get a group of their own, and **All off** leaves them alone.

| Option     | Type               | Default                                                      | Description                                              |
| ---------- | ------------------ | ------------------------------------------------------------ | -------------------------------------------------------- |
| `area`     | area ID            | none; pre-filled with the first area that has lights or fans | Area whose lights and fans are listed                    |
| `name`     | string             | area name                                                    | Heading                                                  |
| `entities` | list of entity IDs | all lights and fans in the area, lights first                | Devices to show instead (anything that turns on and off) |
| `columns`  | `1`, `2` or `3`    | automatic (as many as fit)                                   | Number of columns                                        |

```yaml
type: custom:ha-dashboard-device-list-card
area: living_room
```

## Climate card

<img src="https://raw.githubusercontent.com/ThomasRitter75/home-assistant-dashboard/main/docs/images/climate-card.png" alt="Climate card with place buttons, current humidity and temperature, and a 24-hour chart with the target humidity band" width="688" />

Humidity and temperature of several places over the last 24 hours, for example your rooms and outside. You switch between places with the buttons at the top.

- **Current values:** humidity large, temperature smaller, and whether the humidity is too dry, too humid or in the target range. Tap a value to open Home Assistant's details for its sensor.
- **Chart of the last 24 hours:** humidity as a blue area (right axis, 0–100 %), temperature as a line (left axis, scaled to the values), the humidity target range as a green band. Gaps where a sensor was unavailable stay empty.
- **Key figures:** share of time the humidity was in the target range, humidity minimum and maximum, temperature minimum and maximum.

The history comes from Home Assistant's recorder, the part that stores past sensor values. Your sensors must be recorded, which they are by default.

Add it with **Home: Room climate**. It starts with up to three areas that have climate sensors, plus your weather entity as "Outside". In the editor you add, remove and reorder places.

| Option   | Type           | Default                                                                      | Description                                 |
| -------- | -------------- | ---------------------------------------------------------------------------- | ------------------------------------------- |
| `title`  | string         | "Room climate · 24 h"                                                        | Heading. Set it to `""` in YAML to hide it. |
| `places` | list of places | none; pre-filled with up to three areas with climate sensors, plus "Outside" | The places to show, in this order           |

Each place has these options:

| Option         | Type      | Default                                                                  | Description                                                                                                                                    |
| -------------- | --------- | ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`         | string    | name of the humidity sensor, else the temperature sensor, else "Place N" | Label on the button                                                                                                                            |
| `temperature`  | entity ID | none                                                                     | Temperature sensor, or a weather entity whose temperature is used                                                                              |
| `humidity`     | entity ID | none                                                                     | Humidity sensor, or a weather entity whose humidity is used                                                                                    |
| `humidity_min` | number    | `40`                                                                     | Lower end of the humidity target range, in %                                                                                                   |
| `humidity_max` | number    | `60`                                                                     | Upper end of the humidity target range, in %                                                                                                   |
| `target`       | boolean   | `true`                                                                   | Show the target range. Set it to `false` where it makes no sense, such as outside: the band, the status and the time in range are then hidden. |

```yaml
type: custom:ha-dashboard-climate-card
places:
    - name: Living room
      temperature: sensor.living_room_temperature
      humidity: sensor.living_room_humidity
    - name: Outside
      temperature: weather.home
      humidity: weather.home
      target: false
```

## Weather card

<img src="https://raw.githubusercontent.com/ThomasRitter75/home-assistant-dashboard/main/docs/images/weather-card.png" alt="Weather card: 2.8 °C and cloudy, a seven-day forecast and a 24-hour meteogram with temperature and precipitation" width="688" />

Current weather, the forecast for the coming days and a meteogram for the next 24 hours.

- **Current values:** temperature, condition and humidity, with an icon for the condition.
- **Forecast:** up to seven days with high and low; today is highlighted. Some weather services send fewer days, and the row then shows those.
- **Meteogram:** precipitation as bars (right axis) and temperature as a line (left axis) for the next 24 hours. The rain axis is fixed and split into three bands, light (below 2.5 mm/h), moderate (up to 10 mm/h) and heavy, so drizzle stays low and a downpour stands out. The bars take the colour of their band. It needs an hourly forecast. Weather services without one show no meteogram.

Units come from the weather entity, so °F and inches work as well.

Add it with **Home: Weather**. It starts with your first weather entity.

| Option           | Type      | Default                                         | Description                                 |
| ---------------- | --------- | ----------------------------------------------- | ------------------------------------------- |
| `entity`         | entity ID | none; pre-filled with your first weather entity | Weather entity                              |
| `title`          | string    | "Weather outside"                               | Heading. Set it to `""` in YAML to hide it. |
| `show_forecast`  | boolean   | `true`                                          | Show the forecast for the coming days       |
| `show_meteogram` | boolean   | `true`                                          | Show the meteogram                          |

```yaml
type: custom:ha-dashboard-weather-card
entity: weather.home
```

## Header card

<img src="https://raw.githubusercontent.com/ThomasRitter75/home-assistant-dashboard/main/docs/images/header-card.png" width="1008" alt="Header card on a wide screen: date and time, the title Home and chips for elevated CO₂, heating and four lights on" />

<img src="https://raw.githubusercontent.com/ThomasRitter75/home-assistant-dashboard/main/docs/images/header-card-phone.png" alt="Header card on a phone: short date and time, the title and only the most urgent chip" width="391" />

The top of your dashboard: date and time, a title and status chips for the whole home. It sits on the page background without a card frame.

- **Date and time:** long on wide screens ("Sunday, December 6 · 10:30 AM"), short on phones. The time follows your Home Assistant time format and updates every minute.
- **Status chips**, the most important first:
    - **CO₂:** rooms whose CO₂ sensor is above the threshold (default 900 ppm).
    - **Heating:** rooms whose thermostat is heating; otherwise "Heating idle" or "Heating off". The card uses one thermostat per area, Better Thermostat preferred, as the room card does.
    - **Lights:** how many lights are on. A light group counts as its lamps, so a lamp never counts twice. Hidden lights and configuration or diagnostic entities are left out (members of a light group are always counted).

On phones only the first chip is shown. A chip with nothing to report is not shown at all.

- **Timers:** pick `timer` entities in the editor. While one runs or is paused, it appears below the header as a chip with its name, a countdown and a ring for the time left. The one that ends next comes first; paused timers come last, grey, with a pause sign. In its last minute a timer turns orange. A finished timer disappears. Tap a timer to open Home Assistant's dialog for it, where you can pause, cancel or finish it. On phones the timers form one row you can swipe.
- **Remaining time of appliances:** the same field also takes sensors that tell when a washing machine, dryer or dishwasher is done. A sensor with the device class `timestamp` holds the time the program ends; one with the device class `duration` holds the time left, in seconds, minutes or hours. The chip counts down to the end and disappears when the program is over or the sensor is `unknown` or `unavailable`. It is sorted in with the timers and turns orange in its last minute, too. Such a sensor does not know how long the program runs in total, so the chip shows a stopwatch instead of a ring. If the sensor's name starts with the name of its device, for example "Washer-dryer Remaining time", the chip shows only the device name. Tap the chip to open the sensor's dialog.

Add it with **Home: Header**. In a sections dashboard, make its section span the full width so the header runs across the page.

| Option             | Type               | Default                  | Description                                                                                                                                   |
| ------------------ | ------------------ | ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `title`            | string             | "Home" in your language  | Title                                                                                                                                         |
| `show_date`        | boolean            | `true`                   | Show the date                                                                                                                                 |
| `show_clock`       | boolean            | `true`                   | Show the time                                                                                                                                 |
| `chips`            | list               | `[co2, heating, lights]` | Which chips may appear: `lights`, `heating`, `co2`                                                                                            |
| `co2_threshold`    | number             | `900`                    | CO₂ in ppm above which a room counts as elevated. Values below 400 are ignored.                                                               |
| `exclude_entities` | list of entity IDs | none                     | Entities to leave out, for example a light group                                                                                              |
| `exclude_areas`    | list of area IDs   | none                     | Areas to leave out completely                                                                                                                 |
| `timers`           | list of entity IDs | none                     | `timer` entities to show while they run or are paused, and sensors with the device class `timestamp` or `duration` to show while time is left |

```yaml
type: custom:ha-dashboard-header-card
chips: [co2, heating]
timers:
    - timer.kitchen
    - timer.laundry
    - sensor.washer_dryer_remaining_time
```

## Dark mode

The cards switch to dark colours when Home Assistant is in dark mode. That is the case when:

- the default theme is set to dark, or to auto (it then follows your phone or computer), or
- you use a theme that has a dark mode (`modes: dark` in the theme file).

<img src="https://raw.githubusercontent.com/ThomasRitter75/home-assistant-dashboard/main/docs/images/overview-dark.png" width="1360" alt="The same dashboard in dark mode: dark cards on a near-black page, with the same accent colours" />

There is no switch in the cards themselves.

Older dark themes without `modes` tell Home Assistant they are light, so the cards stay light with them. The header card, which has no frame, then shows dark text on a dark page. Use a theme with `modes: dark` instead.

If you style cards with card-mod: in dark mode each card gets the attribute `hd-dark`, which you can select.

## Languages

The cards follow the language and number format set in your Home Assistant user profile. These 30 languages are included:

Arabic, Bulgarian, Chinese (Simplified), Chinese (Traditional), Czech, Danish, Dutch, English, Finnish, French, German, Greek, Hindi, Hungarian, Indonesian, Italian, Japanese, Korean, Norwegian Bokmål, Polish, Portuguese, Portuguese (Brazil), Romanian, Russian, Slovak, Spanish, Swedish, Turkish, Ukrainian, Vietnamese.

Other languages fall back to English. Corrections and new languages are welcome: see [Adding or fixing a translation](CONTRIBUTING.md#adding-or-fixing-a-translation).

## Troubleshooting

### The cards do not appear in the card picker, or a card shows "Custom element doesn't exist"

- Reload the browser page. In the Home Assistant app on your phone, close and reopen the app.
- If you added the resource by hand, check that its type is **JavaScript module**, not "JavaScript".
- Check that the resource is registered only once. Do not load a manually copied `ha-dashboard.js` together with the HACS version.

### I updated, but I still see the old version

Your browser still has the old file. Reload the page with a cleared cache, or restart the Home Assistant app.

### A light group is counted as an extra light in the header

Groups from Home Assistant, Hue and deCONZ are recognised and count as their lamps. Groups from ZHA or Zigbee2MQTT carry no marker that Home Assistant exposes. Add such a group under **Ignore these entities** (`exclude_entities`).

### The room card shows the wrong sensor

If an area has several sensors of one kind, the card uses the first available one. Pick the sensor you want in the card editor.

### The header text is hard to read in dark mode

Your theme probably has no `modes: dark`. See [Dark mode](#dark-mode).

### The weather card shows no meteogram

The meteogram needs an hourly forecast. Not every weather service provides one.

### The climate card shows no chart

The history comes from the recorder. Check that the sensors are not excluded from the recorder in your configuration.

### The cards use a different font

The font files are missing next to `ha-dashboard.js`. With HACS they come with every release. If you installed by hand, copy the `.woff2` files into the same folder.

### Something else is wrong

Open an [issue on GitHub](https://github.com/ThomasRitter75/home-assistant-dashboard/issues). Include your Home Assistant version, the card's YAML (from the code editor) and what you expected to see.

## Contributing

Translations, bug reports and fixes are welcome. Build instructions, the preview page and the translation workflow are in [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT, see [LICENSE](LICENSE). The bundle includes [Lit](https://lit.dev) (BSD-3-Clause), whose license notice is kept in the built file.

### Third-party fonts

The release ships these fonts as separate files, taken from [Fontsource](https://fontsource.org):

- [Inter](https://github.com/rsms/inter), © The Inter Project Authors. Its subscript digits (the 2 in "CO₂") are missing from Fontsource's files, so they are cut from the official [Inter 4.1 release](https://github.com/rsms/inter/releases/tag/v4.1) by `scripts/subset-inter-subscript.py`, under the same license.
- [Space Grotesk](https://github.com/floriankarsten/space-grotesk), © The Space Grotesk Project Authors.

Both are licensed under the [SIL Open Font License 1.1](https://openfont.org). The full license text is in `ha-dashboard-fonts-OFL.txt` next to the bundle.
