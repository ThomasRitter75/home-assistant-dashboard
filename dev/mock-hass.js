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

export function mockHass(language = "en", onChange = () => {}) {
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

    // Weather entity for the "outside" place of the climate card
    addEntity(
        "weather.home",
        "cloudy",
        { temperature: 2.8, humidity: 92, temperature_unit: "°C", friendly_name: "Home" },
        {},
    );

    // Area without sensors: the card picker must not suggest it
    areas.hallway = { area_id: "hallway", name: "Hallway" };

    function setState(entityId, state, attributes = {}) {
        const previous = states[entityId];
        states[entityId] = entityState(entityId, state, { ...previous.attributes, ...attributes });
    }

    const hass = {
        states,
        entities,
        devices,
        areas,
        language,
        locale: { language, number_format: "language" },
        themes: { darkMode: false },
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
        async callService(domain, service, data) {
            console.log("callService", domain, service, data);
            // Like Home Assistant: a new states object, older hass objects stay unchanged
            states = { ...states };
            const targets = [data.entity_id].flat();
            for (const entityId of targets) {
                const current = states[entityId];
                if (domain === "light" && service === "turn_on") {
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
