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
        lights: ["ceiling", "floor_lamp"],
        fan: true,
    },
    {
        area: "bedroom",
        name: "Bedroom",
        temperature: 18.2,
        humidity: 63,
        co2: 620,
        heating: { state: "heat", action: "idle", preset: "sleep", windowOpen: true },
        lights: ["bedside"],
    },
    {
        area: "bathroom",
        name: "Bathroom",
        temperature: 22.9,
        humidity: 38,
        heating: { state: "off", action: "off", preset: "none", windowOpen: false },
        lights: ["mirror"],
    },
];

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
    const states = {};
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
            addEntity(`light.${room.area}_${light}`, "off", {}, { area_id: room.area });
        }
        if (room.fan) {
            addEntity(`fan.${room.area}`, "off", { percentage_step: 25 }, { area_id: room.area });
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
        async callService(domain, service, data) {
            console.log("callService", domain, service, data);
            const targets = [data.entity_id].flat();
            for (const entityId of targets) {
                const current = states[entityId];
                if (service === "turn_on" || service === "turn_off") {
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
            onChange({ ...hass, states: { ...states } });
        },
    };
    return hass;
}
