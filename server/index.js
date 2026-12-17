'use strict';

/**
 * Roog's Games 2.0 – Boerenbridge server
 * ---------------------------------------
 * HTTP setup, real-time rooms, bot scheduling and housekeeping live here.
 * Game rules are in server/lib/game.js, tactics in server/lib/bots.js, and Socket.io
 * protection in server/lib/socket-limiter.js.
 */

const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const express = require('express');
const { rateLimit } = require('express-rate-limit');
const helmet = require('helmet');
const compression = require('compression');
const { Server } = require('socket.io');

const { ROUND_SETS, deal, advance, action } = require('./lib/game');
const { BOT_NAMES, BOT_STYLES, randomChoice, botBid, pickBotCard } = require('./lib/bots');
const { guard } = require('./lib/socket-limiter');
const { createRoomStore } = require('./lib/room-store');
const { createPgRoomStore } = require('./lib/pg-room-store');
const { createScenarioRoom, SCENARIOS } = require('./dev/scenarios');
const { attachHoeist, initHoeist } = require('./hoeist');

// -----------------------------------------------------------------------------
// HTTP and WebSocket setup
// -----------------------------------------------------------------------------

const PORT = process.env.PORT || 3000;
const TEN_MINUTES = 10 * 60 * 1000;
const app = express();

// Developer lab is deliberately limited to loopback AND explicitly opted-in
// non-production instances. A public Render deployment never serves it.
const DEV_MODE = process.env.ROOG_DEV_MODE === '1' && process.env.NODE_ENV !== 'production';
function isLoopback(address) {
  return /^(?:127(?:\.\d{1,3}){3}|::1|::ffff:127(?:\.\d{1,3}){3})$/.test(String(address || ''));
}
function devHttpAllowed(req) {
  const host = String(req.headers.host || '').split(':')[0].toLowerCase();
  // IPv6 literal is bracketed in a Host header.
  const localHost = host === 'localhost' || host === '127.0.0.1' ||
    String(req.headers.host || '').startsWith('[::1]');
  return DEV_MODE && isLoopback(req.socket?.remoteAddress) && localHost;
}
function devSocketAllowed(socket) {
  const host = String(socket.handshake?.headers?.host || '').toLowerCase();
  const localHost = host.split(':')[0] === 'localhost' || host.split(':')[0] === '127.0.0.1' || host.startsWith('[::1]');
  return DEV_MODE && isLoopback(socket.handshake?.address) && localHost;
}

// Never place the test toolbar or scenarios in /public: express.static must
// not make developer scripts accessible to ordinary visitors.
app.use((req, res, next) => {
  if (!req.path.startsWith('/__dev')) return next();
  if (!devHttpAllowed(req)) return res.status(404).end('Niet gevonden');
  res.set('Cache-Control', 'no-store, max-age=0');
  if (req.path === '/__dev' || req.path === '/__dev/') {
    const game = fs.readFileSync(path.join(__dirname, '..', 'public', 'boerenbridge', 'index.html'), 'utf8');
    const page = game
      .replace('</head>', '<link rel="stylesheet" href="/__dev/ui.css"></head>')
      .replace('</body>', '<script src="/__dev/ui.js" defer></script></body>');
    return res.type('html').send(page);
  }
  if (req.path === '/__dev/ui.js') return res.type('js').sendFile(path.join(__dirname, 'dev/ui.js'));
  if (req.path === '/__dev/ui.css') return res.type('css').sendFile(path.join(__dirname, 'dev/ui.css'));
  return res.status(404).end('Niet gevonden');
});

// Render supplies the original client's IP through exactly one trusted proxy.
app.set('trust proxy', 1);
app.disable('x-powered-by');

// This legacy client uses inline scripts, CSS and onclick handlers. Helmet's
// default strict CSP would block the working game; other protective headers
// remain active. Migrating inline code to external files is a future task.
app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginEmbedderPolicy: false,
}));
app.use(compression());
app.use(rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: 'Te veel verzoeken. Probeer het later opnieuw.',
}));
app.use((req, res, next) => {
  if (req.path === '/' || req.path === '/index.html' || req.path === '/boerenbridge/' || req.path === '/boerenbridge/index.html') {
    res.set('Cache-Control', 'no-store, max-age=0');
  }
  next();
});
app.use(express.static(path.join(__dirname, '..', 'public')));

