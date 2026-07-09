// Map Initialization
// Centered around Bhopal, India as per SRS context
const map = L.map('map', {
    zoomControl: false,
    attributionControl: false,
    scrollWheelZoom: false
}).setView([26.2000, 78.1750], 13);

// Custom trackpad scroll handling (Pan instead of Zoom)
document.getElementById('map').addEventListener('wheel', function (e) {
    e.preventDefault();
    if (e.ctrlKey) {
        // Pinch-to-zoom on trackpad (sends ctrlKey=true on Windows)
        const zoomDelta = e.deltaY > 0 ? -0.5 : 0.5;
        const mousePoint = map.mouseEventToContainerPoint(e);
        const latlng = map.containerPointToLatLng(mousePoint);
        map.setZoomAround(latlng, map.getZoom() + zoomDelta, { animate: false });
    } else {
        // Two-finger slide to pan
        map.panBy([e.deltaX, e.deltaY], { animate: false });
    }
}, { passive: false });

L.control.zoom({
    position: 'bottomleft'
}).addTo(map);

// Add premium map tiles
const streetLayer = L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {
    maxZoom: 19,
    subdomains: 'abcd',
});

const satelliteLayer = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
    maxZoom: 19,
});

streetLayer.addTo(map); // default

const baseMaps = {
    "Street View": streetLayer,
    "Satellite View": satelliteLayer
};

L.control.layers(baseMaps, null, { position: 'bottomleft', collapsed: false }).addTo(map);

// Store markers and bus data
const busMarkers = {};
const busDataCache = {};

// Custom Icon factory
function getOccupancyClass(occ) {
    if (occ === 'LOW') return 'occ-low';
    if (occ === 'MODERATE') return 'occ-mod';
    if (occ === 'FULL') return 'occ-full';
    return 'occ-low';
}

function createBusIcon(bus) {
    const occClass = getOccupancyClass(bus.occupancy);
    return L.divIcon({
        className: 'bus-marker',
        html: `<div class="bus-marker-icon ${occClass}">${bus.route.replace('RT-', '')}</div>`,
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
            <div style="text-align: right;">
                <div class="bus-speed" style="margin-bottom: 4px;">${Math.round(bus.speed)} km/h</div>
                <div class="occ-badge ${getOccupancyClass(bus.occupancy)}">${bus.occupancy}</div>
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
        busMarkers[bus.id].setIcon(createBusIcon(bus));
        
        // Update popup content
        busMarkers[bus.id].getPopup().setContent(`
            <div style="font-family: 'Inter', sans-serif;">
                <strong>${bus.id}</strong><br>
                Route: ${bus.route}<br>
                Speed: ${Math.round(bus.speed)} km/h<br>
                Occupancy: ${bus.occupancy}<br>
                Status: Live
            </div>
        `);
    } else {
        // Create new marker
        const marker = L.marker([bus.lat, bus.lng], {
            icon: createBusIcon(bus)
        }).addTo(map);
        
        // Add popup
        marker.bindPopup(`
            <div style="font-family: 'Inter', sans-serif;">
                <strong>${bus.id}</strong><br>
                Route: ${bus.route}<br>
                Speed: ${Math.round(bus.speed)} km/h<br>
                Occupancy: ${bus.occupancy}<br>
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
let currentStopMarkers = [];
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
        
        // Auto-select the first route
        if (routes.length > 0) {
            select.value = routes[0].id;
            select.dispatchEvent(new Event('change'));
        }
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
    
    if (currentStopMarkers.length > 0) {
        currentStopMarkers.forEach(m => map.removeLayer(m));
        currentStopMarkers = [];
    }

    if (!routeId) {
        document.getElementById('empty-state-prompt').style.display = 'block';
        detailsPanel.style.display = 'none';
        stopsList.style.display = 'none';
        return;
    }
    
    document.getElementById('empty-state-prompt').style.display = 'none';
    detailsPanel.style.display = 'block';
    stopsList.style.display = 'block';

    // Draw Polyline
    const selectedOpt = e.target.options[e.target.selectedIndex];
    title.textContent = selectedOpt.textContent;
    const polylinePts = JSON.parse(selectedOpt.dataset.polyline).map(p => [p.lat, p.lng]);
    
    currentRoutePolyline = L.polyline(polylinePts, { color: '#3b82f6', weight: 4, opacity: 0.8 }).addTo(map);
    
    // Ensure map is fully rendered before fitting bounds
    setTimeout(() => {
        map.invalidateSize();
        map.fitBounds(currentRoutePolyline.getBounds(), { padding: [30, 30] });
    }, 300);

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
                
                // Add Map Marker for Stop
                const marker = L.marker([stop.lat, stop.lng], {
                    icon: L.divIcon({
                        className: 'stop-marker-icon',
                        html: `<div style="background: white; border: 3px solid #3b82f6; border-radius: 50%; width: 14px; height: 14px; box-shadow: 0 2px 5px rgba(0,0,0,0.3);"></div>`,
                        iconSize: [14, 14],
                        iconAnchor: [7, 7]
                    })
                }).bindTooltip(stop.name, {
                    permanent: true,
                    direction: 'top',
                    offset: [0, -10],
                    className: 'stop-tooltip'
                }).addTo(map);
                
                marker.on('click', () => selectStop(stop.id, routeId, stopEl));
                currentStopMarkers.push(marker);
            });
        });
});

function selectStop(stopId, routeId, element) {
    selectedStopId = stopId;
    
    // Highlight selection
    document.querySelectorAll('.stop-item').forEach(el => el.classList.remove('selected'));
    element.classList.add('selected');
    
    document.getElementById('eta-container').style.display = 'block';
    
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
                
                let dist = parseFloat(data.distanceKm);
                let distanceHtml = "";
                if (dist < 0.05) {
                    distanceHtml = "Arriving now";
                    timeText = "Arriving";
                } else {
                    distanceHtml = `${dist.toFixed(2)} km away`;
                }

                item.innerHTML = `
                    <div class="eta-bus"><strong>${bus.id}</strong> <br> ${distanceHtml}</div>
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

// Toast notification function
function showToast(title, message) {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.innerHTML = `<strong>${title}</strong><br>${message}`;
    container.appendChild(toast);
    
    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transition = 'opacity 0.3s';
        setTimeout(() => toast.remove(), 300);
    }, 8000);
}

// Handle Alert Subscription
document.getElementById('subscribe-btn').addEventListener('click', () => {
    if (!selectedStopId) {
        alert('Please select a stop first.');
        return;
    }
    
    const routeId = document.getElementById('route-select').value;
    const radiusMeters = document.getElementById('alert-radius').value;
    
    fetch('/api/alerts/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            clientId: socket.id,
            stopId: selectedStopId,
            routeId: routeId,
            radiusMeters: parseInt(radiusMeters),
            channel: 'PUSH'
        })
    })
    .then(res => res.json())
    .then(data => {
        if (data.success) {
            showToast('Subscription Active', `You will be alerted when a bus is within ${radiusMeters}m of this stop.`);
        }
    })
    .catch(err => console.error('Subscription error:', err));
});

