// Test data in the shape of the Home Assistant frontend `hass` object.
// All names are placeholders. Service calls change the test states, so
// buttons and menus can be tried out in the preview

const now = new Date().toISOString();

// Presets as a Better Thermostat entity might offer them
const presetModes = ["none", "comfort", "home", "eco", "sleep", "away", "activity", "boost"];

const rooms = [
    {
        area: "living_room",
        name: "Living room",
        temperature: 21.4,
        humidity: 47,
        co2: 1040,
        heating: { state: "heat", action: "heating", preset: "comfort", windowOpen: false },
        lights: [
            { id: "ceiling", modes: ["color_temp", "hs"], on: true, brightness: 70, kelvin: 2700 },
            { id: "floor_lamp", modes: ["color_temp"], on: true, brightness: 40, kelvin: 2200 },
            { id: "reading_lamp", modes: ["brightness"] },
            { id: "sofa", modes: ["onoff"] },
        ],
        fan: true,
    },
    {
        area: "bedroom",
        name: "Bedroom",
        temperature: 18.2,
        humidity: 63,
        co2: 620,
        heating: { state: "heat", action: "idle", preset: "sleep", windowOpen: true },
        lights: [
            { id: "ceiling", modes: ["color_temp"] },
            {
                id: "bedside",
                modes: ["color_temp", "hs"],
                on: true,
                brightness: 25,
                rgb: [229, 96, 90],
            },
            { id: "bed", modes: ["onoff"] },
        ],
    },
    {
        area: "bathroom",
        name: "Bathroom",
        temperature: 22.9,
        humidity: 38,
        heating: { state: "off", action: "off", preset: "none", windowOpen: false },
        lights: [
            { id: "ceiling", modes: ["onoff"] },
            { id: "mirror", modes: ["brightness"], on: true, brightness: 80 },
        ],
    },
];

// Attributes of a light that is on, in the shape Home Assistant reports them
function lightOnAttributes(light) {
    const attributes = { brightness: Math.round(((light.brightness ?? 100) / 100) * 255) };
    if (light.rgb) {
        return { ...attributes, color_mode: "hs", rgb_color: light.rgb, color_temp_kelvin: null };
    }
    if (light.modes.includes("color_temp")) {
        return { ...attributes, color_mode: "color_temp", color_temp_kelvin: light.kelvin ?? 2700 };
    }
    return { ...attributes, color_mode: light.modes[0] };
}

const lightOffAttributes = {
    brightness: null,
    color_mode: null,
    color_temp_kelvin: null,
    rgb_color: null,
};

// Weather conditions as HA translates them (only English and German here)
const conditionNames = {
    en: {
        cloudy: "Cloudy",
        fog: "Fog",
        partlycloudy: "Partly cloudy",
        pouring: "Pouring",
        rainy: "Rainy",
        snowy: "Snowy",
        sunny: "Sunny",
    },
    de: {
        cloudy: "Bewölkt",
        fog: "Nebel",
        partlycloudy: "Teilweise bewölkt",
        pouring: "Strömender Regen",
        rainy: "Regnerisch",
        snowy: "Schnee",
        sunny: "Sonnig",
    },
};

// Synthetic forecasts in the shape of `weather/subscribe_forecast` events
const dailyConditions = ["cloudy", "rainy", "partlycloudy", "sunny", "pouring", "snowy", "fog"];
const hourlyConditions = ["cloudy", "cloudy", "rainy", "pouring", "rainy", "partlycloudy"];

function dailyForecast() {
    const day = new Date();
    day.setHours(12, 0, 0, 0);
    const highs = [2.7, 3.6, 4.1, 7.4, 7, 4.6, 3.3];
    const lows = [0.5, 1.8, 2.7, 3.8, 4.9, 2.1, 1.3];
    return highs.map((high, index) => ({
        datetime: new Date(day.getTime() + index * 86400000).toISOString(),
        condition: dailyConditions[index],
        temperature: high,
        templow: lows[index],
        precipitation: [0.4, 6.2, 0.8, 0, 12.5, 2.1, 0][index],
    }));
}