const server = http.createServer(app);
const io = new Server(server, {
  maxHttpBufferSize: 16 * 1024,
});
// Hoeist? draait ernaast op een eigen socket-pad (/hoeist/socket.io).
attachHoeist(server);

// -----------------------------------------------------------------------------
// Room state and timer registry
// -----------------------------------------------------------------------------

const rooms = new Map();
const botTimers = new Map();
const phaseTimers = new Map();
const disconnectTimers = new Map();
const DAY = 24 * 60 * 60 * 1000;
// Neon is preferred whenever DATABASE_URL is configured. The local file store
// remains available for offline development and Render Persistent Disk plans.
const usingPostgres = Boolean(process.env.DATABASE_URL);
const stateStore = usingPostgres
  ? createPgRoomStore(process.env.DATABASE_URL)
  : createRoomStore(process.env.ROOG_STATE_FILE || path.join(__dirname, '..', 'data', 'rooms.json'));
let storageBroken = false;
let latestPersistence = Promise.resolve();

function handleStorageFailure(error) {
  if (storageBroken) return;
  storageBroken = true;
  console.error('KRITIEK: opslaan in database mislukt; spelserver stopt om gegevensverlies te voorkomen:', error.message);
  io.emit('errorMessage', 'Opslaan is tijdelijk niet mogelijk. Je wordt opnieuw verbonden zodra de spelserver beschikbaar is.');
  // A Render restart recovers from the last safely stored snapshot.
  server.close();
  setTimeout(() => process.exit(1), 500).unref();
}

function persistRooms() {
  if (storageBroken) return Promise.reject(new Error('Opslag tijdelijk niet beschikbaar'));
  try {
    latestPersistence = Promise.resolve(stateStore.save(rooms));
  } catch (error) {
    latestPersistence = Promise.reject(error);
  }
  return latestPersistence;
}

async function restoreRooms() {
  const restored = await stateStore.load();
  const now = Date.now();
  for (const room of restored) {
    // Rooms saved by older multi-game builds are not restored.
    if (!Object.values(ROUND_SETS).some(set =>
      set.length === room.rounds?.length && set.every((n, i) => n === room.rounds[i]))) continue;
    const lastSeen = room.lastHumanAt || now;
    // Do not resurrect abandoned games after their 24-hour recovery window.
    if (now - lastSeen >= (room.game ? DAY : TEN_MINUTES)) continue;
    room.players = room.players.map(player => player && !player.bot
      ? { ...player, socket: null, temporaryBot: Boolean(room.game) } : player);
    room.lastHumanAt = lastSeen;
    // Old timer handles no longer exist. Restart transitions after reconnect.
    if (room.game) delete room.game.phaseDeadline;
    rooms.set(room.code, room);
  }
  if (rooms.size) console.log(`${rooms.size} kamer(s) veilig hersteld uit ${usingPostgres ? 'Neon PostgreSQL' : 'bestandsopslag'}.`);
}


function newRoomCode() {
  let code;
  do {
    code = crypto.randomBytes(3).toString('hex').toUpperCase();
  } while (rooms.has(code));
  return code;
}

function newToken() {
  return crypto.randomBytes(16).toString('hex');
}

function normalizedCode(value) {
  const code = String(value || '').trim().toUpperCase();
  if (!/^[0-9A-F]{6}$/.test(code)) throw new Error('Ongeldige kamercode');
  return code;
}

function cleanName(value, fallback) {
  return String(value || '').trim().slice(0, 24) || fallback;
}

function getRoom(value) {
  const room = rooms.get(normalizedCode(value));
  if (!room) throw new Error('Kamer niet gevonden');
  return room;
}

function authenticatedSeat(room, socket, token) {
  return room.players.findIndex(player =>
    player && !player.bot && player.token === token &&
    player.socket === socket.id);
}

function requireSeat(room, socket, token) {
  const seat = authenticatedSeat(room, socket, token);
  if (seat < 0) throw new Error('Geen toegang tot deze kamer');
  return seat;
}

