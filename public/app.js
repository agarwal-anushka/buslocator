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

document.getElementById('add-route-btn').addEventListener('click', () => {
    const id = document.getElementById('add-route-id').value;
    const name = document.getElementById('add-route-name').value;
    const polylineStr = document.getElementById('add-route-polyline').value;
    const stopsStr = document.getElementById('add-route-stops').value;
    const msgEl = document.getElementById('add-route-msg');
    
    try {
        const polyline = JSON.parse(polylineStr);
        const stops = stopsStr ? JSON.parse(stopsStr) : [];
        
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
            } else {
                msgEl.textContent = res.error;
                msgEl.style.color = '#ef4444';
            }
        });
    } catch (e) {
        msgEl.textContent = 'Invalid JSON in Polyline or Stops';
        msgEl.style.color = '#ef4444';
    }
});