socket.on('bus_arrival_alert', (alertData) => {
    showToast('🚌 Bus Arriving!', `Bus ${alertData.busId} is arriving at ${alertData.stopName} in ${alertData.etaMinutes} min.`);
});

// Navigation & Analytics
document.getElementById('nav-map').addEventListener('click', () => {
    document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
    document.getElementById('nav-map').classList.add('active');
    
    document.getElementById('map-view').style.display = 'block';
    document.getElementById('analytics-view').style.display = 'none';
    document.getElementById('admin-view').style.display = 'none';
});

document.getElementById('nav-analytics').addEventListener('click', () => {
    document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
    document.getElementById('nav-analytics').classList.add('active');
    
    document.getElementById('map-view').style.display = 'none';
    document.getElementById('analytics-view').style.display = 'flex';
    document.getElementById('admin-view').style.display = 'none';
    loadAnalytics();
});

document.getElementById('refresh-analytics').addEventListener('click', loadAnalytics);

let chartInstance = null;

function loadAnalytics() {
    fetch('/api/analytics')
        .then(res => res.json())
        .then(data => {
            document.getElementById('stat-wait-time').textContent = Math.round(data.avgWaitTime / 60) + ' min';
            document.getElementById('stat-on-time').textContent = Math.round(data.onTimePercent) + '%';
            
            const totalTrips = data.mostUsedRoutes.reduce((acc, curr) => acc + curr.tripCount, 0);
            document.getElementById('stat-total-trips').textContent = totalTrips;
            
            updateChart(data.mostUsedRoutes);
        })
        .catch(err => console.error('Analytics error:', err));
        
    fetch('/api/trips')
        .then(res => res.json())
        .then(trips => {
            const tbody = document.getElementById('trips-tbody');
            tbody.innerHTML = '';
            trips.forEach(trip => {
                const duration = Math.round((new Date(trip.endTime) - new Date(trip.startTime)) / 60000);
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td>${trip.tripId.substring(0, 10)}...</td>
                    <td>${trip.busId}</td>
                    <td>${trip.routeId}</td>
                    <td>${duration}</td>
                    <td>${Math.round(trip.waitTimeSec / 60)} min</td>
                `;
                tbody.appendChild(tr);
            });
        })
        .catch(err => console.error('Trips error:', err));
}

function updateChart(routesData) {
    const ctx = document.getElementById('routesChart').getContext('2d');
    
    if (chartInstance) {
        chartInstance.destroy();
    }
    
    chartInstance = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: routesData.map(r => r.routeId),
            datasets: [{
                label: 'Trips Completed',
                data: routesData.map(r => r.tripCount),
                backgroundColor: 'rgba(59, 130, 246, 0.5)',
                borderColor: '#3b82f6',
                borderWidth: 1
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
                y: { beginAtZero: true, grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { color: '#94a3b8', stepSize: 1 } },
                x: { grid: { display: false }, ticks: { color: '#94a3b8' } }
            },
            plugins: {
                legend: { labels: { color: '#f8fafc' } }
            }
        }
    });
}

// --- Admin Portal Logic ---
let adminToken = null;

document.getElementById('nav-admin').addEventListener('click', () => {
    document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
    document.getElementById('nav-admin').classList.add('active');
    
    document.getElementById('map-view').style.display = 'none';
    document.getElementById('analytics-view').style.display = 'none';
    document.getElementById('admin-view').style.display = 'flex';
    
    if (adminToken) {
        document.getElementById('admin-login-panel').style.display = 'none';
        document.getElementById('admin-dashboard-panel').style.display = 'flex';
        loadAdminRoutes();
    } else {
        document.getElementById('admin-login-panel').style.display = 'flex';
        document.getElementById('admin-dashboard-panel').style.display = 'none';
    }
});

document.getElementById('admin-login-btn').addEventListener('click', () => {
    const user = document.getElementById('admin-username').value;
    const pass = document.getElementById('admin-password').value;
    const errEl = document.getElementById('admin-login-err');
    
    fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: user, password: pass })
    })
    .then(res => res.json())
    .then(data => {
        if (data.success) {
            adminToken = data.token;
            document.getElementById('admin-login-panel').style.display = 'none';
            document.getElementById('admin-dashboard-panel').style.display = 'flex';
            errEl.style.display = 'none';
            loadAdminRoutes();
        } else {
            errEl.textContent = data.error;
            errEl.style.display = 'block';
        }
    });
});

function loadAdminRoutes() {
    fetch('/api/routes')
        .then(res => res.json())
        .then(routes => {
            const tbody = document.getElementById('admin-routes-tbody');
            tbody.innerHTML = '';
            routes.forEach(route => {
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td>${route.id}</td>
                    <td>${route.name}</td>
                `;
                tbody.appendChild(tr);
            });
        });
}