function connectedHumans(room) {
  return room.players.flatMap((player, seat) =>
    player && !player.bot && player.socket ? [seat] : []);
}

function clearDisconnectTimer(code, seat) {
  const key = `${code}:${seat}`;
  if (disconnectTimers.has(key)) clearTimeout(disconnectTimers.get(key));
  disconnectTimers.delete(key);
}

function clearPhaseTimer(code) {
  const pending = phaseTimers.get(code);
  if (pending) clearTimeout(pending.timer);
  phaseTimers.delete(code);
}

function clearBotTimer(code) {
  const pending = botTimers.get(code);
  if (pending) clearTimeout(pending.timer);
  botTimers.delete(code);
}

function removeRoom(code) {
  const room = rooms.get(code);
  if (!room) return;

  clearPhaseTimer(code);
  clearBotTimer(code);
  for (let seat = 0; seat < 4; seat++) clearDisconnectTimer(code, seat);
  rooms.delete(code);
  persistRooms().then(() => {
    io.to(code).emit('roomClosed', 'Deze kamer is gesloten wegens inactiviteit.');
    io.in(code).socketsLeave(code);
  }).catch(handleStorageFailure);

}

// Keep a running game recoverable for 24 hours after everyone disconnects.
// Abandoned lobbies expire after ten minutes instead.
const cleanupInterval = setInterval(() => {
  for (const room of rooms.values()) {
    if (connectedHumans(room).length !== 0) continue;
    if (Date.now() - (room.lastHumanAt || Date.now()) >= (room.game ? DAY : TEN_MINUTES)) {
      removeRoom(room.code);
    }
  }
}, TEN_MINUTES);
cleanupInterval.unref?.();

// -----------------------------------------------------------------------------
// Private and public game state
// -----------------------------------------------------------------------------

function publicState(room, seat) {
  const game = room.game;

  return {
    code: room.code,
    seat,
    players: room.players.map((player, index) => player ? {
      name: player.name,
      connected: Boolean(player.socket || player.bot),
      bot: Boolean(player.bot),
      temporaryBot: Boolean(player.temporaryBot),
      difficulty: player.difficulty || null,
      style: player.style || null,
      ready: Boolean(player.ready),
      seat: index,
    } : null),
    host: room.host,
    totalRounds: room.rounds.length,
    cardTheme: room.cardTheme || 'standard',
    game: game ? {
      round: game.round,
      n: game.n,
      phase: game.phase,
      leader: game.leader,
      trump: game.trump,
      bids: game.bids,
      won: game.won,
      scores: game.scores,
      // Never send opponents' hands or private card-counting information.
      hand: game.phase === 'trump' && seat === game.leader
        ? [] : game.hands[seat],
      current: game.current,
      bidIndex: game.bidIndex,
      trick: game.trick,
      trickCount: game.trickCount,
      lastWinner: game.lastWinner,
      lastTrick: game.lastTrick,
      history: game.history,
      delta: game.delta,
      phaseDeadline: game.phaseDeadline || null,
      totalRounds: room.rounds.length,
      insultCounts: game.insultCounts || [0, 0, 0, 0],
      laughCounts: game.laughCounts || [0, 0, 0, 0],
      fireUsed: game.fireUsed || [false, false, false, false],
      ready: game.ready || [],
    } : null,
  };
}

function send(room) {
  if (connectedHumans(room).length) room.lastHumanAt = Date.now();
  schedulePhase(room);
  // Do not tell clients their new cards/score until the snapshot is committed.
  // The PostgreSQL store serializes these writes, so actions cannot overwrite
  // newer games with older state even under concurrent Socket.io events.
  persistRooms().then(() => {
    if (storageBroken) return;
    room.players.forEach((player, seat) => {
      if (player?.socket) io.to(player.socket).emit('state', publicState(room, seat));
    });
    scheduleBot(room);
  }).catch(handleStorageFailure);
}

// -----------------------------------------------------------------------------
// Automatic transitions between tricks and rounds
// -----------------------------------------------------------------------------

