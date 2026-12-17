'use strict';

// Local development fixtures. These are never exposed in a production game.
// Build ordinary game objects and use the real rules to reach each scenario.
const { ROUND_SETS, deal, action, legalCards, advance } = require('../lib/game');

const SCENARIOS = Object.freeze(['lobby', 'trump', 'bid', 'play', 'trick', 'roundEnd', 'finished']);
const SAMPLE_NAMES = ['Tester', 'Nakske', 'FCDB', 'Bien'];

function sampleRound(n, index) {
  // Plausible public score history for previews, without altering game rules.
  const base = Math.floor(n / 4);
  const won = [base, base, base, n - 3 * base];
  const bids = [...won];
  // Make the bid total different from the number of available tricks.
  bids[3] = won[3] < n ? won[3] + 1 : Math.max(0, won[3] - 1);
  const delta = won.map((tricks, seat) =>
    tricks === bids[seat] ? (n >= 8 ? 10 : 5) : -Math.abs(tricks - bids[seat]));
  return { n, bids, won, delta, index };
}

function setBids(room) {
  const game = room.game;
  if (game.phase === 'trump') action(room, game.leader, 'trump', 2);
  while (game.phase === 'bid') {
    const seat = (game.leader + game.bidIndex) % 4;
    // Zero is always a valid demonstration bid, including for the last seat.
    action(room, seat, 'bid', 0);
  }
}

function createScenarioRoom({ code, token, socketId, scenario }) {
  if (!SCENARIOS.includes(scenario)) throw new Error('Onbekend testscenario');
  const rounds = [...ROUND_SETS[26]];
  const players = SAMPLE_NAMES.map((name, seat) => seat === 0
    ? { name, token, socket: socketId, ready: false }
    : { name, bot: true, token: `test-bot-${seat}`, socket: null,
        difficulty: 'hard', style: 'tactician', ready: true });
  const room = {
    code, cardTheme: 'modern', rounds, host: 0, players,
    game: null, devRoom: true,
    // Completed phases stay on screen until another dev scenario is selected.
    devFreeze: ['trick', 'roundEnd', 'finished'].includes(scenario),
  };

  if (scenario === 'lobby') return room;

  const lastRound = scenario === 'finished';
  const round = lastRound ? rounds.length - 1 : 0;
  const history = lastRound ? rounds.map((n, i) => sampleRound(n, i)) : [];
  const scores = [0, 0, 0, 0];
  history.forEach(entry => entry.delta.forEach((points, seat) => { scores[seat] += points; }));
  room.game = { round, scores, history, fireUsed: [false, false, false, false] };
  deal(room);

  if (scenario === 'trump') return room;
  if (scenario === 'bid') {
    if (room.game.phase === 'trump') action(room, room.game.leader, 'trump', 2);
    return room;
  }

  setBids(room);

  if (scenario === 'trick') {
    // Show four authentic legally played cards with the existing rules.
    for (let i = 0; i < 4; i++) {
      const seat = room.game.current;
      action(room, seat, 'play', legalCards(room.game, seat)[0].id);
    }
  }
  if (scenario === 'roundEnd') {
    const row = sampleRound(room.game.n, 0);
    room.game.bids = [...row.bids];
    room.game.won = [...row.won];
    room.game.delta = [...row.delta];
    room.game.scores = [...row.delta];
    room.game.history = [row];
    room.game.phase = 'roundEnd';
    room.game.phaseDeadline = Date.now() + 10_000;
  }
  if (scenario === 'finished') {
    room.game.phase = 'finished';
    // Ensure there is an undisputed winner for celebration previews.
    room.game.scores[0] += 8;
  }
  return room;
}

module.exports = { createScenarioRoom, SCENARIOS };
