'use strict';

// Single-instance durable snapshots. Set ROOG_STATE_FILE to a persistent-disk
// path on Render. The atomic rename and fsync prevent truncated JSON after a
// crash. Tokens are private: never serve this directory as static content.
const fs = require('node:fs');
const path = require('node:path');

const STATE_VERSION = 1;

function snapshotRooms(rooms) {
  return {
    version: STATE_VERSION,
    writtenAt: Date.now(),
    rooms: [...rooms.values()]
      .filter(room => !room.devRoom)
      .map(room => ({
        code: room.code,
        cardTheme: room.cardTheme,
        rounds: room.rounds,
        host: room.host,
        players: room.players.map(player => player ? {
          ...player,
          socket: null,
        } : null),
        game: room.game,
        lastHumanAt: room.lastHumanAt || Date.now(),
      })),
  };
}

function validRooms(rooms) {
  return rooms.filter(room =>
    room && /^[0-9A-F]{6}$/.test(room.code) &&
    Array.isArray(room.players) && room.players.length === 4 &&
    Array.isArray(room.rounds) && Number.isInteger(room.host) &&
    room.host >= -1 && room.host <= 3 &&
    (room.game === null || (room.game && Array.isArray(room.game.hands) &&
      (room.game.bids || []).every(bid => bid === null || Number.isInteger(bid))))
  );
}

function createRoomStore(filePath) {
  const resolved = path.resolve(filePath);
  const directory = path.dirname(resolved);

  function ensureDirectory() {
    fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  }

  function save(rooms) {
    ensureDirectory();
    const snapshot = snapshotRooms(rooms);
    const tmp = `${resolved}.${process.pid}.tmp`;
    let fd;
    try {
      fd = fs.openSync(tmp, 'w', 0o600);
      fs.writeFileSync(fd, JSON.stringify(snapshot), 'utf8');
      fs.fsyncSync(fd);
      fs.closeSync(fd);
      fd = undefined;
      fs.renameSync(tmp, resolved);
      // Sync directory metadata when supported by the hosting filesystem.
      try {
        const dirFd = fs.openSync(directory, 'r');
        try { fs.fsyncSync(dirFd); } finally { fs.closeSync(dirFd); }
      } catch (error) {
        if (!['EINVAL', 'ENOTSUP', 'EISDIR', 'EPERM'].includes(error.code)) throw error;
      }
    } finally {
      if (fd !== undefined) fs.closeSync(fd);
      try { fs.unlinkSync(tmp); } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
    }
  }

  function load() {
    if (!fs.existsSync(resolved)) return [];
    const data = JSON.parse(fs.readFileSync(resolved, 'utf8'));
    if (data.version !== STATE_VERSION || !Array.isArray(data.rooms)) {
      throw new Error(`Onbekend formaat van bewaarde kamers: ${resolved}`);
    }
    return validRooms(data.rooms);
  }

  return { save, load, path: resolved };
}

module.exports = { createRoomStore, snapshotRooms, validRooms };
