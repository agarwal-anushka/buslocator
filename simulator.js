const http = require('http');

// A sample route in Bhopal (Arera Colony area)
const routeA = [
    { lat: 23.2166, lng: 77.4332 },
    { lat: 23.2180, lng: 77.4350 },
    { lat: 23.2200, lng: 77.4380 },
    { lat: 23.2225, lng: 77.4410 },
    { lat: 23.2250, lng: 77.4435 },
    { lat: 23.2280, lng: 77.4450 },
    { lat: 23.2320, lng: 77.4465 },
    { lat: 23.2355, lng: 77.4450 },
    { lat: 23.2380, lng: 77.4430 },
];

const routeB = [
    { lat: 23.2500, lng: 77.4000 },
    { lat: 23.2480, lng: 77.4020 },
    { lat: 23.2450, lng: 77.4050 },
    { lat: 23.2430, lng: 77.4080 },
    { lat: 23.2410, lng: 77.4120 },
    { lat: 23.2390, lng: 77.4160 },
];

let buses = [
    { id: 'BUS_MP04_1111', route: 'RT-01', routeIndex: 0, path: routeA, direction: 1, occupancy: 'LOW', lastOccupancyChange: Date.now() },
    { id: 'BUS_MP04_2222', route: 'RT-42', routeIndex: 0, path: routeB, direction: 1, occupancy: 'MODERATE', lastOccupancyChange: Date.now() },
    { id: 'BUS_MP04_3333', route: 'RT-01', routeIndex: 4, path: routeA, direction: -1, occupancy: 'FULL', lastOccupancyChange: Date.now() }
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
        const currentPoint = bus.path[bus.routeIndex];
        
        // Cycle occupancy every ~15 seconds
        if (Date.now() - bus.lastOccupancyChange > 15000) {
            const currentIndex = occupancyStates.indexOf(bus.occupancy);
            bus.occupancy = occupancyStates[(currentIndex + 1) % occupancyStates.length];
            bus.lastOccupancyChange = Date.now();
        }
        
        // Add a little randomness to speed and location for realism
        const speed = Math.floor(Math.random() * (45 - 20 + 1) + 20); // 20-45 km/h
        const jitterLat = (Math.random() - 0.5) * 0.0001;
        const jitterLng = (Math.random() - 0.5) * 0.0001;

        sendLocationUpdate({
            id: bus.id,
            route: bus.route,
            lat: currentPoint.lat + jitterLat,
            lng: currentPoint.lng + jitterLng,
            speed: speed,
            occupancy: bus.occupancy
        });

        // Move to next point
        bus.routeIndex += bus.direction;
        
        // Reverse direction at ends
        if (bus.routeIndex >= bus.path.length - 1) {
            bus.routeIndex = bus.path.length - 1;
            bus.direction = -1;
        } else if (bus.routeIndex <= 0) {
            bus.routeIndex = 0;
            bus.direction = 1;
        }
    });
}

console.log('Starting BusLocator GPS Simulator...');
// Simulate every 3 seconds
setInterval(simulate, 3000);
simulate(); // Initial trigger
