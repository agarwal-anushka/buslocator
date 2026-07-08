const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const dbPath = path.resolve(__dirname, 'buslocator.db');
const db = new sqlite3.Database(dbPath);

// Seed Data
const routeA = [
    { lat: 23.2166, lng: 77.4332 }, { lat: 23.2180, lng: 77.4350 }, { lat: 23.2200, lng: 77.4380 },
    { lat: 23.2225, lng: 77.4410 }, { lat: 23.2250, lng: 77.4435 }, { lat: 23.2280, lng: 77.4450 },
    { lat: 23.2320, lng: 77.4465 }, { lat: 23.2355, lng: 77.4450 }, { lat: 23.2380, lng: 77.4430 }
];

const routeB = [
    { lat: 23.2500, lng: 77.4000 }, { lat: 23.2480, lng: 77.4020 }, { lat: 23.2450, lng: 77.4050 },
    { lat: 23.2430, lng: 77.4080 }, { lat: 23.2410, lng: 77.4120 }, { lat: 23.2390, lng: 77.4160 }
];

const seedRoutes = [
    { id: 'RT-01', name: 'MP Nagar to BHEL', polyline: JSON.stringify(routeA) },
    { id: 'RT-42', name: 'Bhadbhada to Arera Colony', polyline: JSON.stringify(routeB) }
];

const seedStops = [
    // RT-01 stops
    { id: 'STP-101', routeId: 'RT-01', name: 'MP Nagar Zone 1', lat: 23.2166, lng: 77.4332, sequenceNo: 1 },
    { id: 'STP-102', routeId: 'RT-01', name: 'Board Office', lat: 23.2200, lng: 77.4380, sequenceNo: 2 },
    { id: 'STP-103', routeId: 'RT-01', name: 'Chetak Bridge', lat: 23.2250, lng: 77.4435, sequenceNo: 3 },
    { id: 'STP-104', routeId: 'RT-01', name: 'Govindpura', lat: 23.2320, lng: 77.4465, sequenceNo: 4 },
    { id: 'STP-105', routeId: 'RT-01', name: 'BHEL Gate', lat: 23.2355, lng: 77.4450, sequenceNo: 5 },
    { id: 'STP-106', routeId: 'RT-01', name: 'Jubilee Gate', lat: 23.2380, lng: 77.4430, sequenceNo: 6 },
    
    // RT-42 stops
    { id: 'STP-201', routeId: 'RT-42', name: 'Bhadbhada Chauraha', lat: 23.2500, lng: 77.4000, sequenceNo: 1 },
    { id: 'STP-202', routeId: 'RT-42', name: 'Depot Chauraha', lat: 23.2480, lng: 77.4020, sequenceNo: 2 },
    { id: 'STP-203', routeId: 'RT-42', name: 'Mata Mandir', lat: 23.2450, lng: 77.4050, sequenceNo: 3 },
    { id: 'STP-204', routeId: 'RT-42', name: 'MANIT Square', lat: 23.2430, lng: 77.4080, sequenceNo: 4 },
    { id: 'STP-205', routeId: 'RT-42', name: 'Arera Colony 1100 Qtr', lat: 23.2410, lng: 77.4120, sequenceNo: 5 },
    { id: 'STP-206', routeId: 'RT-42', name: 'Campion School', lat: 23.2390, lng: 77.4160, sequenceNo: 6 }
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