function hourlyForecast() {
    const hour = new Date();
    hour.setMinutes(0, 0, 0);
    hour.setHours(hour.getHours() + 1);
    return Array.from({ length: 48 }, (_, index) => {
        const time = new Date(hour.getTime() + index * 3600000);
        const phase = ((time.getHours() - 15) / 24) * 2 * Math.PI;
        // Steady rain with a short downpour, so all three intensity bands show
        const downpour = { 15: 4.5, 16: 13.5, 17: 6 }[index] ?? 0;
        const rain = Math.max(0, 2.2 * Math.sin(((index - 6) / 14) * Math.PI)) + downpour;
        return {
            datetime: time.toISOString(),
            condition: hourlyConditions[Math.floor(index / 8) % hourlyConditions.length],
            temperature: Math.round((2 + 1.5 * Math.cos(phase)) * 10) / 10,
            precipitation: Math.round(rain * 10) / 10,
        };
    });
}

// One connection for all hass objects, as in Home Assistant
const connection = { subscribeMessage: subscribeForecast };

/**
 * hass.connection.subscribeMessage for `weather/subscribe_forecast`: sends a
 * first event a little later and resolves to an unsubscribe function.
 */
async function subscribeForecast(callback, message) {
    console.log("subscribeMessage", message.type, message.entity_id, message.forecast_type);
    if (message.type !== "weather/subscribe_forecast") {
        throw new Error(`Unknown message ${message.type}`);
    }
    const supported = { daily: 1, hourly: 2, twice_daily: 4 }[message.forecast_type];
    const features = message.entity_id === "weather.station" ? 1 : 3;
    if (!(features & supported)) {
        throw { code: "forecast_not_supported", message: "Forecast type not supported" };
    }
    const timer = setTimeout(() => {
        callback({
            type: message.forecast_type,
            forecast: message.forecast_type === "daily" ? dailyForecast() : hourlyForecast(),
        });
    }, 250);
    return async () => {
        console.log("unsubscribe", message.entity_id, message.forecast_type);
        clearTimeout(timer);
    };
}

// Synthetic 24 hour history: a daily wave around the current value, a value
// every 10 minutes. The bathroom gets a shower peak, the bedroom humidity a gap
const historyStep = 10 * 60 * 1000;

function syntheticValue(entityId, base, time) {
    const hours = new Date(time).getHours() + new Date(time).getMinutes() / 60;
    const wave = Math.sin(((hours - 9) / 24) * 2 * Math.PI);
    if (entityId.includes("humidity")) {
        const shower = entityId.includes("bathroom") && hours >= 7 && hours < 8.5 ? 30 : 0;
        return Math.round(base + wave * 6 + shower);
    }
    return Math.round((base + wave * 1.8) * 10) / 10;
}

function syntheticHistory(entityId, current, start, end, attribute) {
    const rows = [];
    for (let time = start; time <= end; time += historyStep) {
        const offset = (end - time) / 3600000;
        const unavailable = entityId === "sensor.bedroom_humidity" && offset > 5 && offset < 7;
        const value = syntheticValue(entityId + (attribute ?? ""), current, time);
        rows.push(
            attribute
                ? { s: "cloudy", a: { [attribute]: value }, lu: time / 1000 }
                : { s: unavailable ? "unavailable" : String(value), lu: time / 1000 },
        );
    }
    return rows;
}

function entityState(entityId, state, attributes = {}) {
    return {
        entity_id: entityId,
        state: String(state),
        attributes,
        last_changed: now,
        last_updated: now,
    };
}

