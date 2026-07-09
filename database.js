const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const dbPath = path.resolve(__dirname, 'buslocator.db');
const db = new sqlite3.Database(dbPath);

// Seed Data
const routeA = [
    { lat: 26.1724, lng: 78.1882 }, { lat: 26.1780, lng: 78.1850 }, { lat: 26.1850, lng: 78.1820 },
    { lat: 26.1910, lng: 78.1750 }, { lat: 26.1970, lng: 78.1690 }, { lat: 26.2010, lng: 78.1630 },
    { lat: 26.2050, lng: 78.1580 }, { lat: 26.2170, lng: 78.1610 }, { lat: 26.2290, lng: 78.1650 }
];

const routeB = [
    { lat: 26.1724, lng: 78.1882 }, { lat: 26.1820, lng: 78.1870 }, { lat: 26.1900, lng: 78.1850 },
    { lat: 26.2030, lng: 78.1800 }, { lat: 26.2160, lng: 78.1750 }, { lat: 26.2170, lng: 78.1780 },
    { lat: 26.2180, lng: 78.1820 }, { lat: 26.2190, lng: 78.1860 }, { lat: 26.2200, lng: 78.1900 }
];

const routeC = [
    { lat: 26.1724, lng: 78.1882 },
    { lat: 26.1975, lng: 78.1632 },
    { lat: 26.2025, lng: 78.1610 },
    { lat: 26.2050, lng: 78.1600 },
    { lat: 26.2080, lng: 78.1620 },
    { lat: 26.2110, lng: 78.1650 },
    { lat: 26.2130, lng: 78.1670 },
    { lat: 26.2200, lng: 78.1750 },
    { lat: 26.2080, lng: 78.1710 },
    { lat: 26.1960, lng: 78.1770 },
    { lat: 26.1724, lng: 78.1882 }
];

const seedRoutes = [
    { id: 'RT-01', name: 'ITM Gwalior to Gwalior Fort', polyline: JSON.stringify(routeA) },
    { id: 'RT-42', name: 'ITM Gwalior to DB City Mall', polyline: JSON.stringify(routeB) },
    { id: 'RT-07', name: 'ITM Gwalior to Ram Mandir Loop', polyline: JSON.stringify(routeC) }
];

const seedStops = [
    // RT-01 stops
    { id: 'STP-101', routeId: 'RT-01', name: 'ITM Gwalior Sitholi', lat: 26.1724, lng: 78.1882, sequenceNo: 1 },
    { id: 'STP-102', routeId: 'RT-01', name: 'Naka Chandravadni', lat: 26.1850, lng: 78.1820, sequenceNo: 2 },
    { id: 'STP-103', routeId: 'RT-01', name: 'Jai Vilas Palace', lat: 26.1970, lng: 78.1690, sequenceNo: 3 },
    { id: 'STP-104', routeId: 'RT-01', name: 'Maharaj Bada', lat: 26.2050, lng: 78.1580, sequenceNo: 4 },
    { id: 'STP-105', routeId: 'RT-01', name: 'Gwalior Fort', lat: 26.2290, lng: 78.1650, sequenceNo: 5 },
    
    // RT-42 stops
    { id: 'STP-201', routeId: 'RT-42', name: 'ITM Gwalior Sitholi', lat: 26.1724, lng: 78.1882, sequenceNo: 1 },
    { id: 'STP-202', routeId: 'RT-42', name: 'Jhansi Road', lat: 26.1900, lng: 78.1850, sequenceNo: 2 },
    { id: 'STP-203', routeId: 'RT-42', name: 'Railway Station', lat: 26.2160, lng: 78.1750, sequenceNo: 3 },
    { id: 'STP-204', routeId: 'RT-42', name: 'DD Nagar', lat: 26.2180, lng: 78.1820, sequenceNo: 4 },
    { id: 'STP-205', routeId: 'RT-42', name: 'DB City Mall', lat: 26.2200, lng: 78.1900, sequenceNo: 5 },
    
    // RT-07 stops
    { id: 'STP-301', routeId: 'RT-07', name: 'ITM Gwalior Sitholi', lat: 26.1724, lng: 78.1882, sequenceNo: 1 },
    { id: 'STP-302', routeId: 'RT-07', name: 'Aamkho', lat: 26.1975, lng: 78.1632, sequenceNo: 2 },
    { id: 'STP-303', routeId: 'RT-07', name: 'KRG', lat: 26.2025, lng: 78.1610, sequenceNo: 3 },
    { id: 'STP-304', routeId: 'RT-07', name: 'Roxy', lat: 26.2050, lng: 78.1600, sequenceNo: 4 },
    { id: 'STP-305', routeId: 'RT-07', name: 'Scout', lat: 26.2080, lng: 78.1620, sequenceNo: 5 },
    { id: 'STP-306', routeId: 'RT-07', name: 'Sarafa Bazar', lat: 26.2110, lng: 78.1650, sequenceNo: 6 },
    { id: 'STP-307', routeId: 'RT-07', name: 'Ram Mandir', lat: 26.2130, lng: 78.1670, sequenceNo: 7 },
    { id: 'STP-308', routeId: 'RT-07', name: 'ITM Gwalior', lat: 26.1724, lng: 78.1882, sequenceNo: 8 }
];

