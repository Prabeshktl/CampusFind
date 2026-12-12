const fs = require('fs');
const path = require('path');
const sqlite3 = require('sqlite3').verbose();

const dbPath = path.join(__dirname, 'campusfind.db');
const schemaPath = path.join(__dirname, 'schema.sql');

const db = new sqlite3.Database(dbPath);
const schema = fs.readFileSync(schemaPath, 'utf8');

db.exec(schema, (err) => {
    if (err) {
        console.error('Error initializing SQL database:', err);
        process.exit(1);
    }
    console.log('SQLite database created at:', dbPath);
    db.all("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name", (err2, rows) => {
        if (!err2) {
            console.log('Tables created:', rows.map(r => r.name).join(', '));
        }
        db.close();
    });
});
