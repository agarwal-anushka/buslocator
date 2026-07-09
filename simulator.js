const http = require('http');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const dbPath = path.resolve(__dirname, 'buslocator.db');
const db = new sqlite3.Database(dbPath);

let buses = [
    { id: 'BUS_MP07_1111', route: 'RT-01', routeIndex: 0, progress: 0, path: [], direction: 1, occupancy: 'LOW', lastOccupancyChange: Date.now() },
    { id: 'BUS_MP07_2222', route: 'RT-42', routeIndex: 0, progress: 0, path: [], direction: 1, occupancy: 'MODERATE', lastOccupancyChange: Date.now() },
    { id: 'BUS_MP07_3333', route: 'RT-01', routeIndex: 40, progress: 0, path: [], direction: -1, occupancy: 'FULL', lastOccupancyChange: Date.now() },
    { id: 'BUS_MP07_0671', route: 'RT-07', routeIndex: 0, progress: 0, path: [], direction: 1, occupancy: 'MODERATE', lastOccupancyChange: Date.now() }
];

const occupancyStates = ['LOW', 'MODERATE', 'FULL'];

function sendLocationUpdate(busData) {
    const data = JSON.stringify(busData);
    const options = {
        hostname: 'localhost',
        port: 3000,
        path: '/api/location',
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Content-Length': data.length
        }
    };

    const req = http.request(options, (res) => {
        if (res.statusCode !== 200) {
            console.log(`Failed to update ${busData.id} - Status: ${res.statusCode}`);
        }
    });

    req.on('error', (error) => {
        console.error(`Error sending data for ${busData.id}:`, error.message);
    });

    req.write(data);
    req.end();
}

function simulate() {
    buses.forEach(bus => {
        if (!bus.path || bus.path.length === 0) return; // Wait until routes loaded
        
        let targetIndex = bus.routeIndex + bus.direction;
        if (targetIndex >= bus.path.length) {
            bus.direction = -1;
            targetIndex = bus.routeIndex - 1;
        } else if (targetIndex < 0) {
            bus.direction = 1;
            targetIndex = 1;
        }

        const p1 = bus.path[bus.routeIndex];
        const p2 = bus.path[targetIndex];
        
        if (Date.now() - bus.lastOccupancyChange > 15000) {
            const currentIndex = occupancyStates.indexOf(bus.occupancy);
            bus.occupancy = occupancyStates[(currentIndex + 1) % occupancyStates.length];
            bus.lastOccupancyChange = Date.now();
        }
        
        // Keep speed relatively stable to prevent massive ETA fluctuations
        if (!bus.speed) {
            bus.speed = Math.floor(Math.random() * (45 - 20 + 1) + 20); // 20-45 km/h
        } else if (Math.random() < 0.1) {
            // 10% chance to adjust speed slightly
            bus.speed = Math.max(20, Math.min(45, bus.speed + (Math.random() * 4 - 2)));
        }
        
        // Presentation Multiplier: Physically move the bus 15x faster on the map, 
        // while continuing to report realistic km/h speed to the backend for accurate ETA text.
        const SIMULATION_MULTIPLIER = 15;
        let distanceToTravel = (bus.speed * SIMULATION_MULTIPLIER) / 3600; // km to travel in this 1 second tick
        
        if (bus.progress === undefined) bus.progress = 0;

        // Consume distance smoothly across densely packed road points
        while (distanceToTravel > 0) {
            let targetIndex = bus.routeIndex + bus.direction;
            if (targetIndex >= bus.path.length) {
                bus.direction = -1;
                targetIndex = bus.routeIndex - 1;
            } else if (targetIndex < 0) {
                bus.direction = 1;
                targetIndex = 1;
            }

            const p1 = bus.path[bus.routeIndex];
            const p2 = bus.path[targetIndex];
            
            const dLat = p2.lat - p1.lat;
            const dLng = p2.lng - p1.lng;
            const segmentDist = Math.sqrt(dLat*dLat + dLng*dLng) * 111; 
            
            const distRemainingInSegment = segmentDist * (1 - bus.progress);
            
            if (distanceToTravel >= distRemainingInSegment) {
                // Bus consumes this entire remaining segment and needs to keep moving
                distanceToTravel -= distRemainingInSegment;
                bus.routeIndex = targetIndex;
                bus.progress = 0;
                
                // Prevent infinite loops if points are exactly identical (dist 0)
                if (segmentDist < 0.00001) {
                    distanceToTravel -= 0.0001;
                }
            } else {
                // Bus stops within this segment
                const progressStep = segmentDist > 0 ? distanceToTravel / segmentDist : 1;
                bus.progress += progressStep;
                distanceToTravel = 0; // Done moving for this tick
            }
        }
        
        // Calculate exact visual lat/lng based on final progress
        let displayTarget = bus.routeIndex + bus.direction;
        if (displayTarget >= bus.path.length) displayTarget = bus.path.length - 1;
        if (displayTarget < 0) displayTarget = 0;
        
        const finalP1 = bus.path[bus.routeIndex];
        const finalP2 = bus.path[displayTarget];
        
        const currentLat = finalP1.lat + (finalP2.lat - finalP1.lat) * bus.progress;
        const currentLng = finalP1.lng + (finalP2.lng - finalP1.lng) * bus.progress;

        sendLocationUpdate({
            id: bus.id,
            route: bus.route,
            lat: currentLat,
            lng: currentLng,
            speed: bus.speed,
            occupancy: bus.occupancy
        });
    });
}

// Load routes from DB before starting simulation
db.all(`SELECT id, polyline FROM routes`, (err, rows) => {
    if (err) {
        console.error("Failed to load routes from DB for simulator:", err);
        return;
    }
    
    rows.forEach(row => {
        try {
            const pathArr = JSON.parse(row.polyline);
            buses.forEach(bus => {
                if (bus.route === row.id) {
                    bus.path = pathArr;
                    // Reset index if it's out of bounds after a route update
                    if (bus.routeIndex >= pathArr.length) {
                        bus.routeIndex = 0;
                    }
                }
            });
        } catch(e) {
            console.error("Failed parsing route:", row.id);
        }
    });
    
    console.log('Starting BusLocator GPS Simulator (Dynamic DB Paths)...');
    setInterval(simulate, 1000);
    simulate(); // Initial trigger
});