// Initialize tables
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

    db.run(`
        CREATE TABLE IF NOT EXISTS routes (
            id TEXT PRIMARY KEY,
            name TEXT,
            polyline TEXT
        )
    `);

    db.run(`
        CREATE TABLE IF NOT EXISTS stops (
            id TEXT PRIMARY KEY,
            routeId TEXT,
            name TEXT,
            lat REAL,
            lng REAL,
            sequenceNo INTEGER,
            FOREIGN KEY(routeId) REFERENCES routes(id)
        )
    `);

    db.run(`
        CREATE TABLE IF NOT EXISTS alert_subscriptions (
            id TEXT PRIMARY KEY,
            clientId TEXT,
            stopId TEXT,
            routeId TEXT,
            radiusMeters INTEGER,
            channel TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    `);

    db.run(`
        CREATE TABLE IF NOT EXISTS trip_logs (
            tripId TEXT PRIMARY KEY,
            busId TEXT,
            routeId TEXT,
            startTime DATETIME,
            endTime DATETIME,
            waitTimeSec INTEGER,
            onTime INTEGER
        )
    `);

    db.run(`
        CREATE TABLE IF NOT EXISTS administrators (
            adminId TEXT PRIMARY KEY,
            name TEXT,
            role TEXT
        )
    `);

    // Insert seed data if empty
    db.get('SELECT COUNT(*) as count FROM routes', (err, row) => {
        if (row && row.count === 0) {
            const insertRoute = db.prepare('INSERT INTO routes (id, name, polyline) VALUES (?, ?, ?)');
            seedRoutes.forEach(r => insertRoute.run(r.id, r.name, r.polyline));
            insertRoute.finalize();
            
            const insertStop = db.prepare('INSERT INTO stops (id, routeId, name, lat, lng, sequenceNo) VALUES (?, ?, ?, ?, ?, ?)');
            seedStops.forEach(s => insertStop.run(s.id, s.routeId, s.name, s.lat, s.lng, s.sequenceNo));
            insertStop.finalize();
        }
    });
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

function getBusById(id, callback) {
    db.get(`SELECT * FROM buses WHERE id = ?`, [id], callback);
}

function getAllRoutes(callback) {
    db.all(`SELECT * FROM routes`, (err, rows) => {
        if (err) return callback(err);
        const parsed = rows.map(r => ({...r, polyline: JSON.parse(r.polyline)}));
        callback(null, parsed);
    });
}

function getStopsByRoute(routeId, callback) {
    db.all(`SELECT * FROM stops WHERE routeId = ? ORDER BY sequenceNo ASC`, [routeId], callback);
}

function getStopById(stopId, callback) {
    db.get(`SELECT * FROM stops WHERE id = ?`, [stopId], callback);
}

