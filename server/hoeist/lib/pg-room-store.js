'use strict';

// Neon/PostgreSQL snapshot backend for a single Roog's Games server instance.
// Every write is queued in order. A failed write breaks the chain permanently:
// callers must stop accepting game mutations instead of claiming durability.
const { snapshotRooms, validRooms } = require('./room-store');

function createPgRoomStore(connectionString, options = {}) {
  const table = options.table || 'roog_game_state';
  if (!/^[a-z_][a-z0-9_]*$/.test(table)) throw new Error('Ongeldige tabelnaam');
  if (!connectionString || typeof connectionString !== 'string') {
    throw new Error('DATABASE_URL ontbreekt');
  }
  // Lazy import allows existing file-only tests to run without a database.
  const pool = options.pool || new (require('pg').Pool)({
    connectionString,
    max: 3,
    connectionTimeoutMillis: 10000,
    idleTimeoutMillis: 30000,
    application_name: 'roogs-games',
  });
  let queue = Promise.resolve();
  let errorState = null;

  async function init() {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS ${table} (
        singleton SMALLINT PRIMARY KEY CHECK (singleton = 1),
        schema_version INTEGER NOT NULL,
        snapshot JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
  }

  async function load() {
    const result = await pool.query(`SELECT schema_version, snapshot FROM ${table} WHERE singleton = 1`);
    if (!result.rows.length) return [];
    const row = result.rows[0];
    if (Number(row.schema_version) !== 1 || Number(row.snapshot?.version) !== 1 || !Array.isArray(row.snapshot.rooms)) {
      throw new Error('Onbekende of ongeldige database-snapshot; kamers niet overschreven');
    }
    return validRooms(row.snapshot.rooms);
  }

  function save(rooms) {
    if (errorState) return Promise.reject(errorState);
    // Take a deep, immutable snapshot now, not when this queued query runs.
    const json = JSON.stringify(snapshotRooms(rooms));
    queue = queue.then(async () => {
      await pool.query(`
        INSERT INTO ${table} (singleton, schema_version, snapshot, updated_at)
        VALUES (1, 1, $1::jsonb, NOW())
        ON CONFLICT (singleton) DO UPDATE SET
          schema_version = EXCLUDED.schema_version,
          snapshot = EXCLUDED.snapshot,
          updated_at = NOW()
      `, [json]);
    }).catch(error => {
      errorState = error;
      throw error;
    });
    return queue;
  }

  async function close() {
    try { await queue.catch(() => {}); } finally { await pool.end?.(); }
  }

  return { init, load, save, close, get failed() { return errorState; } };
}

module.exports = { createPgRoomStore };
