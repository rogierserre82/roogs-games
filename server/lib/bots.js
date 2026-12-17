'use strict';

/**
 * Boerenbridge bots — only public cards and the bot's own hand are
 * inspected. Easy bots make mistakes, normal bots are pragmatic, and hard bots
 * use an individual playing profile with small personality differences.
 */
const crypto = require('node:crypto');
const { legalCards } = require('./game');

const BOT_NAMES = [
  'Nakske', 'BestyMark', 'PSV040', 'Oompje', 'Jedeska',
  'FCDB', 'TanteEs', 'Talleke', 'Bien',
];
const BOT_STYLES = ['bold', 'careful', 'tactical', 'playful'];
const randomChoice = values => values[crypto.randomInt(values.length)];
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

// A persistent personality per named hard bot. Values determine strategic
// preferences, not guaranteed wins. FCDB keeps his explicitly requested trump rule.
const HARD_PROFILES = Object.freeze({
  Nakske:     { name: 'De jager',         aggression: 1.9, preserveTrump: 0.0, saveHigh: 0.0, longSuit: 0.3, variation: 0.35, bidTilt: 0.60},
  BestyMark:  { name: 'De boekhouder',    aggression: 0.2, preserveTrump: 0.9, saveHigh: 1.4, longSuit: 0.2, variation: 0.12, bidTilt:-0.15},
  PSV040:     { name: 'De troefspaarder', aggression: 0.6, preserveTrump: 3.3, saveHigh: 0.7, longSuit: 0.3, variation: 0.20, bidTilt: 0.05},
  Oompje:     { name: 'De sluwerik',      aggression: 0.0, preserveTrump: 1.4, saveHigh: 2.2, longSuit: 1.4, variation: 0.50, bidTilt:-0.45},
  Jedeska:    { name: 'De kaartenteller', aggression: 0.8, preserveTrump: 1.1, saveHigh: 0.8, longSuit: 0.8, variation: 0.10, bidTilt: 0.00},
  FCDB:       { name: 'De troeframmer',   aggression: 1.2, preserveTrump:-3.0, saveHigh: 0.2, longSuit: 0.0, variation: 0.10, bidTilt: 0.35},
  TanteEs:    { name: 'De voorzichtige',  aggression:-0.7, preserveTrump: 2.4, saveHigh: 1.3, longSuit: 0.2, variation: 0.15, bidTilt:-0.60},
  Talleke:    { name: 'De verrasser',     aggression: 0.9, preserveTrump: 0.8, saveHigh: 0.4, longSuit: 1.1, variation: 1.60, bidTilt: 0.15},
  Bien:       { name: 'De eindspeler',    aggression: 0.5, preserveTrump: 2.0, saveHigh: 1.9, longSuit: 0.5, variation: 0.20, bidTilt:-0.10},
});
const STYLE_PROFILES = {
  bold: HARD_PROFILES.Nakske,
  careful: HARD_PROFILES.TanteEs,
  tactical: HARD_PROFILES.Jedeska,
  playful: HARD_PROFILES.Talleke,
};
function hardProfile(botName, style) {
  return HARD_PROFILES[botName] || STYLE_PROFILES[style] || HARD_PROFILES.Jedeska;
}
const randomUnit = () => crypto.randomInt(1_000_000) / 1_000_000;

function analyzeHand(hand, trump) {
  const suitCounts = [0, 0, 0, 0];
  let honours = 0;
  let trumps = 0;
  let aces = 0;
  let kings = 0;
  for (const card of hand) {
    suitCounts[card.s]++;
    if (card.r >= 10) honours++;
    if (card.r === 12) aces++;
    if (card.r === 11) kings++;
    if (trump !== null && card.s === trump) trumps++;
  }
  return {
    suitCounts,
    honours,
    trumps,
    aces,
    kings,
    longestSuit: Math.max(...suitCounts),
    shortSuits: suitCounts.filter(count => count <= 1).length,
  };
}

