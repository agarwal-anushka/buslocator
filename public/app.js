// Map Initialization
// Centered around Bhopal, India as per SRS context
const map = L.map('map', {
    zoomControl: false,
    attributionControl: false
}).setView([23.235, 77.425], 13);

L.control.zoom({
    position: 'bottomleft'
}).addTo(map);

// Add OpenStreetMap tiles
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
}).addTo(map);

// Store markers and bus data
const busMarkers = {};
const busDataCache = {};

// Custom Icon factory
function createBusIcon(route) {
    return L.divIcon({
        className: 'bus-marker',
        html: `<div class="bus-marker-icon">${route.replace('RT-', '')}</div>`,
        iconSize: [36, 36],
        iconAnchor: [18, 18]
    });
}

function updateBusList() {
    const list = document.getElementById('bus-list');
    list.innerHTML = '';
    
    Object.values(busDataCache).forEach(bus => {
        const card = document.createElement('div');
        card.className = 'bus-card';
        card.innerHTML = `
            <div class="bus-info">
                <span class="bus-id">${bus.id}</span>
                <span class="bus-route">${bus.route}</span>
            </div>
            <div class="bus-speed">
                ${Math.round(bus.speed)} km/h
            </div>
        `;
        list.appendChild(card);
    });
}

function updateBusMarker(bus) {
    busDataCache[bus.id] = bus;
    
    if (busMarkers[bus.id]) {
        // Smoothly animate to new position
        busMarkers[bus.id].setLatLng([bus.lat, bus.lng]);
    } else {
        // Create new marker
        const marker = L.marker([bus.lat, bus.lng], {
            icon: createBusIcon(bus.route)
        }).addTo(map);
        
        // Add popup
        marker.bindPopup(`
            <div style="font-family: 'Inter', sans-serif;">
                <strong>${bus.id}</strong><br>
                Route: ${bus.route}<br>
                Speed: ${Math.round(bus.speed)} km/h<br>
                Status: Live
            </div>
        `);
        
        busMarkers[bus.id] = marker;
    }
    
    updateBusList();
}

// Socket.IO Connection
const socket = io();
const statusEl = document.getElementById('connection-status');

socket.on('connect', () => {
    statusEl.textContent = 'Live • Connected';
    statusEl.style.color = '#10b981';
});

socket.on('disconnect', () => {
    statusEl.textContent = 'Disconnected';
    statusEl.style.color = '#ef4444';
});

// Listen for live updates
socket.on('bus_update', (bus) => {
    updateBusMarker(bus);
});

// Fetch initial state
fetch('/api/buses')
    .then(res => res.json())
    .then(buses => {
        buses.forEach(updateBusMarker);
    })
    .catch(err => console.error('Failed to fetch initial buses:', err));
