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

// --- Increment 2: Route & Stop Management ---
let currentRoutePolyline = null;
let currentStops = [];
let selectedStopId = null;
let etaInterval = null;

// Fetch and populate routes dropdown
fetch('/api/routes')
    .then(res => res.json())
    .then(routes => {
        const select = document.getElementById('route-select');
        routes.forEach(r => {
            const opt = document.createElement('option');
            opt.value = r.id;
            opt.textContent = `${r.id} - ${r.name}`;
            opt.dataset.polyline = JSON.stringify(r.polyline);
            select.appendChild(opt);
        });
    });

document.getElementById('route-select').addEventListener('change', (e) => {
    const routeId = e.target.value;
    const detailsPanel = document.getElementById('route-details');
    const title = document.getElementById('selected-route-name');
    const stopsList = document.getElementById('stops-list');
    
    // Reset selection
    selectedStopId = null;
    document.getElementById('eta-container').style.display = 'none';
    if (etaInterval) clearInterval(etaInterval);

    if (currentRoutePolyline) {
        map.removeLayer(currentRoutePolyline);
        currentRoutePolyline = null;
    }

    if (!routeId) {
        detailsPanel.style.display = 'none';
        return;
    }

    // Draw Polyline
    const selectedOpt = e.target.options[e.target.selectedIndex];
    title.textContent = selectedOpt.textContent;
    const polylinePts = JSON.parse(selectedOpt.dataset.polyline).map(p => [p.lat, p.lng]);
    
    currentRoutePolyline = L.polyline(polylinePts, { color: '#3b82f6', weight: 4, opacity: 0.8 }).addTo(map);
    map.fitBounds(currentRoutePolyline.getBounds());

    // Fetch and display stops
    fetch(`/api/routes/${routeId}/stops`)
        .then(res => res.json())
        .then(stops => {
            currentStops = stops;
            stopsList.innerHTML = '';
            stops.forEach(stop => {
                const stopEl = document.createElement('div');
                stopEl.className = 'stop-item';
                stopEl.textContent = `${stop.sequenceNo}. ${stop.name}`;
                stopEl.onclick = () => selectStop(stop.id, routeId, stopEl);
                stopsList.appendChild(stopEl);
            });
            detailsPanel.style.display = 'block';
        });
});

function selectStop(stopId, routeId, element) {
    selectedStopId = stopId;
    
    // Highlight selection
    document.querySelectorAll('.stop-item').forEach(el => el.classList.remove('selected'));
    element.classList.add('selected');
    
    const etaContainer = document.getElementById('eta-container');
    etaContainer.style.display = 'block';
    
    updateETAs(routeId, stopId);
    
    // Poll ETA every 5 seconds for the selected stop (as fallback)
    if (etaInterval) clearInterval(etaInterval);
    etaInterval = setInterval(() => updateETAs(routeId, stopId), 5000);
}

function updateETAs(routeId, stopId) {
    const etaResults = document.getElementById('eta-results');
    
    // Find all active buses on this route
    const activeBuses = Object.values(busDataCache).filter(b => b.route === routeId);
    
    if (activeBuses.length === 0) {
        etaResults.innerHTML = '<div class="eta-item"><span class="eta-bus">No active buses on this route.</span></div>';
        return;
    }
    
    etaResults.innerHTML = ''; // clear loading state
    
    activeBuses.forEach(bus => {
        fetch(`/api/eta?busId=${bus.id}&stopId=${stopId}`)
            .then(res => res.json())
            .then(data => {
                // To prevent multiple entries if fetch resolves out of order, we could id the elements,
                // but since we clear innerHTML above, we just append each.
                const item = document.createElement('div');
                item.className = 'eta-item';
                let timeText = data.etaMinutes === 0 ? 'Arriving' : `${data.etaMinutes} min`;
                item.innerHTML = `
                    <div class="eta-bus"><strong>${bus.id}</strong> <br> ${data.distanceKm} km away</div>
                    <div class="eta-time">${timeText}</div>
                `;
                etaResults.appendChild(item);
            })
            .catch(err => console.error('ETA fetch error', err));
    });
}

// React instantly to bus movement for ETA updates
socket.on('bus_update', (bus) => {
    if (selectedStopId) {
        const routeId = document.getElementById('route-select').value;
        if (bus.route === routeId) {
            updateETAs(routeId, selectedStopId);
        }
    }
});