function schedulePhase(room) {
  if (room.devRoom && room.devFreeze) return;
  if (!connectedHumans(room).length) {
    clearPhaseTimer(room.code);
    return;
  }
  const game = room.game;
  if (!game || !['trickEnd', 'roundEnd'].includes(game.phase)) {
    clearPhaseTimer(room.code);
    return;
  }

  const marker = `${game.round}:${game.trickCount}:${game.phase}`;
  const existing = phaseTimers.get(room.code);
  if (existing?.marker === marker) return;
  clearPhaseTimer(room.code);

  const hasBots = room.players.some(player => player?.bot || player?.temporaryBot);
  // In v3.0 trick-end cards stay visible 300 ms longer, on top of the
  // earlier pacing, so players can better see the trick outcome.
  const delay = game.phase === 'roundEnd' ? 10_000 : hasBots ? 2_600 : 1_220;
  game.phaseDeadline = Date.now() + delay;
  const phase = game.phase;

  const timer = setTimeout(() => {
    phaseTimers.delete(room.code);
    if (rooms.get(room.code) !== room || room.game !== game ||
        game.phase !== phase) return;
    try {
      advance(room, phase);
      send(room);
    } catch (error) {
      console.error('Automatische rondeovergang mislukt:', error);
    }
  }, delay);

  phaseTimers.set(room.code, { timer, marker });
}

// -----------------------------------------------------------------------------
// Bot turns and tactical decisions
// -----------------------------------------------------------------------------

function botTurn(game) {
  if (game.phase === 'trump') return { seat: game.leader, type: 'trump' };
  if (game.phase === 'bid') return {
    seat: (game.leader + game.bidIndex) % 4,
    type: 'bid',
  };
  if (game.phase === 'play') return { seat: game.current, type: 'play' };
  return null;
}

function scheduleBot(room) {
  if (!connectedHumans(room).length) {
    clearBotTimer(room.code);
    return;
  }
  if (botTimers.has(room.code)) return;
  const game = room.game;
  if (!game) return;

  const turn = botTurn(game);
  if (!turn) return;
  const player = room.players[turn.seat];
  if (!player || !(player.bot || player.temporaryBot)) return;

  const difficulty = player.difficulty || 'normal';
  const delay = difficulty === 'easy' ? 1_500 : 600;
  const timer = setTimeout(() => {
    botTimers.delete(room.code);
    if (rooms.get(room.code) !== room || room.game !== game) return;

    const currentTurn = botTurn(game);
    const currentPlayer = room.players[turn.seat];
    if (!currentTurn || currentTurn.seat !== turn.seat ||
        currentTurn.type !== turn.type ||
        !(currentPlayer?.bot || currentPlayer?.temporaryBot)) return;

    try {
      let data;
      if (turn.type === 'trump') data = crypto.randomInt(4);
      if (turn.type === 'bid') {
        data = botBid(game, turn.seat, difficulty, currentPlayer.style, currentPlayer.name);
      }
      if (turn.type === 'play') {
        data = pickBotCard(game, turn.seat, difficulty,
          currentPlayer.style, currentPlayer.name);
      }

      action(room, turn.seat, turn.type, data);
      send(room);
    } catch (error) {
      console.error('Botactie mislukt:', error);
    }
  }, delay);

  botTimers.set(room.code, { timer, seat: turn.seat, type: turn.type });
}

// -----------------------------------------------------------------------------
// Socket.io event handling and rate limiting
// -----------------------------------------------------------------------------

function handle(socket, event, callback) {
  socket.on(event, (payload = {}, ack) => {
    const ackFn = typeof ack === 'function' ? ack : () => {};
    if (storageBroken) {
      ackFn({ error: 'Opslag tijdelijk niet beschikbaar' });
      return;
    }
    if (!guard(socket, event)) {
      const message = 'Je verstuurt te veel acties. Probeer het zo opnieuw.';
      socket.emit('errorMessage', message);
      ackFn({ error: message });
      return;
    }

    // Respond to an action only after its DB snapshot is confirmed.
    // This includes the create/join token needed to reclaim the same seat.
    const responses = [];
    const respond = result => responses.push(result);
    try {
      callback(payload && typeof payload === 'object' ? payload : {}, respond);
    } catch (error) {
      const message = error.message || 'Onbekende fout';
      socket.emit('errorMessage', message);
      ackFn({ error: message });
      return;
    }
    const commit = latestPersistence;
    commit.then(() => {
      for (const response of responses) ackFn(response);
    }).catch(error => {
      handleStorageFailure(error);
      ackFn({ error: 'Opslaan mislukt. Probeer na het opnieuw verbinden nogmaals.' });
    });
  });
}

