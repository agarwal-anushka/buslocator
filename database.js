const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const dbPath = path.resolve(__dirname, 'buslocator.db');
const db = new sqlite3.Database(dbPath);

// Initialize table
db.serialize(() => {
    db.run(`
        CREATE TABLE IF NOT EXISTS buses (
            id TEXT PRIMARY KEY,
            route TEXT,
            lat REAL,
            lng REAL,
            speed REAL,
            occupancy TEXT,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    `);
});

function upsertBus(bus, callback) {
    const query = `
        INSERT INTO buses (id, route, lat, lng, speed, occupancy, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
        ON CONFLICT(id) DO UPDATE SET
            route = excluded.route,
            lat = excluded.lat,
            lng = excluded.lng,
            speed = excluded.speed,
            occupancy = excluded.occupancy,
            updated_at = CURRENT_TIMESTAMP
    `;
    db.run(query, [bus.id, bus.route, bus.lat, bus.lng, bus.speed, bus.occupancy], callback);
}

function getAllBuses(callback) {
    db.all(`SELECT * FROM buses`, callback);
}

module.exports = {
    upsertBus,
    getAllBuses
};