function getRouteById(routeId, callback) {
    db.get(`SELECT * FROM routes WHERE id = ?`, [routeId], (err, row) => {
        if (err || !row) return callback(err, null);
        row.polyline = JSON.parse(row.polyline);
        callback(null, row);
    });
}

function addSubscription(sub, callback) {
    const id = 'SUB-' + Date.now() + '-' + Math.floor(Math.random() * 1000);
    const query = `
        INSERT INTO alert_subscriptions (id, clientId, stopId, routeId, radiusMeters, channel)
        VALUES (?, ?, ?, ?, ?, ?)
    `;
    db.run(query, [id, sub.clientId, sub.stopId, sub.routeId, sub.radiusMeters, sub.channel], function(err) {
        if (err) return callback(err);
        callback(null, { id, ...sub });
    });
}

function getSubscriptionsForRoute(routeId, callback) {
    db.all(`
        SELECT a.*, s.name as stopName, s.lat as stopLat, s.lng as stopLng 
        FROM alert_subscriptions a
        JOIN stops s ON a.stopId = s.id
        WHERE a.routeId = ?
    `, [routeId], callback);
}

function deleteSubscription(id, callback) {
    db.run(`DELETE FROM alert_subscriptions WHERE id = ?`, [id], callback);
}

function addTripLog(trip, callback) {
    const tripId = 'TRP-' + Date.now() + '-' + Math.floor(Math.random() * 1000);
    const query = `
        INSERT INTO trip_logs (tripId, busId, routeId, startTime, endTime, waitTimeSec, onTime)
        VALUES (?, ?, ?, ?, ?, ?, ?)
    `;
    db.run(query, [tripId, trip.busId, trip.routeId, trip.startTime, trip.endTime, trip.waitTimeSec, trip.onTime], callback);
}

function getRecentTrips(callback) {
    db.all(`SELECT * FROM trip_logs ORDER BY endTime DESC LIMIT 50`, callback);
}

function getAnalytics(callback) {
    db.get(`
        SELECT 
            AVG(waitTimeSec) as avgWaitTime,
            AVG(onTime) * 100 as onTimePercent
        FROM trip_logs
    `, (err, stats) => {
        if (err) return callback(err);
        
        db.all(`
            SELECT routeId, COUNT(*) as tripCount 
            FROM trip_logs 
            GROUP BY routeId 
            ORDER BY tripCount DESC
        `, (err, routes) => {
            if (err) return callback(err);
            callback(null, {
                avgWaitTime: stats.avgWaitTime || 0,
                onTimePercent: stats.onTimePercent || 0,
                mostUsedRoutes: routes
            });
        });
    });
}

function upsertRoute(route, callback) {
    db.run(
        `INSERT INTO routes (id, name, polyline) VALUES (?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET name=excluded.name, polyline=excluded.polyline`,
        [route.id, route.name, typeof route.polyline === 'string' ? route.polyline : JSON.stringify(route.polyline)],
        callback
    );
}

function deleteRoute(id, callback) {
    db.run(`DELETE FROM routes WHERE id = ?`, [id], (err) => {
        if (err) return callback(err);
        db.run(`DELETE FROM stops WHERE routeId = ?`, [id], callback);
    });
}

function upsertStop(stop, callback) {
    db.run(
        `INSERT INTO stops (id, routeId, name, lat, lng, sequenceNo) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET routeId=excluded.routeId, name=excluded.name, lat=excluded.lat, lng=excluded.lng, sequenceNo=excluded.sequenceNo`,
        [stop.id, stop.routeId, stop.name, stop.lat, stop.lng, stop.sequenceNo],
        callback
    );
}

module.exports = {
    upsertBus,
    getAllBuses,
    getBusById,
    getAllRoutes,
    getStopsByRoute,
    getStopById,
    getRouteById,
    addSubscription,
    getSubscriptionsForRoute,
    deleteSubscription,
    addTripLog,
    getRecentTrips,
    getAnalytics,
    upsertRoute,
    deleteRoute,
    upsertStop
};