io.on('connection', socket => {
  // Explicit developer-only shortcuts. Not registered on production builds.
  if (DEV_MODE) {
    handle(socket, 'devScenario', ({ scenario }, respond) => {
      if (!devSocketAllowed(socket)) throw new Error('Testmodus alleen lokaal beschikbaar');
      if (!SCENARIOS.includes(scenario)) throw new Error('Ongeldig testscenario');
      const code = newRoomCode();
      const token = newToken();
      const room = createScenarioRoom({ code, token, socketId: socket.id, scenario });
      // Each local dev tab owns at most one fixture room. Do not disturb
      // production-style rooms if the browser already had an ordinary session.
      for (const previous of rooms.values()) {
        if (previous.devRoom && previous.players[0]?.socket === socket.id) {
          clearPhaseTimer(previous.code);
          clearBotTimer(previous.code);
          for (let seat = 0; seat < 4; seat++) clearDisconnectTimer(previous.code, seat);
          socket.leave(previous.code);
          rooms.delete(previous.code);
        }
      }
      rooms.set(code, room);
      socket.join(code);
      respond({ code, token, seat: 0 });
      // Dev client sends devRefresh after saving the temporary session.
    });
    handle(socket, 'devRefresh', ({ code, token }, respond) => {
      if (!devSocketAllowed(socket)) throw new Error('Testmodus alleen lokaal beschikbaar');
      const room = getRoom(code);
      if (!room.devRoom) throw new Error('Geen testkamer');
      requireSeat(room, socket, token);
      send(room);
      respond({ ok: true });
    });
    handle(socket, 'devEffect', ({ effect }, respond) => {
      if (!devSocketAllowed(socket)) throw new Error('Testmodus alleen lokaal beschikbaar');
      if (effect === 'laugh') {
        socket.emit('laughEffect', { clip: crypto.randomInt(1, 4), by: 'Testmodus' });
      } else {
        const effects = ['blast', 'glitch', 'bullets', 'chaos'];
        const selected = effect === 'random' ? effects[crypto.randomInt(effects.length)] : effect;
        if (!effects.includes(selected)) throw new Error('Ongeldig effect');
        socket.emit('fireEffect', { effect: selected, by: 'Testmodus' });
      }
      respond({ ok: true });
    });
  }
  handle(socket, 'create', ({ name, roundCount, cardTheme }, respond) => {
    const count = Number(roundCount);
    if (!Object.hasOwn(ROUND_SETS, count)) {
      throw new Error('Kies 26, 12 of 6 rondes');
    }

    // The room owner selects a deck shared by all four seats.
    if (cardTheme !== undefined && !['standard', 'vintage', 'modern', 'hip'].includes(cardTheme)) {
      throw new Error('Ongeldige kaartstijl');
    }
    const room = {
      code: newRoomCode(),
      cardTheme: cardTheme || 'standard',
      rounds: [...ROUND_SETS[count]],
      host: 0,
      players: [{
        name: cleanName(name, 'Speler 1'),
        token: newToken(),
        socket: socket.id,
        ready: false,
      }, null, null, null],
      game: null,
    };

    rooms.set(room.code, room);
    socket.join(room.code);
    send(room);
    respond({ code: room.code, token: room.players[0].token, seat: 0 });
  });

  handle(socket, 'join', ({ code, name, token }, respond) => {
    const room = getRoom(code);
    let seat = room.players.findIndex(player =>
      player && !player.bot && token && player.token === token);
    const reclaiming = seat >= 0;

    if (seat < 0) {
      if (room.game) throw new Error('Partij is al begonnen');
      seat = room.players.findIndex(player => !player);
      if (seat < 0) throw new Error('Kamer is vol');

      token = newToken();
      room.players[seat] = {
        name: cleanName(name, `Speler ${seat + 1}`),
        token,
        socket: socket.id,
        ready: false,
      };
    } else {
      const player = room.players[seat];
      const previousSocket = player.socket;
      player.socket = socket.id;
      player.temporaryBot = false;
      clearDisconnectTimer(room.code, seat);
      // Do not allow an old tab to keep receiving private cards.
      if (previousSocket && previousSocket !== socket.id) {
        io.in(previousSocket).socketsLeave(room.code);
      }
      clearBotTimer(room.code);
    }

    socket.join(room.code);
    send(room);
    respond({ code: room.code, token, seat });
    if (reclaiming) socket.emit('seatRecovered', { code: room.code, seat });
  });

  handle(socket, 'addBot', ({ code, token, difficulty }) => {
    const room = getRoom(code);
    const seat = requireSeat(room, socket, token);
    if (seat !== room.host || room.game) {
      throw new Error('Alleen de organisator kan bots toevoegen vóór de start');
    }
    if (!['easy', 'normal', 'hard'].includes(difficulty)) {
      throw new Error('Ongeldige botsterkte');
    }

    const empty = room.players.findIndex(player => !player);
    if (empty < 0) throw new Error('De kamer is al vol');

    const availableNames = BOT_NAMES.filter(botName =>
      !room.players.some(player => player?.name === botName));
    if (!availableNames.length) throw new Error('Geen unieke botnamen beschikbaar');

    room.players[empty] = {
      name: randomChoice(availableNames),
      token: newToken(),
      socket: null,
      bot: true,
      difficulty,
      style: randomChoice(BOT_STYLES),
    };
    send(room);
  });

  // One atomic solo quick-start: fill only vacant seats with random bots and
  // start immediately. The host must be the only human and no game may exist.
  handle(socket, 'skipPlayers', ({ code, token }, respond) => {
    const room = getRoom(code);
    const seat = requireSeat(room, socket, token);
    if (seat !== room.host) throw new Error('Alleen de organisator kan spelers overslaan');
    if (room.game) throw new Error('De partij is al begonnen');
    if (room.players.some(player => player && !player.bot && player !== room.players[seat])) {
      throw new Error('Skip spelers kan alleen zonder andere menselijke spelers');
    }
    const emptySeats = room.players.flatMap((player, index) => player ? [] : [index]);
    const availableNames = BOT_NAMES.filter(botName =>
      !room.players.some(player => player?.name === botName));
    if (availableNames.length < emptySeats.length) throw new Error('Geen unieke botnamen beschikbaar');
    const difficulties = ['easy', 'normal', 'hard'];
    for (const emptySeat of emptySeats) {
      const name = randomChoice(availableNames);
      availableNames.splice(availableNames.indexOf(name), 1);
      room.players[emptySeat] = {
        name,
        token: newToken(),
        socket: null,
        bot: true,
        difficulty: randomChoice(difficulties),
        style: randomChoice(BOT_STYLES),
      };
    }
    room.players[seat].ready = true;
    room.game = { round: 0, scores: [0, 0, 0, 0], history: [], fireUsed: [false, false, false, false] };
    deal(room);
    respond({ ok: true });
    send(room);
  });

  handle(socket, 'removeBot', ({ code, token, seat }) => {
    const room = getRoom(code);
    if (room.game) throw new Error('Lobby niet beschikbaar');
    if (requireSeat(room, socket, token) !== room.host) {
      throw new Error('Alleen de organisator kan bots verwijderen');
    }
    if (!Number.isInteger(seat) || !room.players[seat]?.bot) {
      throw new Error('Geen bot op die plek');
    }
    room.players[seat] = null;
    send(room);
  });

  handle(socket, 'seatMove', ({ code, token, to }) => {
    const room = getRoom(code);
    if (room.game) throw new Error('Stoelwissel alleen vóór de start');
    const from = requireSeat(room, socket, token);
    if (!Number.isInteger(to) || to < 0 || to > 3 || room.players[to]) {
      throw new Error('Kies een lege stoel');
    }

    room.players[to] = room.players[from];
    room.players[from] = null;
    if (room.host === from) room.host = to;
    send(room);
  });

  handle(socket, 'ready', ({ code, token, ready }) => {
    const room = getRoom(code);
    if (room.game) return;
    const seat = requireSeat(room, socket, token);
    room.players[seat].ready = Boolean(ready);
    send(room);
  });

  handle(socket, 'chat', ({ code, token, text }) => {
    const room = getRoom(code);
    if (room.game) return;
    const seat = requireSeat(room, socket, token);
    const message = String(text || '').trim().slice(0, 200);
    if (message) {
      io.to(room.code).emit('chatMessage', {
        name: room.players[seat].name,
        text: message,
      });
    }
  });

  handle(socket, 'start', ({ code, token }) => {
    const room = getRoom(code);
    const seat = requireSeat(room, socket, token);
    if (seat !== room.host || room.game || room.players.some(player => !player) ||
        room.players.some(player => !player.bot && !player.ready)) {
      throw new Error('Nog niet klaar om te starten');
    }

    room.game = { round: 0, scores: [0, 0, 0, 0], history: [], fireUsed: [false, false, false, false] };
    deal(room);
    send(room);
  });

  handle(socket, 'action', ({ code, token, type, data }) => {
    const room = getRoom(code);
    const seat = requireSeat(room, socket, token);
    action(room, seat, type, data);
    send(room);
  });

  handle(socket, 'insult', ({ code, token }) => {
    const room = getRoom(code);
    const seat = requireSeat(room, socket, token);
    const game = room.game;
    if (!game || game.phase === 'finished') return;

    if (game.insultCounts[seat] >= 3) {
      socket.emit('insultLimit', 'je scheld te veel!');
      return;
    }
    game.insultCounts[seat]++;
    const words = [
      'Schavuit!', 'Schobbejak!', 'Gluiperd!', 'Hansworst!',
      'Blaaskaak!', 'Klaploper!', 'Paardenzadel!', 'Molenwiek!',
      'Oelewapper!', 'Koekenbakker!', 'Boerenpummel!'
    ];
    io.to(room.code).emit('insultShown', {
      text: randomChoice(words),
      by: room.players[seat].name,
    });
    send(room);
  });

  // A friendly in-game laugh: one randomly chosen supplied clip is played
  // for everyone, including its sender. No gameplay state may be changed.
  // The per-seat counter is reset by deal() at the start of each new round.
  handle(socket, 'laugh', ({ code, token }, respond) => {
    const room = getRoom(code);
    const seat = requireSeat(room, socket, token);
    const game = room.game;
    if (!game || game.phase === 'finished') {
      throw new Error('Lach is alleen beschikbaar tijdens het spel');
    }
    if (!Array.isArray(game.laughCounts)) game.laughCounts = [0, 0, 0, 0];
    if (game.laughCounts[seat] >= 3) {
      respond({ error: 'Je hebt deze ronde al 3 keer gelachen!' });
      return;
    }

    game.laughCounts[seat]++;
    const clip = crypto.randomInt(1, 4); // 1, 2 or 3; never accept paths from clients
    const by = room.players[seat].name;
    room.players.forEach(player => {
      if (player && !player.bot && player.socket) {
        io.to(player.socket).emit('laughEffect', { clip, by });
      }
    });
    respond({ ok: true });
    send(room);
  });

  // FIRE! can be used exactly once by each human per entire game, not per round.
  // Choose the surprise on the server and send the SAME effect to every
  // connected human, including the player who pressed FIRE!.
  handle(socket, 'fire', ({ code, token }, respond) => {
    const room = getRoom(code);
    const seat = requireSeat(room, socket, token);
    const game = room.game;
    if (!game || game.phase === 'finished') {
      throw new Error('FIRE! kan alleen tijdens een lopende partij');
    }
    if (!Array.isArray(game.fireUsed)) game.fireUsed = [false, false, false, false];
    if (game.fireUsed[seat]) throw new Error('Je hebt FIRE! al gebruikt in deze partij');

    game.fireUsed[seat] = true;
    const effects = ['blast', 'glitch', 'bullets', 'chaos'];
    const effect = effects[crypto.randomInt(effects.length)];
    const by = room.players[seat].name;
    room.players.forEach(player => {
      if (player && !player.bot && player.socket) {
        io.to(player.socket).emit('fireEffect', { effect, by });
      }
    });
    respond({ ok: true });
    send(room);
  });

  handle(socket, 'nextReady', ({ code, token }) => {
    const room = getRoom(code);
    const game = room.game;
    if (!game || game.phase !== 'roundEnd') return;
    const seat = requireSeat(room, socket, token);

    if (!game.ready.includes(seat)) game.ready.push(seat);
    if (connectedHumans(room).every(index => game.ready.includes(index))) {
      clearPhaseTimer(room.code);
      advance(room, 'roundEnd');
    }
    send(room);
  });

  handle(socket, 'replay', ({ code, token }) => {
    const room = getRoom(code);
    const seat = requireSeat(room, socket, token);
    if (!room.game || room.game.phase !== 'finished') {
      throw new Error('De partij is nog niet afgelopen');
    }
    if (seat !== room.host) throw new Error('Alleen de organisator kan opnieuw starten');
    if (room.players.some(player => !player)) throw new Error('Er ontbreken spelers');

    clearPhaseTimer(room.code);
    clearBotTimer(room.code);
    room.game = { round: 0, scores: [0, 0, 0, 0], history: [], fireUsed: [false, false, false, false] };
    deal(room);
    send(room);
  });

  handle(socket, 'leave', ({ code, token }, respond) => {
    const room = getRoom(code);
    const seat = requireSeat(room, socket, token);

    if (room.game) {
      room.players[seat].socket = null;
      room.players[seat].temporaryBot = true;
      clearDisconnectTimer(room.code, seat);
      clearBotTimer(room.code);
    } else {
      room.players[seat] = null;
      if (room.host === seat) {
        room.host = room.players.findIndex(player => player && !player.bot);
      }
    }

    socket.leave(room.code);
    respond({ ok: true });

    if (connectedHumans(room).length === 0 && !room.game) {
      removeRoom(room.code);
    } else {
      send(room);
    }
  });

  socket.on('disconnect', () => {
    for (const room of rooms.values()) {
      if (room.devRoom && room.players[0]?.socket === socket.id) {
        clearPhaseTimer(room.code);
        clearBotTimer(room.code);
        rooms.delete(room.code);
        continue;
      }
      let changed = false;
      room.players.forEach((player, seat) => {
        if (player?.socket !== socket.id) return;
        player.socket = null;
        changed = true;

        if (room.game) {
          clearDisconnectTimer(room.code, seat);
          const key = `${room.code}:${seat}`;
          const timer = setTimeout(() => {
            disconnectTimers.delete(key);
            if (rooms.get(room.code) === room && room.game &&
                !player.socket && room.players[seat] === player) {
              player.temporaryBot = true;
              clearBotTimer(room.code);
              send(room);
            }
          }, 30_000);
          disconnectTimers.set(key, timer);
        }
      });
      if (changed) send(room);
    }
  });
});

// Start only when running as an application, not when importing for tests.
if (require.main === module) {
  (async () => {
    if (usingPostgres) await stateStore.init();
    await restoreRooms();
    await persistRooms(); // Verify database writes before players are admitted.
    await initHoeist(); // Hoeist-kamers herstellen + eigen tabel controleren.
    if (process.env.NODE_ENV === 'production' && !usingPostgres && !process.env.ROOG_STATE_FILE) {
      throw new Error('DATABASE_URL ontbreekt. Start geweigerd om tijdelijk opslaan als permanente opslag te voorkomen.');
    }
    server.listen(PORT, () => {
      console.log(`Roog's Games 3.3.2 draait op poort ${PORT} (${usingPostgres ? 'Neon PostgreSQL' : 'file store'})`);
      if (DEV_MODE) console.log('🧪 Lokale testmodus: http://localhost:' + PORT + '/__dev');
    });
  })().catch(error => {
    console.error('Kamerherstel/database-opslag mislukt. Server wordt niet gestart:', error.message);
    process.exit(1);
  });
}

module.exports = { app, server, io, rooms, removeRoom, publicState, restoreRooms, persistRooms };