document.getElementById('gtfs-import-btn').addEventListener('click', () => {
    const jsonStr = document.getElementById('gtfs-json-input').value;
    const msgEl = document.getElementById('gtfs-msg');
    try {
        const data = JSON.parse(jsonStr);
        fetch('/api/admin/gtfs-import', {
            method: 'POST',
            headers: { 
                'Content-Type': 'application/json',
                'Authorization': 'Bearer ' + adminToken
            },
            body: JSON.stringify(data)
        })
        .then(res => res.json())
        .then(res => {
            msgEl.textContent = res.message || res.error;
            msgEl.style.color = res.success ? '#10b981' : '#ef4444';
            if (res.success) loadAdminRoutes();
        });
    } catch (e) {
        msgEl.textContent = 'Invalid JSON format';
        msgEl.style.color = '#ef4444';
    }
});

document.getElementById('gtfs-template-btn').addEventListener('click', () => {
    const template = {
        "routes": [
            { "id": "RT-NEW", "name": "New Route", "polyline": [{"lat": 23.2, "lng": 77.4}] }
        ],
        "stops": [
            { "id": "STP-NEW1", "routeId": "RT-NEW", "name": "Stop 1", "lat": 23.2, "lng": 77.4, "sequenceNo": 1 }
        ]
    };
    document.getElementById('gtfs-json-input').value = JSON.stringify(template, null, 2);
});

// Dynamic Route Builder logic
let polylinePoints = [];
let stopPoints = [];

document.getElementById('add-polyline-pt-btn').addEventListener('click', () => {
    polylinePoints.push({ lat: '', lng: '' });
    renderPolylineBuilder();
});

