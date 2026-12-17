const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL?.includes('localhost')
    ? false
    : { rejectUnauthorized: false },
  max: 10, // Netjes binnen de limieten van Neon
  idleTimeoutMillis: 30000
});

// Voorkomt dat de server crasht als Neon een inactieve verbinding sluit
pool.on('error', (err) => {
  console.error('Onverwachte databasefout:', err.message);
});

async function initDB() {
  if (!process.env.DATABASE_URL) {
    console.warn('Let op: DATABASE_URL is nog niet ingesteld.');
    return;
  }

  try {
    // Bestaande tabellen van Boerenbridge/Hoeist? blijven onaangeroerd.
    // Deze nieuwe tabel voegt gedeelde uitslagen voor alle spellen toe:
    await pool.query(`
      CREATE TABLE IF NOT EXISTS game_results (
        id SERIAL PRIMARY KEY,
        user_id TEXT,
        game TEXT NOT NULL,
        score INTEGER DEFAULT 0,
        won BOOLEAN DEFAULT false,
        played_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    console.log('Neon PostgreSQL-database gekoppeld en klaar voor gebruik.');
  } catch (err) {
    console.error('Fout bij verbinden met Neon:', err.message);
  }
}

module.exports = { pool, initDB };