export function mockHass(language = "en", onChange = () => {}, { dark = false } = {}) {
    let states = {};
    const entities = {};
    const devices = {};
    const areas = {};

    function addEntity(entityId, state, attributes, registryEntry) {
        states[entityId] = entityState(entityId, state, attributes);
        entities[entityId] = { entity_id: entityId, ...registryEntry };
    }

    for (const room of rooms) {
        const deviceId = `device_${room.area}`;
        const onDevice = { device_id: deviceId };
        areas[room.area] = { area_id: room.area, name: room.name };
        devices[deviceId] = { id: deviceId, area_id: room.area };

        addEntity(
            `sensor.${room.area}_temperature`,
            room.temperature,
            { device_class: "temperature", unit_of_measurement: "°C" },
            onDevice,
        );
        addEntity(
            `sensor.${room.area}_humidity`,
            room.humidity,
            { device_class: "humidity", unit_of_measurement: "%" },
            onDevice,
        );
        if (room.co2 !== undefined) {
            addEntity(
                `sensor.${room.area}_co2`,
                room.co2,
                { device_class: "carbon_dioxide", unit_of_measurement: "ppm" },
                onDevice,
            );
        }
        addEntity(
            `climate.${room.area}`,
            room.heating.state,
            {
                hvac_modes: ["heat", "off"],
                hvac_action: room.heating.action,
                preset_modes: presetModes,
                preset_mode: room.heating.preset,
                window_open: room.heating.windowOpen,
                friendly_name: `${room.name} thermostat`,
            },
            { area_id: room.area },
        );
        for (const light of room.lights) {
            const name = light.id.replaceAll("_", " ");
            const attributes = {
                friendly_name: name.charAt(0).toUpperCase() + name.slice(1),
                supported_color_modes: light.modes,
                min_color_temp_kelvin: 2200,
                max_color_temp_kelvin: 6500,
                ...(light.on ? lightOnAttributes(light) : lightOffAttributes),
            };
            addEntity(`light.${room.area}_${light.id}`, light.on ? "on" : "off", attributes, {
                area_id: room.area,
            });
        }
        if (room.fan) {
            addEntity(
                `fan.${room.area}`,
                "on",
                {
                    friendly_name: "Fan",
                    percentage: 50,
                    percentage_step: 25,
                    supported_features: 1,
                },
                { area_id: room.area },
            );
        }
    }

    // Second temperature sensor in the living room. It sorts first but is
    // unavailable, so the automatic choice must skip it
    addEntity(
        "sensor.living_room_a_temperature",
        "unavailable",
        { device_class: "temperature", unit_of_measurement: "°C" },
        { area_id: "living_room" },
    );

    // Weather entity for the "outside" place of the climate card and the
    // weather card. Supports daily and hourly forecasts (features 1 + 2)
    addEntity(
        "weather.home",
        "cloudy",
        {
            temperature: 2.8,
            humidity: 92,
            temperature_unit: "°C",
            precipitation_unit: "mm",
            wind_speed: 14,
            wind_speed_unit: "km/h",
            supported_features: 3,
            friendly_name: "Home",
        },
        {},
    );
    // A second one with daily forecasts only: the weather card hides the meteogram
    addEntity(
        "weather.station",
        "rainy",
        {
            temperature: 3.4,
            humidity: 88,
            temperature_unit: "°C",
            precipitation_unit: "mm",
            supported_features: 1,
            friendly_name: "Station",
        },
        {},
    );

    // A light group of all living room lights (as the group integration makes
    // it): the header counts its members, never the group itself
    const groupMembers = Object.keys(states).filter((id) => id.startsWith("light.living_room_"));
    addEntity(
        "light.living_room_all",
        groupMembers.some((id) => states[id].state === "on") ? "on" : "off",
        { entity_id: groupMembers, friendly_name: "Living room all" },
        // No area, so the room card does not list it as an extra device
        {},
    );

    // Switches for the room card's extra popup entities: a plug that is on
    // and a toggle helper that is off
    addEntity(
        "switch.living_room_coffee_machine",
        "on",
        { friendly_name: "Coffee machine", device_class: "outlet" },
        { area_id: "living_room" },
    );
    addEntity(
        "input_boolean.living_room_movie_mode",
        "off",
        { friendly_name: "Movie mode" },
        { area_id: "living_room" },
    );
    // Switches the editors used to leave out: a plug channel that its
    // integration files as a config entity, a switch the user hid, and a
    // plug whose area comes from its device only
    addEntity(
        "switch.living_room_desk_plug",
        "off",
        { friendly_name: "Desk plug", device_class: "outlet" },
        { area_id: "living_room", entity_category: "config" },
    );
    addEntity(
        "switch.living_room_aquarium_pump",
        "on",
        { friendly_name: "Aquarium pump" },
        { area_id: "living_room", hidden: true },
    );
    addEntity(
        "switch.bedroom_heating_pad",
        "off",
        { friendly_name: "Heating pad", device_class: "outlet" },
        { device_id: "device_bedroom" },
    );

    // Timers for the header card: one in its last minute, two running, one
    // paused, one idle (not shown). Durations as Home Assistant writes them
    const minute = 60 * 1000;
    function addTimer(entityId, name, duration, left, state = "active") {
        const start = Date.now() - (duration - left);
        const clock = (ms) => {
            const seconds = Math.round(ms / 1000);
            const pad = (value) => String(value).padStart(2, "0");
            return `${Math.floor(seconds / 3600)}:${pad(Math.floor((seconds % 3600) / 60))}:${pad(seconds % 60)}`;
        };
        states[entityId] = {
            ...entityState(entityId, state, {
                friendly_name: name,
                duration: clock(duration),
                remaining: clock(state === "active" ? duration : left),
                ...(state === "active" && {
                    finishes_at: new Date(start + duration).toISOString(),
                }),
                editable: true,
            }),
            last_changed: new Date(state === "active" ? start : Date.now()).toISOString(),
        };
        entities[entityId] = { entity_id: entityId };
    }
    addTimer("timer.tea", "Tea", 4 * minute, 48 * 1000);
    addTimer("timer.pasta", "Pasta", 9 * minute, 6 * minute + 12 * 1000);
    addTimer("timer.airing", "Air the bedroom", 15 * minute, 11 * minute + 5 * 1000, "paused");
    addTimer("timer.laundry", "Hang up the laundry", 60 * minute, 38 * minute + 20 * 1000);
    addTimer("timer.oven", "Oven", 20 * minute, 20 * minute, "idle");

    // Remaining time of appliances: a washer-dryer whose sensor holds the end
    // time, a dishwasher whose sensor holds the minutes left (both named
    // after their device, so the chips show the device name), and a dryer
    // with nothing running (not shown)
    areas.kitchen = { area_id: "kitchen", name: "Kitchen" };
    function addAppliance(entityId, deviceName, state, attributes, changed = Date.now()) {
        const deviceId = `device_${entityId.split(".")[1]}`;
        devices[deviceId] = { id: deviceId, area_id: "kitchen", name: deviceName };
        states[entityId] = {
            ...entityState(entityId, state, {
                friendly_name: `${deviceName} Remaining time`,
                ...attributes,
            }),
            last_changed: new Date(changed).toISOString(),
        };
        entities[entityId] = { entity_id: entityId, device_id: deviceId };
    }
    addAppliance(
        "sensor.washer_dryer_remaining_time",
        "Washer-dryer",
        new Date(Date.now() + 7 * minute + 30 * 1000).toISOString(),
        { device_class: "timestamp" },
    );
    addAppliance(
        "sensor.dishwasher_remaining_time",
        "Dishwasher",
        "42",
        { device_class: "duration", unit_of_measurement: "min" },
        Date.now() - 20 * 1000,
    );
    addAppliance("sensor.dryer_remaining_time", "Dryer", "unknown", {
        device_class: "timestamp",
    });

    // Area without sensors: the card picker must not suggest it
    areas.hallway = { area_id: "hallway", name: "Hallway" };

    function setState(entityId, state, attributes = {}) {
        const previous = states[entityId];
        states[entityId] = entityState(entityId, state, { ...previous.attributes, ...attributes });
    }

    const names = conditionNames[language] ?? conditionNames.en;
    const hass = {
        connection,
        config: { time_zone: "Europe/Berlin" },
        formatEntityState(entityState, state = entityState.state) {
            return names[state] ?? state;
        },
        states,
        entities,
        devices,
        areas,
        language,
        locale: { language, number_format: "language", time_zone: "local" },
        themes: { darkMode: dark },
        async callWS(message) {
            console.log("callWS", message.type, message.entity_ids);
            if (message.type !== "history/history_during_period") {
                throw new Error(`Unknown message ${message.type}`);
            }
            // Answer a little later, like a real connection
            await new Promise((resolve) => setTimeout(resolve, 300));
            const start = Date.parse(message.start_time);
            const end = Date.parse(message.end_time);
            const result = {};
            for (const entityId of message.entity_ids) {
                const entity = states[entityId];
                if (entityId.startsWith("weather.")) {
                    result[entityId] = [
                        ...syntheticHistory(
                            entityId,
                            entity.attributes.temperature,
                            start,
                            end,
                            "temperature",
                        ),
                        ...syntheticHistory(
                            entityId,
                            entity.attributes.humidity,
                            start,
                            end,
                            "humidity",
                        ),
                    ]
                        .sort((a, b) => a.lu - b.lu)
                        .map((row, index, rows) => ({
                            ...row,
                            // Each row carries all attributes, as Home Assistant records them
                            a: { ...rows[index - 1]?.a, ...rows[index + 1]?.a, ...row.a },
                        }));
                } else {
                    result[entityId] = syntheticHistory(entityId, Number(entity.state), start, end);
                }
            }
            return result;
        },
        async callService(domain, service, data = {}, target = {}) {
            console.log("callService", domain, service, data, target);
            const targets = [target.entity_id ?? data.entity_id].flat();
            // Like Home Assistant: an unknown entity fails the call
            const missing = targets.find((entityId) => !states[entityId]);
            if (missing) {
                throw new Error(`Entity ${missing} not found`);
            }
            // Like Home Assistant: a new states object, older hass objects stay unchanged
            states = { ...states };
            for (const entityId of targets) {
                const current = states[entityId];
                if (domain === "timer" && service === "start") {
                    const [hours, minutes, seconds] = String(
                        data.duration ?? current.attributes.duration,
                    )
                        .split(":")
                        .map(Number);
                    const milliseconds = ((hours * 60 + minutes) * 60 + seconds) * 1000;
                    setState(entityId, "active", {
                        finishes_at: new Date(Date.now() + milliseconds).toISOString(),
                        remaining: data.duration ?? current.attributes.duration,
                    });
                    states[entityId].last_changed = new Date().toISOString();
                } else if (domain === "light" && service === "turn_on") {
                    const attributes = current.attributes;
                    const modes = attributes.supported_color_modes ?? [];
                    const light = {
                        modes,
                        brightness:
                            data.brightness_pct ??
                            (attributes.brightness ? (attributes.brightness / 255) * 100 : 100),
                        kelvin: data.color_temp_kelvin ?? attributes.color_temp_kelvin,
                        rgb: data.color_temp_kelvin
                            ? undefined
                            : (data.rgb_color ?? attributes.rgb_color ?? undefined),
                    };
                    setState(
                        entityId,
                        "on",
                        modes.includes("onoff") ? {} : lightOnAttributes(light),
                    );
                } else if (domain === "light" && service === "turn_off") {
                    setState(entityId, "off", lightOffAttributes);
                } else if (domain === "fan" && service === "set_percentage") {
                    const on = data.percentage > 0;
                    setState(entityId, on ? "on" : "off", { percentage: data.percentage });
                } else if (service === "turn_on" || service === "turn_off") {
                    setState(entityId, service === "turn_on" ? "on" : "off");
                } else if (service === "toggle") {
                    setState(entityId, current.state === "on" ? "off" : "on");
                } else if (service === "set_hvac_mode") {
                    const action = data.hvac_mode === "off" ? "off" : "idle";
                    setState(entityId, data.hvac_mode, { hvac_action: action });
                } else if (service === "set_preset_mode") {
                    setState(entityId, current.state, { preset_mode: data.preset_mode });
                }
            }
            onChange({ ...hass, states });
        },
    };
    return hass;
}