function estimateTricks(game, seat, difficulty, style, botName = '') {
  const hand = game.hands[seat];
  const trump = game.trump;
  let estimatedTricks = 0;

  for (const card of hand) {
    const rank = card.r;
    if (difficulty === 'easy') {
      estimatedTricks += rank >= 11 ? 0.56 : rank >= 9 ? 0.18 : 0.02;
    } else if (difficulty === 'normal') {
      estimatedTricks += rank === 12 ? 0.86 : rank === 11 ? 0.60 :
        rank === 10 ? 0.34 : rank === 9 ? 0.13 : 0.02;
    } else {
      estimatedTricks += rank === 12 ? 0.94 : rank === 11 ? 0.72 :
        rank === 10 ? 0.43 : rank === 9 ? 0.19 : 0.025;
    }
    if (card.s === trump) {
      estimatedTricks += difficulty === 'hard'
        ? (rank >= 9 ? 0.39 : 0.19) : 0.15;
    }
  }

  if (difficulty === 'hard') {
    const profile = hardProfile(botName, style);
    const summary = analyzeHand(hand, trump);
    const longSuitBonus = Math.max(0, summary.longestSuit - 4) * 0.06;
    const trumpBonus = trump === null ? 0 : Math.max(0, summary.suitCounts[trump] - 3) * 0.14;
    estimatedTricks += profile.bidTilt + longSuitBonus + trumpBonus +
      (randomUnit() - 0.5) * (0.55 + profile.variation * 0.30);
  } else {
    const mood = style === 'bold' ? 0.7
      : style === 'careful' ? -0.55
        : style === 'playful' ? (randomUnit() - 0.5) * 1.4 : 0;
    const noise = difficulty === 'easy' ? (randomUnit() - 0.5) * 2 : 0;
    estimatedTricks += mood + noise;
  }

  return clamp(estimatedTricks, 0, game.n);
}

function botBid(game, seat, difficulty, style, botName = '') {
  let bid = Math.round(estimateTricks(game, seat, difficulty, style, botName));
  bid = Math.max(0, Math.min(game.n, bid));
  // The fourth bidder may not make the total equal the available tricks.
  if (game.bidIndex === 3 &&
      game.bids.reduce((total, value) => total + (Number.isInteger(value) ? value : 0), 0) + bid === game.n) {
    bid = bid < game.n ? bid + 1 : bid - 1;
  }
  return bid;
}

function playedIds(game) {
  return new Set((game.playedCards || []).map(entry => entry.card.id));
}
function unseenHigher(game, seat, card, played = playedIds(game)) {
  const own = new Set(game.hands[seat].map(c => c.id));
  let count = 0;
  for (let rank = card.r + 1; rank < 13; rank++) {
    const id = card.s * 13 + rank;
    if (!played.has(id) && !own.has(id)) count++;
  }
  return count;
}
function unseenTrumps(game, seat, played = playedIds(game)) {
  if (game.trump === null) return 0;
  const own = new Set(game.hands[seat].map(c => c.id));
  let count = 0;
  for (let rank = 0; rank < 13; rank++) {
    const id = game.trump * 13 + rank;
    if (!played.has(id) && !own.has(id)) count++;
  }
  return count;
}
function trickPower(card, ledSuit, trump) {
  if (card.s === trump) return 100 + card.r;
  if (card.s === ledSuit) return 20 + card.r;
  return card.r;
}

/** Deduced void suits: only derive these from completed/open public tricks. */
function knownVoids(game) {
  const voids = Array.from({ length: 4 }, () => new Set());
  const tricks = new Map();
  for (const entry of game.playedCards || []) {
    if (!tricks.has(entry.trick)) tricks.set(entry.trick, []);
    tricks.get(entry.trick).push(entry);
  }
  for (const entries of tricks.values()) {
    const led = entries[0]?.card.s;
    for (const entry of entries.slice(1)) {
      if (entry.card.s !== led) voids[entry.p].add(led);
    }
  }
  return voids;
}

function scoreHardCandidate(game, seat, card, profile, knowledge) {
  const { played, voids, unknownTrumps } = knowledge;
  const trump = game.trump;
  const hand = game.hands[seat];
  const remaining = game.n - game.trickCount;
  const late = 1 - (remaining - 1) / Math.max(1, game.n);
  const target = game.bids[seat];
  const needs = Math.max(0, target - game.won[seat]);
  const wantsTrick = needs > 0;
  const isTrump = card.s === trump;
  const strength = card.r / 12;
  const higher = unseenHigher(game, seat, card, played);
  const reliability = 1 / (1 + higher * 0.8);
  const suitLength = hand.filter(c => c.s === card.s).length;
  const opponentVoids = voids.filter((suits, p) => p !== seat && suits.has(card.s)).length;
  const pressure = Math.min(1.5, needs / Math.max(1, remaining));
  const trumpPenalty = (profile.preserveTrump - late * 1.6) * (isTrump ? 1 : 0);
  const lateSaver = profile.saveHigh * (1 - late) * strength;

  if (!game.trick.length) {
    if (wantsTrick) {
      return 1.6 * strength + 3.0 * reliability +
        profile.aggression * (1.1 * strength + pressure) +
        profile.longSuit * (suitLength - 1) * 0.18 -
        (isTrump ? 0 : opponentVoids * Math.min(1.1, unknownTrumps * 0.09)) -
        trumpPenalty - lateSaver * (profile.name === 'De eindspeler' ? 3.2 : 1) +
        (profile.name === 'De jager' && isTrump ? 4.4 : 0) +
        (profile.name === 'De sluwerik' && card.r < 10 && suitLength >= 2 ? 1.6 : 0);
    }
    return (1 - strength) * 5.2 - (isTrump ? 3.3 : 0) -
      reliability * strength * 1.5 - trumpPenalty +
      profile.longSuit * (suitLength - 1) * 0.07;
  }

  const led = game.trick[0].card.s;
  const currentPower = Math.max(...game.trick.map(t => trickPower(t.card, led, trump)));
  const beats = (card.s === led || isTrump) && trickPower(card, led, trump) > currentPower;
  const playersAfter = 4 - game.trick.length - 1;
  const winConfidence = reliability - playersAfter * 0.1;

  if (wantsTrick) {
    if (beats) {
      return 10.0 + profile.aggression * 0.9 + pressure * 1.8 +
        winConfidence * (profile.name === 'De kaartenteller' ? 3.5 : 1.4) -
        strength * (1.8 + profile.saveHigh * 1.1) -
        trumpPenalty - lateSaver;
    }
    return 2.0 + (1 - strength) * 2.4 + profile.saveHigh * strength * -0.45 -
      (isTrump ? 1.1 : 0);
  }
  if (!beats) {
    return 11.0 + strength * (2.0 - profile.saveHigh * 0.35) -
      (isTrump ? 2.2 : 0);
  }
  return -1.0 - strength * (2.1 + profile.saveHigh * 0.5) - trumpPenalty;
}

