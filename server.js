const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const db = require('./database');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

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

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`BusLocator Backend running on port ${PORT}`);
});
