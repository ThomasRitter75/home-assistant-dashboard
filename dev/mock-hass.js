// Test data in the shape of the Home Assistant frontend `hass` object.
// All names are placeholders

const now = new Date().toISOString();

const rooms = [
    { area: "living_room", name: "Living room", temperature: 21.4, humidity: 47, co2: 1040 },
    { area: "bedroom", name: "Bedroom", temperature: 18.2, humidity: 63, co2: 620 },
    { area: "bathroom", name: "Bathroom", temperature: 22.9, humidity: 38 },
];

function sensorState(entityId, value, deviceClass, unit) {
    return {
        entity_id: entityId,
        state: String(value),
        attributes: { device_class: deviceClass, unit_of_measurement: unit },
        last_changed: now,
        last_updated: now,
    };
}

export function mockHass(language = "en") {
    const states = {};
    const entities = {};
    const devices = {};
    const areas = {};

    function addSensor(entityId, value, deviceClass, unit, registryEntry) {
        states[entityId] = sensorState(entityId, value, deviceClass, unit);
        entities[entityId] = { entity_id: entityId, ...registryEntry };
    }

    for (const room of rooms) {
        const deviceId = `device_${room.area}`;
        areas[room.area] = { area_id: room.area, name: room.name };
        devices[deviceId] = { id: deviceId, area_id: room.area };

        const onDevice = { device_id: deviceId };
        addSensor(
            `sensor.${room.area}_temperature`,
            room.temperature,
            "temperature",
            "°C",
            onDevice,
        );
        addSensor(`sensor.${room.area}_humidity`, room.humidity, "humidity", "%", onDevice);
        if (room.co2 !== undefined) {
            addSensor(`sensor.${room.area}_co2`, room.co2, "carbon_dioxide", "ppm", onDevice);
        }
    }

    // Second temperature sensor in the living room. It sorts first but is
    // unavailable, so the automatic choice must skip it
    addSensor("sensor.living_room_a_temperature", "unavailable", "temperature", "°C", {
        area_id: "living_room",
    });

    // Area without sensors: the card picker must not suggest it
    areas.hallway = { area_id: "hallway", name: "Hallway" };

    return {
        states,
        entities,
        devices,
        areas,
        language,
        locale: { language, number_format: "language" },
        themes: { darkMode: false },
        async callService(domain, service, data) {
            console.log("callService", domain, service, data);
        },
    };
}
