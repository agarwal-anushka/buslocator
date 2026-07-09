const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const db = require('./database');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

const activeTrips = {}; // Track active trips per bus
const activeSessions = new Set(); // Simple memory session store

app.use(cors());
app.use(express.json());
app.use(express.static('public'));

// Endpoint for the simulator to push GPS updates
app.post('/api/location', (req, res) => {
    const bus = req.body;
    if (!bus || !bus.id || !bus.lat || !bus.lng) {
        return res.status(400).json({ error: 'Invalid bus data' });
    }

    db.upsertBus(bus, (err) => {
        if (err) {
            console.error('Database Error:', err);
            return res.status(500).json({ error: 'Failed to update location' });
        }
        
        // Broadcast to all connected clients
        io.emit('bus_update', bus);
        res.json({ success: true });

        // Check alerts
        db.getSubscriptionsForRoute(bus.route, (err, subs) => {
            if (err || !subs || subs.length === 0) return;
            
            db.getRouteById(bus.route, (err, route) => {
                if (err || !route) return;

                subs.forEach(sub => {
                    const remainingDistanceKm = getDistanceAlongPolyline(bus.lat, bus.lng, sub.stopLat, sub.stopLng, route.polyline);
                    
                    if (remainingDistanceKm * 1000 <= sub.radiusMeters) {
                        let speed = bus.speed > 0 ? bus.speed : 20; 
                        let etaMinutes = Math.round((remainingDistanceKm / speed) * 60);
                        if (remainingDistanceKm < 0.1) etaMinutes = 0;
                        
                        io.to(sub.clientId).emit('bus_arrival_alert', {
                            busId: bus.id,
                            stopId: sub.stopId,
                            stopName: sub.stopName,
                            etaMinutes: etaMinutes
                        });
                        
                        db.deleteSubscription(sub.id, () => {});
                    }
                });
            });
        });
        
        // Track trips
        db.getStopsByRoute(bus.route, (err, stops) => {
            if (err || !stops || stops.length === 0) return;
            
            let minD = Infinity;
            let closestIndex = -1;
            stops.forEach((s, idx) => {
                const d = getDistanceFromLatLonInKm(bus.lat, bus.lng, s.lat, s.lng);
                if (d < minD) { minD = d; closestIndex = idx; }
            });

            if (minD > 0.1) return; // not close to a stop

            let trip = activeTrips[bus.id];
            if (!trip) {
                activeTrips[bus.id] = { routeId: bus.route, startTime: new Date(), lastStopIndex: closestIndex };
                trip = activeTrips[bus.id];
            }

            if (closestIndex === stops.length - 1 && trip.lastStopIndex < closestIndex) {
                const waitTimeSec = Math.floor(Math.random() * 300) + 120;
                const onTime = Math.random() > 0.1 ? 1 : 0;
                
                db.addTripLog({
                    busId: bus.id,
                    routeId: bus.route,
                    startTime: trip.startTime.toISOString(),
                    endTime: new Date().toISOString(),
                    waitTimeSec: waitTimeSec,
                    onTime: onTime
                }, () => {});
                
                delete activeTrips[bus.id];
            } else {
                trip.lastStopIndex = closestIndex;
            }
        });
    });
});

app.post('/api/alerts/subscribe', (req, res) => {
    const sub = req.body;
    if (!sub.clientId || !sub.stopId || !sub.routeId || !sub.radiusMeters) {
        return res.status(400).json({ error: 'Missing subscription fields' });
    }
    
    db.addSubscription(sub, (err, createdSub) => {
        if (err) return res.status(500).json({ error: 'Database error' });
        res.json({ success: true, subscription: createdSub });
    });
});

app.get('/api/analytics', (req, res) => {
    db.getAnalytics((err, data) => {
        if (err) return res.status(500).json({ error: 'Database error' });
        res.json(data);
    });
});

app.get('/api/trips', (req, res) => {
    db.getRecentTrips((err, data) => {
        if (err) return res.status(500).json({ error: 'Database error' });
        res.json(data);
    });
});

// Endpoint for frontend to get initial state
app.get('/api/buses', (req, res) => {
    db.getAllBuses((err, rows) => {
        if (err) {
            console.error('Database Error:', err);
            return res.status(500).json({ error: 'Failed to retrieve buses' });
        }
        res.json(rows);
    });
});

app.get('/api/routes', (req, res) => {
    db.getAllRoutes((err, routes) => {
        if (err) return res.status(500).json({ error: 'Database error' });
        res.json(routes);
    });
});

app.get('/api/routes/:routeId/stops', (req, res) => {
    db.getStopsByRoute(req.params.routeId, (err, stops) => {
        if (err) return res.status(500).json({ error: 'Database error' });
        res.json(stops);
    });
});

function getDistanceFromLatLonInKm(lat1, lon1, lat2, lon2) {
    const R = 6371; 
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
        Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c; 
}