function renderPolylineBuilder() {
    const container = document.getElementById('polyline-builder');
    container.innerHTML = '';
    polylinePoints.forEach((pt, idx) => {
        const row = document.createElement('div');
        row.style.display = 'flex';
        row.style.gap = '5px';
        row.innerHTML = `
            <input type="number" step="any" class="admin-input" placeholder="Lat" value="${pt.lat}" onchange="polylinePoints[${idx}].lat = this.value" style="flex: 1; padding: 6px;">
            <input type="number" step="any" class="admin-input" placeholder="Lng" value="${pt.lng}" onchange="polylinePoints[${idx}].lng = this.value" style="flex: 1; padding: 6px;">
            <button class="admin-btn" style="background: #ef4444; padding: 6px 10px;" onclick="polylinePoints.splice(${idx}, 1); renderPolylineBuilder();">X</button>
        `;
        container.appendChild(row);
    });
}

document.getElementById('add-stop-btn').addEventListener('click', () => {
    stopPoints.push({ id: '', name: '', lat: '', lng: '', sequenceNo: stopPoints.length + 1 });
    renderStopsBuilder();
});

function renderStopsBuilder() {
    const container = document.getElementById('stops-builder');
    container.innerHTML = '';
    stopPoints.forEach((stop, idx) => {
        const row = document.createElement('div');
        row.style.display = 'flex';
        row.style.gap = '5px';
        row.style.flexWrap = 'wrap';
        row.innerHTML = `
            <input type="text" class="admin-input" placeholder="Stop ID" value="${stop.id}" onchange="stopPoints[${idx}].id = this.value" style="flex: 1; padding: 6px; min-width: 80px;">
            <input type="text" class="admin-input" placeholder="Name" value="${stop.name}" onchange="stopPoints[${idx}].name = this.value" style="flex: 2; padding: 6px; min-width: 120px;">
            <input type="number" step="any" class="admin-input" placeholder="Lat" value="${stop.lat}" onchange="stopPoints[${idx}].lat = this.value" style="flex: 1; padding: 6px; min-width: 80px;">
            <input type="number" step="any" class="admin-input" placeholder="Lng" value="${stop.lng}" onchange="stopPoints[${idx}].lng = this.value" style="flex: 1; padding: 6px; min-width: 80px;">
            <input type="number" class="admin-input" placeholder="Seq" value="${stop.sequenceNo}" onchange="stopPoints[${idx}].sequenceNo = this.value" style="width: 50px; padding: 6px;">
            <button class="admin-btn" style="background: #ef4444; padding: 6px 10px;" onclick="stopPoints.splice(${idx}, 1); renderStopsBuilder();">X</button>
        `;
        container.appendChild(row);
    });
}

document.getElementById('add-route-btn').addEventListener('click', () => {
    const id = document.getElementById('add-route-id').value;
    const name = document.getElementById('add-route-name').value;
    const msgEl = document.getElementById('add-route-msg');
    
    // Convert strings to numbers for polyline and stops
    const polyline = polylinePoints.map(p => ({ lat: parseFloat(p.lat), lng: parseFloat(p.lng) })).filter(p => !isNaN(p.lat) && !isNaN(p.lng));
    const stops = stopPoints.map(s => ({ ...s, lat: parseFloat(s.lat), lng: parseFloat(s.lng), sequenceNo: parseInt(s.sequenceNo) })).filter(s => s.id && !isNaN(s.lat) && !isNaN(s.lng));

    if (!id || !name || polyline.length === 0) {
        msgEl.textContent = 'Please provide Route ID, Name, and at least 1 coordinate.';
        msgEl.style.color = '#ef4444';
        return;
    }
    
    fetch('/api/admin/routes', {
        method: 'POST',
        headers: { 
            'Content-Type': 'application/json',
            'Authorization': 'Bearer ' + adminToken
        },
        body: JSON.stringify({ id, name, polyline, stops })
    })
    .then(res => res.json())
    .then(res => {
        if (res.success) {
            msgEl.textContent = 'Route saved successfully!';
            msgEl.style.color = '#10b981';
            loadAdminRoutes();
            
            // clear form
            document.getElementById('add-route-id').value = '';
            document.getElementById('add-route-name').value = '';
            polylinePoints = [];
            stopPoints = [];
            renderPolylineBuilder();
            renderStopsBuilder();
        } else {
            msgEl.textContent = res.error;
            msgEl.style.color = '#ef4444';
        }
    })
    .catch(e => {
        msgEl.textContent = 'Network Error';
        msgEl.style.color = '#ef4444';
    });
});

// Show welcome toast on load
window.addEventListener('DOMContentLoaded', () => {
    setTimeout(() => {
        showToast('Welcome!', 'Select a route from the sidebar to begin tracking.');
    }, 1000);
});
