'use strict';

// Fixed-window limits apply to Socket.io events (HTTP middleware cannot
// reliably limit WebSocket frames). Per-socket limits preserve fair play;
// room creation also has a stricter per-IP limit.
const windows = new Map();
const EVENT_LIMITS = {
  create: [5, 60_000],
  skipPlayers: [3, 10_000],
  join: [15, 60_000],
  action: [20, 1_000],
  chat: [6, 10_000],
  insult: [5, 10_000],
  laugh: [12, 10_000],
  fire: [2, 10_000],
  seatMove: [10, 10_000],
  nextReady: [8, 10_000],
  replay: [3, 10_000],
};

function hit(key, maxEvents, windowMs) {
  const now = Date.now();
  let entry = windows.get(key);
  if (!entry || entry.ends <= now) {
    entry = { ends: now + windowMs, count: 0 };
    windows.set(key, entry);
  }
  entry.count++;
  return entry.count <= maxEvents;
}

function guard(socket, event) {
  // Applies to every event, including those without event-specific limits.
  if (!hit(`socket:${socket.id}:overall`, 50, 1_000)) return false;
  const [max, ms] = EVENT_LIMITS[event] || [25, 10_000];
  if (!hit(`socket:${socket.id}:${event}`, max, ms)) return false;
  if (event === 'create') {
    const ip = socket.handshake.address || 'unknown';
    if (!hit(`ip:${ip}:create`, 10, 60_000)) return false;
  }
  return true;
}

const cleanup = setInterval(() => {
  const now = Date.now();
  for (const [key, window] of windows) {
    if (window.ends <= now) windows.delete(key);
  }
}, 60_000);
cleanup.unref?.();

module.exports = { guard };
