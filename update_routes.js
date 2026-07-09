const sqlite3 = require('sqlite3').verbose();
const https = require('https');
const path = require('path');

const db = new sqlite3.Database(path.resolve(__dirname, 'buslocator.db'));

db.all(`SELECT id, polyline FROM routes`, (err, rows) => {
    if (err) {
        console.error("DB error:", err);
        return;
    }

    let completed = 0;

    rows.forEach(row => {
        let polyline;
        try {
            polyline = JSON.parse(row.polyline);
        } catch(e) { return; }

        if (!polyline || polyline.length === 0) return;

        const coordsStr = polyline.map(p => `${p.lng},${p.lat}`).join(';');
        const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${coordsStr}?overview=full&geometries=geojson`;

        https.get(osrmUrl, (osrmRes) => {
            let data = '';
            osrmRes.on('data', chunk => data += chunk);
            osrmRes.on('end', () => {
                try {
                    const parsed = JSON.parse(data);
                    if (parsed.code === 'Ok' && parsed.routes && parsed.routes.length > 0) {
                        const newPolyline = parsed.routes[0].geometry.coordinates.map(c => ({ lat: c[1], lng: c[0] }));
                        
                        db.run(`UPDATE routes SET polyline = ? WHERE id = ?`, [JSON.stringify(newPolyline), row.id], (err) => {
                            if (err) console.error("Update error for", row.id, err);
                            else console.log(`Snapped route ${row.id} to roads. Points: ${polyline.length} -> ${newPolyline.length}`);
                            
                            completed++;
                            if (completed === rows.length) {
                                console.log("Done snapping routes.");
                                db.close();
                            }
                        });
                    } else {
                        console.error(`OSRM returned error for ${row.id}:`, parsed.code);
                        completed++;
                        if (completed === rows.length) db.close();
                    }
                } catch(e) {
                    console.error("Parse error", e);
                    completed++;
                    if (completed === rows.length) db.close();
                }
            });
        }).on('error', err => {
            console.error("HTTP error", err);
            completed++;
            if (completed === rows.length) db.close();
        });
    });
});
