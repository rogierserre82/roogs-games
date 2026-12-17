const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false
});

// Wordt één keer uitgevoerd bij het starten van de server
async function initDB() {
  if (!process.env.DATABASE_URL) {
    console.warn('Let op: DATABASE_URL is nog niet ingesteld.');
    return;
  }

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

  console.log('Gezamenlijke database gekoppeld en klaar voor gebruik.');
}

module.exports = { pool, initDB };