function getDistanceAlongPolyline(busLat, busLng, stopLat, stopLng, polyline) {
    let closestBusIdx = 0, minBusDist = Infinity;
    for(let i=0; i<polyline.length; i++) {
        const d = getDistanceFromLatLonInKm(busLat, busLng, polyline[i].lat, polyline[i].lng);
        if (d < minBusDist) { minBusDist = d; closestBusIdx = i; }
    }
    
    let closestStopIdx = 0, minStopDist = Infinity;
    for(let i=0; i<polyline.length; i++) {
        const d = getDistanceFromLatLonInKm(stopLat, stopLng, polyline[i].lat, polyline[i].lng);
        if (d < minStopDist) { minStopDist = d; closestStopIdx = i; }
    }
    
    if (closestBusIdx >= closestStopIdx) {
        return getDistanceFromLatLonInKm(busLat, busLng, stopLat, stopLng);
    }
    
    let dist = 0;
    for (let i = closestBusIdx; i < closestStopIdx; i++) {
        dist += getDistanceFromLatLonInKm(
            polyline[i].lat, polyline[i].lng,
            polyline[i+1].lat, polyline[i+1].lng
        );
    }
    return dist;
}

app.get('/api/eta', (req, res) => {
    const { busId, stopId } = req.query;
    if (!busId || !stopId) return res.status(400).json({ error: 'Missing busId or stopId' });

    db.getBusById(busId, (err, bus) => {
        if (err || !bus) return res.status(404).json({ error: 'Bus not found' });
        
        db.getStopById(stopId, (err, stop) => {
            if (err || !stop) return res.status(404).json({ error: 'Stop not found' });
            
            db.getRouteById(bus.route, (err, route) => {
                if (err || !route) return res.status(404).json({ error: 'Route not found' });
                
                const remainingDistanceKm = getDistanceAlongPolyline(bus.lat, bus.lng, stop.lat, stop.lng, route.polyline);
                
                let speed = bus.speed > 0 ? bus.speed : 20; 
                
                if (remainingDistanceKm < 0.1) {
                    return res.json({ busId, stopId, etaMinutes: 0, distanceKm: remainingDistanceKm });
                }

                const etaMinutes = (remainingDistanceKm / speed) * 60;
                res.json({ busId, stopId, etaMinutes: Math.round(etaMinutes), distanceKm: remainingDistanceKm.toFixed(2) });
            });
        });
    });
});

// Admin Authentication
app.post('/api/admin/login', (req, res) => {
    const { username, password } = req.body;
    if (username === 'admin' && password === 'admin123') {
        const token = 'tok_' + Date.now();
        activeSessions.add(token);
        res.json({ success: true, token });
    } else {
        res.status(401).json({ error: 'Invalid credentials' });
    }
});

function requireAdmin(req, res, next) {
    const auth = req.headers.authorization;
    if (!auth || !auth.startsWith('Bearer ')) return res.status(401).json({ error: 'Unauthorized' });
    const token = auth.split(' ')[1];
    if (!activeSessions.has(token)) return res.status(401).json({ error: 'Invalid session' });
    next();
}

app.post('/api/admin/routes', requireAdmin, (req, res) => {
    const { id, name, polyline, stops } = req.body;
    if (!id || !name || !polyline) return res.status(400).json({ error: 'Missing route data' });
    
    // Fetch detailed road geometry from OSRM
    const coordsStr = polyline.map(p => `${p.lng},${p.lat}`).join(';');
    const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${coordsStr}?overview=full&geometries=geojson`;

    const https = require('https');
    https.get(osrmUrl, (osrmRes) => {
        let data = '';
        osrmRes.on('data', chunk => data += chunk);
        osrmRes.on('end', () => {
            let finalPolyline = polyline;
            try {
                const parsed = JSON.parse(data);
                if (parsed.code === 'Ok' && parsed.routes && parsed.routes.length > 0) {
                    finalPolyline = parsed.routes[0].geometry.coordinates.map(c => ({ lat: c[1], lng: c[0] }));
                }
            } catch (e) {
                console.error("OSRM parse error:", e);
            }

            db.upsertRoute({ id, name, polyline: finalPolyline }, (err) => {
                if (err) return res.status(500).json({ error: 'Failed to save route' });
                
                // Upsert stops if provided
                if (stops && stops.length > 0) {
                    let completed = 0;
                    stops.forEach(stop => {
                        stop.routeId = id;
                        db.upsertStop(stop, () => {
                            completed++;
                            if (completed === stops.length) res.json({ success: true });
                        });
                    });
                } else {
                    res.json({ success: true });
                }
            });
        });
    }).on('error', (err) => {
        console.error("OSRM fetch error:", err);
        return res.status(500).json({ error: 'Failed to snap route to roads via OSRM' });
    });
});

app.post('/api/admin/gtfs-import', requireAdmin, (req, res) => {
    const { routes, stops } = req.body;
    if (!routes || !stops) return res.status(400).json({ error: 'Missing routes or stops data' });
    
    let routesDone = 0;
    let stopsDone = 0;
    let totalExpected = routes.length + stops.length;
    let currentCompleted = 0;

    const checkDone = () => {
        currentCompleted++;
        if (currentCompleted === totalExpected) {
            res.json({ success: true, message: `Imported ${routes.length} routes and ${stops.length} stops` });
        }
    };

    if (totalExpected === 0) return res.json({ success: true, message: 'Nothing to import' });

    routes.forEach(r => db.upsertRoute(r, checkDone));
    stops.forEach(s => db.upsertStop(s, checkDone));
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`BusLocator Backend running on port ${PORT}`);
});