function hardBotCard(game, seat, botName, style) {
  const legal = legalCards(game, seat);
  if (!legal.length) throw new Error('Bot heeft geen speelbare kaarten');
  const trump = game.trump;
  const trumps = legal.filter(c => c.s === trump);
  if (botName === 'FCDB' && trumps.length) {
    return [...trumps].sort((a, b) => a.r - b.r)[0].id;
  }
  const profile = hardProfile(botName, style);
  const played = playedIds(game);
  const knowledge = {
    played,
    voids: knownVoids(game),
    unknownTrumps: unseenTrumps(game, seat, played),
  };
  const scored = legal.map(card => ({
    card,
    score: scoreHardCandidate(game, seat, card, profile, knowledge) +
      (randomUnit() - 0.5) * profile.variation,
  }));
  scored.sort((a, b) => b.score - a.score);
  const window = 0.6 + profile.variation * 0.65;
  const contenders = scored.filter(choice => choice.score >= scored[0].score - window);
  const weights = contenders.map(choice => Math.exp((choice.score - scored[0].score) * 1.8));
  let roll = randomUnit() * weights.reduce((sum, weight) => sum + weight, 0);
  for (let i = 0; i < contenders.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return contenders[i].card.id;
  }
  return contenders.at(-1).card.id;
}

function pickBotCard(game, seat, difficulty, style, botName) {
  const legal = legalCards(game, seat);
  if (!legal.length) throw new Error('Bot heeft geen speelbare kaarten');
  if (difficulty === 'hard') return hardBotCard(game, seat, botName, style);

  const trump = game.trump;
  const trumpCards = legal.filter(card => card.s === trump);
  if (botName === 'FCDB' && trumpCards.length) {
    return [...trumpCards].sort((a, b) => a.r - b.r)[0].id;
  }
  if (difficulty === 'easy') return randomChoice(legal).id;
  if (style === 'playful' && randomUnit() < 0.08) return randomChoice(legal).id;

  const wantsTrick = game.won[seat] < game.bids[seat];
  const sortLow = cards => [...cards].sort((a, b) => a.r - b.r);
  if (!game.trick.length) {
    if (!wantsTrick) return [...legal].sort((a, b) =>
      (a.s === trump) - (b.s === trump) || a.r - b.r)[0].id;
    return [...legal].sort((a, b) =>
      (b.r + (b.s === trump ? 15 : 0)) -
      (a.r + (a.s === trump ? 15 : 0)))[0].id;
  }
  const led = game.trick[0].card.s;
  const power = Math.max(...game.trick.map(card => trickPower(card.card, led, trump)));
  const winning = legal.filter(card =>
    (card.s === led || card.s === trump) && trickPower(card, led, trump) > power);
  const losing = legal.filter(card => !winning.includes(card));
  if (wantsTrick && winning.length) return sortLow(winning)[0].id;
  if (!wantsTrick && losing.length) return [...losing].sort((a, b) =>
    (b.s !== trump) - (a.s !== trump) || b.r - a.r)[0].id;
  if (wantsTrick && losing.length) return sortLow(losing)[0].id;
  return [...legal].sort((a, b) =>
    trickPower(a, led, trump) - trickPower(b, led, trump))[0].id;
}

module.exports = {
  BOT_NAMES,
  BOT_STYLES,
  HARD_PROFILES,
  hardProfile,
  knownVoids,
  randomChoice,
  botBid,
  pickBotCard,
  unseenHigher,
};
