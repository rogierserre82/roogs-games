/* Generated from authoritative shared game/bot rules: do not hand edit. */
(function(global){
'use strict';
const secureRandom={randomInt(min,max){if(max===undefined){max=min;min=0;}if(!Number.isSafeInteger(min)||!Number.isSafeInteger(max)||max<=min)throw Error('Invalid random range');const size=max-min;const limit=Math.floor(0x100000000/size)*size;const array=new Uint32Array(1);let n;do{global.crypto.getRandomValues(array);n=array[0];}while(n>=limit);return min+(n%size);}};
const modules={};
function load(name,factory){const mod={exports:{}};factory(mod,mod.exports,(id)=>id==='node:crypto'?secureRandom:modules[id]);modules[name]=mod.exports;}
load('./game',function(module,exports,require){
'use strict';

// Roog's Boerenbridge: core rules. The server is always authoritative.
const crypto = require('node:crypto');

const SUITS = ['♣', '♦', '♥', '♠'];
const SUIT_ORDER = [3, 2, 0, 1]; // ♣ last, ♦ third, ♥ first, ♠ second
const ROUND_SETS = Object.freeze({
  26: [...Array.from({ length: 13 }, (_, i) => 13 - i),
       ...Array.from({ length: 13 }, (_, i) => i + 1)],
  12: [13, 12, 11, 10, 9, 8, 8, 9, 10, 11, 12, 13],
  6: [10, 9, 8, 8, 9, 10],
});

function makeDeck() {
  const cards = Array.from({ length: 52 }, (_, id) => ({
    id,
    s: Math.floor(id / 13),
    r: id % 13,
  }));

  for (let i = cards.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}

function sortHand(hand) {
  hand.sort((a, b) => SUIT_ORDER[a.s] - SUIT_ORDER[b.s] || a.r - b.r);
  return hand;
}

function deal(room) {
  const game = room.game;
  const count = room.rounds[game.round];
  const deck = makeDeck();

  Object.assign(game, {
    gameType: room.gameType,
    n: count,
    leader: game.round % 4,
    hands: [[], [], [], []],
    trump: null,
    diceRoll: null,
    bids: [null, null, null, null],
    won: [0, 0, 0, 0],
    trick: [],
    trickCount: 0,
    bidIndex: 0,
    lastWinner: null,
    lastTrick: null,
    delta: null,
    phaseDeadline: null,
    insultCounts: [0, 0, 0, 0],
    laughCounts: [0, 0, 0, 0],
    ready: [],
    playedCards: [], // Private server-side memory for tactical bots.
    // passUsed persists across rounds; deal() deliberately does not reset it.
  });

  for (let round = 0; round < count; round++) {
    for (let seat = 0; seat < 4; seat++) {
      game.hands[seat].push(deck.pop());
    }
  }
  game.hands.forEach(sortHand);

  // At 13 cards there is no remaining card to reveal, so trump is selected blind.
  if (room.gameType === 'hoeist') {
    // Hoeist?: first bidder rolls a fair six-sided die before any bidding.
    game.trump = null;
    game.phase = 'dice';
  } else {
    game.trump = count === 13 ? null : deck[deck.length - 1].s;
    game.phase = count === 13 ? 'trump' : 'bid';
  }
  game.current = game.leader;
}

function legalCards(game, seat) {
  const hand = game.hands[seat];
  if (!game.trick.length) return hand;

  const ledSuit = game.trick[0].card.s;
  const following = hand.filter(card => card.s === ledSuit);
  return following.length ? following : hand;
}

function trickWinner(game) {
  const ledSuit = game.trick[0].card.s;
  const power = card => {
    if (card.s === game.trump) return 100 + card.r;
    if (card.s === ledSuit) return 20 + card.r;
    return card.r;
  };

  return game.trick.reduce((best, current) =>
    power(current.card) > power(best.card) ? current : best).p;
}

function scoreRound(room) {
  const game = room.game;
  game.delta = game.won.map((won, seat) => {
    const bid = game.bids[seat];
    if (room.gameType === 'hoeist') {
      if (bid === 'PAS') return 0;
      // Zero is worth three points in Hoeist?, even when missed.
      const points = bid === 0 ? 3 : bid;
      return won === bid ? points : -points;
    }
    // Keep Boerenbridge's original scoring strictly unchanged.
    if (won === bid) return game.n >= 8 ? 10 : 5;
    return -Math.abs(won - bid);
  });

  game.delta.forEach((points, seat) => {
    game.scores[seat] += points;
  });

  game.history.push({
    n: game.n,
    bids: [...game.bids],
    won: [...game.won],
    delta: [...game.delta],
  });
  game.phase = 'roundEnd';
}

function advance(room, expectedPhase) {
  const game = room.game;
  if (expectedPhase === 'diceResult' && game.phase === 'diceResult' && room.gameType === 'hoeist') {
    // On a six the first bidder may choose a suit after seeing their hand.
    game.phase = game.diceRoll === 6 ? 'trump' : 'bid';
    game.current = game.leader;
  } else if (expectedPhase === 'trickEnd' && game.phase === 'trickEnd') {
    game.trickCount++;
    game.trick = [];
    game.current = game.lastWinner;
    game.lastWinner = null;
    if (game.trickCount === game.n) scoreRound(room);
    else game.phase = 'play';
  } else if (expectedPhase === 'roundEnd' && game.phase === 'roundEnd') {
    game.round++;
    if (game.round === room.rounds.length) game.phase = 'finished';
    else deal(room);
  } else {
    throw new Error('Deze fase kan nog niet worden afgesloten');
  }

  game.phaseDeadline = null;
  game.ready = [];
}

function action(room, seat, type, data) {
  const game = room.game;
  if (!game) throw new Error('Partij nog niet gestart');

  if (type === 'rollDice') {
    if (room.gameType !== 'hoeist' || game.phase !== 'dice' || seat !== game.leader) {
      throw new Error('Je mag nu niet met de dobbelsteen gooien');
    }
    // Roll server-side only; no caller-supplied result can influence it.
    game.diceRoll = crypto.randomInt(1, 7);
    const suitByFace = { 2: 2, 3: 3, 4: 1, 5: 0 };
    game.trump = suitByFace[game.diceRoll] ?? null;
    game.phase = 'diceResult';
    return;
  }

  if (type === 'trump') {
    if (game.phase !== 'trump' || seat !== game.leader ||
        (room.gameType === 'hoeist' && game.diceRoll !== 6) ||
        !Number.isInteger(data) || data < 0 || data > 3) {
      throw new Error('Je mag nu geen troef kiezen');
    }
    game.trump = data;
    game.phase = 'bid';
    return;
  }

  if (type === 'bid' || type === 'pass') {
    const bidder = (game.leader + game.bidIndex) % 4;
    if (game.phase !== 'bid' || seat !== bidder) {
      throw new Error('Niet jouw beurt om te bieden');
    }
    if (type === 'pass') {
      if (room.gameType !== 'hoeist') throw new Error('PAS bestaat alleen in Hoeist?');
      if (!Array.isArray(game.passUsed)) game.passUsed = [false, false, false, false];
      if (game.passUsed[seat]) throw new Error('Je hebt je PAS al gebruikt in deze partij');
      if (game.bids.includes('PAS')) throw new Error('Er heeft deze ronde al iemand gepast');
      game.passUsed[seat] = true;
      game.bids[bidder] = 'PAS';
    } else {
      if (!Number.isInteger(data) || data < 0 || data > game.n) {
        throw new Error('Ongeldig bod');
      }
      const priorBids = game.bids.reduce((sum, bid) =>
        sum + (Number.isInteger(bid) ? bid : 0), 0);
      if (game.bidIndex === 3 && priorBids + data === game.n) {
        throw new Error('De som van de biedingen mag niet gelijk zijn aan het aantal slagen');
      }
      game.bids[bidder] = data;
    }
    game.bidIndex++;
    if (game.bidIndex === 4) {
      game.phase = 'play';
      game.current = game.leader;
    }
    return;
  }

  if (type === 'play') {
    if (game.phase !== 'play' || seat !== game.current) {
      throw new Error('Niet jouw beurt');
    }
    const chosen = game.hands[seat].find(card => card.id === data);
    if (!chosen) throw new Error('Kaart niet in je hand');
    if (!legalCards(game, seat).some(card => card.id === chosen.id)) {
      throw new Error('Je moet kleur bekennen');
    }

    game.hands[seat] = game.hands[seat].filter(card => card.id !== chosen.id);
    game.playedCards.push({ p: seat, card: chosen, trick: game.trickCount });
    game.trick.push({ p: seat, card: chosen });

    if (game.trick.length === 4) {
      game.lastWinner = trickWinner(game);
      game.lastTrick = {
        cards: game.trick.map(played => ({ ...played })),
        winner: game.lastWinner,
      };
      game.won[game.lastWinner]++;
      game.phase = 'trickEnd';
    } else {
      game.current = (seat + 1) % 4;
    }
    return;
  }

  throw new Error('Onbekende of niet-toegestane actie');
}

module.exports = { SUITS, ROUND_SETS, deal, advance, action, legalCards, trickWinner, sortHand };

});
load('./bots',function(module,exports,require){
'use strict';

/**
 * Boerenbridge / Hoeist? bots — only public cards and the bot's own hand are
 * inspected. Easy bots make mistakes, normal bots are pragmatic, and hard bots
 * use an individual playing profile with small personality differences.
 */
const crypto = require('node:crypto');
const { legalCards } = require('./game');

const BOT_NAMES = [
  'Ming', 'BestyMark', 'Henk', 'Oompje', 'Jedeska',
  'Camila', 'TanteEs', 'Talleke', 'Bien',
];
const BOT_STYLES = ['bold', 'careful', 'tactical', 'playful'];
const randomChoice = values => values[crypto.randomInt(values.length)];
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

// A persistent personality per named hard bot. Values determine strategic
// preferences, not guaranteed wins. Camila keeps her aggressive trump rule.
const HARD_PROFILES = Object.freeze({
  Ming:       { name: 'De troefbewaarder', aggression:-0.2, preserveTrump:3.6, saveHigh:1.9, longSuit:0.4, variation:0.08, bidTilt:-0.15, passBias:0.40, exactBias:0.55, zeroBias:0.24 },
  // Legacy aggressive profile for old bot aliases and the generic bold style.
  Nakske:     { name: 'De jager',         aggression: 1.9, preserveTrump: 0.0, saveHigh: 0.0, longSuit: 0.3, variation: 0.35, bidTilt: 0.60, passBias: -1.40, exactBias: -0.15, zeroBias: -0.55 },
  BestyMark:  { name: 'De boekhouder',    aggression: 0.2, preserveTrump: 0.9, saveHigh: 1.4, longSuit: 0.2, variation: 0.12, bidTilt:-0.15, passBias:  0.65, exactBias:  0.70, zeroBias:  0.32 },
  Henk:       { name: 'De strateeg',      aggression: 0.5, preserveTrump: 1.9, saveHigh: 1.2, longSuit: 0.5, variation: 0.00, bidTilt: 0.00, passBias:  0.15, exactBias:  0.70, zeroBias:  0.20 },
  Oompje:     { name: 'De sluwerik',      aggression: 0.0, preserveTrump: 1.4, saveHigh: 2.2, longSuit: 1.4, variation: 0.50, bidTilt:-0.45, passBias:  0.25, exactBias:  0.55, zeroBias:  0.26 },
  Jedeska:    { name: 'De kaartenteller', aggression: 0.8, preserveTrump: 1.1, saveHigh: 0.8, longSuit: 0.8, variation: 0.10, bidTilt: 0.00, passBias: -0.10, exactBias:  0.88, zeroBias:  0.10 },
  Camila:     { name: 'De troeframmer',   aggression: 1.2, preserveTrump:-3.0, saveHigh: 0.2, longSuit: 0.0, variation: 0.10, bidTilt: 0.35, passBias: -1.05, exactBias: -0.10, zeroBias: -0.40 },
  TanteEs:    { name: 'De voorzichtige',  aggression:-0.7, preserveTrump: 2.4, saveHigh: 1.3, longSuit: 0.2, variation: 0.15, bidTilt:-0.60, passBias:  0.95, exactBias:  0.62, zeroBias:  0.48 },
  Talleke:    { name: 'De verrasser',     aggression: 0.9, preserveTrump: 0.8, saveHigh: 0.4, longSuit: 1.1, variation: 1.60, bidTilt: 0.15, passBias: -0.05, exactBias:  0.10, zeroBias: -0.12 },
  Bien:       { name: 'De eindspeler',    aggression: 0.5, preserveTrump: 2.0, saveHigh: 1.9, longSuit: 0.5, variation: 0.20, bidTilt:-0.10, passBias:  0.18, exactBias:  0.72, zeroBias:  0.20 },
});
const STYLE_PROFILES = {
  bold: HARD_PROFILES.Nakske,
  careful: HARD_PROFILES.TanteEs,
  tactical: HARD_PROFILES.Jedeska,
  playful: HARD_PROFILES.Talleke,
};
function hardProfile(botName, style) {
  // Legacy offline saves/online rooms can still use the two previous names.
  const currentName = isHenk(botName) ? 'Henk' : isCamila(botName) ? 'Camila' : botName;
  return HARD_PROFILES[currentName] || STYLE_PROFILES[style] || HARD_PROFILES.Jedeska;
}
const isHenk = botName => botName === 'Henk' || botName === 'PSV040';
const isCamila = botName => botName === 'Camila' || botName === 'FCDB';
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

// Henk is a special expert opponent in Hoeist? only. Its choices use its own
// cards, current bids and the public trick history — never other players' hands.
function psvProbabilityEstimate(game, seat, selectedTrump = game.trump) {
  const hand = game.hands[seat];
  if (!hand?.length) return 0;
  const countBySuit = [0, 0, 0, 0];
  for (const card of hand) countBySuit[card.s]++;
  const cardIds = new Set(hand.map(card => card.id));
  let estimate = 0;
  for (const card of hand) {
    const isTrump = selectedTrump !== null && card.s === selectedTrump;
    const length = countBySuit[card.s];
    // Strength estimate based on rank, suit and trump. These are probabilities
    // of trick potential, not guaranteed points or knowledge of other hands.
    const base = [0.008, 0.012, 0.018, 0.025, 0.04, 0.06, 0.08,
      0.11, 0.17, 0.26, 0.40, 0.64, 0.90][card.r];
    const value = isTrump ? base + 0.20 + (card.r >= 9 ? 0.10 : 0) :
      base * Math.max(0.74, 1 - 0.06 * Math.max(0, length - 3));
    estimate += value;
  }
  const totalTrumps = selectedTrump === null ? 0 : countBySuit[selectedTrump];
  estimate += Math.max(0, totalTrumps - 3) * 0.12;
  // The highest consecutive trump ranks are under our control. Ace and King
  // of trump are two potential winners even if many other cards are weak.
  // Never model fewer expected wins than those directly secured trump tricks.
  let topTrumpWinners = 0;
  if (selectedTrump !== null) {
    for (let rank = 12; rank >= 0; rank--) {
      if (!cardIds.has(selectedTrump * 13 + rank)) break;
      topTrumpWinners++;
    }
  }
  return clamp(Math.max(estimate, topTrumpWinners), 0, game.n);
}

function henkSecureTrumpWinners(game, seat, trump = game.trump) {
  if (trump === null || trump === undefined) return 0;
  const ids = new Set(game.hands[seat].map(card => card.id));
  let winners = 0;
  for (let rank = 12; rank >= 0; rank--) {
    if (!ids.has(trump * 13 + rank)) break;
    winners++;
  }
  return Math.min(game.n, winners);
}

function psvBidRankings(game, seat) {
  const mean = psvProbabilityEstimate(game, seat);
  const secureTrumps = henkSecureTrumpWinners(game, seat);
  // Rank candidates by likelihood of reaching the prediction, not only the
  // peculiar +/-bid score. Previously a very strong hand could bid 1 merely
  // because missing a high bid costs more. Henk now chooses a realistic target.
  const sd = 0.68 + Math.sqrt(game.n) * 0.21;
  const candidates = allowedBidCandidates(game);
  const scored = candidates.map(bid => {
    const z = (bid - mean) / sd;
    const likelihood = Math.exp(-0.5 * z * z);
    const reward = bid === 0 ? 3 : bid;
    const plausible = Math.max(0, secureTrumps - bid);
    // Prediction accuracy is primary; scoring reward is a small tiebreaker.
    // Secure top trump winners strongly discourage irrational underbidding.
    const utility = likelihood * 10 + (2 * likelihood - 1) * reward * 0.08 -
      Math.abs(bid - mean) * 0.12 - plausible * 12;
    return {bid, utility, probability: likelihood, mean, secureTrumps};
  });
  return scored.sort((a, b) => b.utility - a.utility ||
    Math.abs(a.bid - mean) - Math.abs(b.bid - mean) || a.bid - b.bid);
}

function psvShouldPass(game, seat) {
  if (game.passUsed?.[seat] || game.bids.includes('PAS')) return false;
  const best = psvBidRankings(game, seat)[0];
  if (!best || best.secureTrumps > 0) return false;
  // A once-per-game PAS may be worthwhile with a genuinely uncertain hand,
  // especially near the end, but never just to avoid a high predicted bid.
  const remainingRounds = 12 - game.round;
  const p = best.probability;
  return remainingRounds <= 3 && p < 0.28 && best.bid <= 1;
}

function psvTrump(game, seat) {
  const suits = [0, 1, 2, 3];
  return suits.sort((a, b) =>
    psvProbabilityEstimate(game, seat, b) - psvProbabilityEstimate(game, seat, a))[0];
}

// Estimate whether a particular card will hold the CURRENT trick, sampling
// only unseen cards. Opponent hidden cards are never read. Sampling is bounded
// to keep the Android user interface responsive.
function psvWinProbability(game, seat, candidate, voids, played, seed) {
  const led = game.trick[0]?.card.s ?? candidate.s;
  const participants = [...game.trick, {p:seat,card:candidate}];
  const future = 3 - game.trick.length;
  const ownIds = new Set(game.hands[seat].map(card => card.id));
  const unknown = [];
  for (let id = 0; id < 52; id++) {
    if (!ownIds.has(id) && !played.has(id))
      unknown.push({id,s:Math.floor(id/13),r:id%13});
  }
  let state = (seed >>> 0) || 1;
  function rand(){state^=state<<13;state^=state>>>17;state^=state<<5;return (state>>>0)/4294967296;}
  // If this is the final card of a trick, the actual outcome is known.
  if (future === 0) {
    const winner = participants.reduce((best, next) =>
      trickPower(next.card,led,game.trump)>trickPower(best.card,led,game.trump)?next:best);
    return Number(winner.p === seat);
  }
  const samples = game.n <= 6 ? 36 : 48;
  let wins = 0;
  for (let run=0;run<samples;run++) {
    const pool=unknown.slice();
    for (let i=pool.length-1;i>0;i--){const j=Math.floor(rand()*(i+1));[pool[i],pool[j]]=[pool[j],pool[i]];}
    const trick=participants.slice();
    for (let k=0;k<future;k++) {
      const p=(seat+1+k)%4;
      const count=Math.max(1,game.n-game.trickCount);
      const eligible=pool.filter(card=>!voids[p].has(card.s));
      const drawn=[];
      for (let i=0;i<count && eligible.length;i++) {
        const index=Math.floor(rand()*eligible.length);
        const card=eligible.splice(index,1)[0];
        drawn.push(card);
        const pi=pool.findIndex(v=>v.id===card.id);
        if(pi>=0)pool.splice(pi,1);
      }
      if (!drawn.length) {
        // Rare inconsistent inferred-void constraint; fall back gracefully.
        if(!pool.length)continue;
        drawn.push(pool.splice(Math.floor(rand()*pool.length),1)[0]);
      }
      const follow=drawn.filter(card=>card.s===led);
      const legal=follow.length?follow:drawn;
      const highest=trick.reduce((best,v)=>
        trickPower(v.card,led,game.trump)>trickPower(best.card,led,game.trump)?v:best);
      const beat=legal.filter(card=>trickPower(card,led,game.trump)>trickPower(highest.card,led,game.trump));
      const target=game.bids[p]==='PAS'?0:(game.bids[p]||0);
      const needs=target>game.won[p];
      const preferWin=needs ? rand()<0.82 : rand()<0.15;
      const list=preferWin&&beat.length?beat:legal;
      // Opponents often take the cheapest available winner, otherwise safely
      // shed high losers when their own target has already been reached.
      const pick=preferWin&&beat.length ?
        list.reduce((a,b)=>trickPower(a,led,game.trump)<trickPower(b,led,game.trump)?a:b) :
        list.reduce((a,b)=>needs ? (a.r<b.r?a:b) : (a.r>b.r?a:b));
      trick.push({p,card:pick});
    }
    const winner=trick.reduce((best,next)=>
      trickPower(next.card,led,game.trump)>trickPower(best.card,led,game.trump)?next:best);
    if(winner.p===seat)wins++;
  }
  return wins/samples;
}

function psvPickCard(game, seat) {
  const legal=legalCards(game,seat);
  if (!legal.length) throw Error('Bot heeft geen speelbare kaarten');
  if (legal.length===1)return legal[0].id;
  const played=playedIds(game);
  const voids=knownVoids(game);
  const remaining=game.n-game.trickCount;
  const bid=game.bids[seat];
  const needs=bid==='PAS'?0:Math.max(0,(bid||0)-game.won[seat]);
  const pressure=clamp(needs/Math.max(1,remaining),0,1);
  // When Henk is void in the led suit, a cheap trump can win just as well as
  // the Ace. Prefer the LOWEST winning trump instead of wasting his strongest.
  // If he does not need another trick, discard a non-trump whenever possible.
  if (game.trick.length && game.trump !== null &&
      game.trick[0].card.s !== game.trump &&
      !game.hands[seat].some(card => card.s === game.trick[0].card.s)) {
    const trumps = legal.filter(card => card.s === game.trump);
    if (trumps.length) {
      const led = game.trick[0].card.s;
      const currentPower = Math.max(...game.trick.map(entry => trickPower(entry.card,led,game.trump)));
      const winning = trumps.filter(card => trickPower(card,led,game.trump) > currentPower)
        .sort((a,b) => a.r-b.r);
      const offSuit = legal.filter(card => card.s !== game.trump);
      if (needs > 0 && winning.length) return winning[0].id;
      // Do not win an unwanted extra trick with trump, and keep the high trump
      // for future tricks where a lower trump would not suffice.
      if (offSuit.length) return offSuit.sort((a,b) => b.r-a.r || a.id-b.id)[0].id;
      return [...trumps].sort((a,b) => a.r-b.r)[0].id;
    }
  }
  const score=legal.map(card=>{
    const seed=(game.round*1619+game.trickCount*5431+seat*73+card.id*4079+game.trick.length*139)>>>0;
    const win=psvWinProbability(game,seat,card,voids,played,seed);
    const isTrump=card.s===game.trump;
    const higher=unseenHigher(game,seat,card,played);
    const futureValue=1/(1+0.8*higher)+ (isTrump?0.65:0) +card.r/36;
    let value;
    if (needs>0) {
      value=win*(4.5+7*pressure)-
        futureValue*(1-pressure)*1.15 -
        (isTrump ? 0.55*(1-pressure) : 0);
      // If all remaining tricks are needed, prioritize certainty absolutely.
      if(needs>=remaining)value+=win*6;
    } else {
      // Already fulfilled a bid: prefer losing a trick and discarding future
      // hazards; don't throw away a safe low card if a high loser is available.
      value=(1-win)*7 + futureValue*(1-win)*1.2 - win*futureValue;
    }
    return {card,value};
  });
  score.sort((a,b)=>b.value-a.value || a.card.id-b.card.id);
  return score[0].card.id;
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

function allowedBidCandidates(game) {
  const blocked = game.bidIndex === 3
    ? game.bids.reduce((sum, bid) => sum + (Number.isInteger(bid) ? bid : 0), 0)
    : null;
  const candidates = [];
  for (let bid = 0; bid <= game.n; bid++) {
    if (blocked !== null && blocked + bid === game.n) continue;
    candidates.push(bid);
  }
  return candidates;
}

function exactBidUtility(game, seat, bid, estimate, profile) {
  const reward = bid === 0 ? 3 : bid;
  const distance = Math.abs(bid - estimate);
  const spread = clamp(0.9 + profile.variation * 0.55 + game.n * 0.05, 0.9, 2.5);
  const successProbability = clamp(Math.exp(-Math.pow(distance / spread, 2)), 0.03, 0.95);
  const highBidBias = bid >= Math.ceil(game.n / 2) ? profile.aggression * 0.22 : 0;
  const zeroBidBias = bid === 0 ? profile.zeroBias : 0;
  const exactnessBonus = (1 - Math.min(1, distance / Math.max(1, game.n))) * profile.exactBias;
  const longSuitPush = bid > estimate && profile.longSuit > 0.9 ? 0.08 * Math.min(2, bid - estimate) : 0;
  const noise = (randomUnit() - 0.5) * (0.18 + profile.variation * 0.10);
  return reward * (2 * successProbability - 1) + highBidBias + zeroBidBias +
    exactnessBonus + longSuitPush + noise;
}

function decideHoeistBid(game, seat, difficulty, style, botName = '') {
  if (isHenk(botName) && game.gameType === 'hoeist') return psvBidRankings(game, seat)[0].bid;
  const estimate = estimateTricks(game, seat, difficulty, style, botName);

  if (difficulty !== 'hard') {
    let bid = Math.round(estimate);
    const candidates = allowedBidCandidates(game);
    if (!candidates.includes(bid)) {
      bid = candidates.reduce((best, candidate) =>
        Math.abs(candidate - estimate) < Math.abs(best - estimate) ? candidate : best, candidates[0]);
    }
    return clamp(bid, 0, game.n);
  }

  const profile = hardProfile(botName, style);
  const candidates = allowedBidCandidates(game);
  const scored = candidates.map(bid => ({ bid, score: exactBidUtility(game, seat, bid, estimate, profile) }));
  scored.sort((a, b) => b.score - a.score);

  const window = 0.32 + profile.variation * 0.24;
  const contenders = scored.filter(choice => choice.score >= scored[0].score - window);
  const weights = contenders.map(choice => Math.exp((choice.score - scored[0].score) * 3.1));
  let roll = randomUnit() * weights.reduce((sum, weight) => sum + weight, 0);
  for (let index = 0; index < contenders.length; index++) {
    roll -= weights[index];
    if (roll <= 0) return contenders[index].bid;
  }
  return contenders.at(-1).bid;
}

function botShouldPass(game, seat, difficulty, style, botName = '', gameType = 'boerenbridge') {
  if (gameType !== 'hoeist') return false;
  if (isHenk(botName)) return psvShouldPass(game, seat);
  if ((game.passUsed || [])[seat]) return false;
  if (game.bids.includes('PAS')) return false;

  const hand = game.hands[seat];
  const trump = game.trump;
  const summary = analyzeHand(hand, trump);
  const weakHand = summary.honours <= 1 && summary.aces === 0 && summary.kings === 0 && summary.trumps <= 1;
  const estimate = estimateTricks(game, seat, difficulty, style, botName);
  const bid = decideHoeistBid(game, seat, difficulty, style, botName);
  const reward = bid === 0 ? 3 : bid;

  if (difficulty === 'easy') {
    return weakHand && game.n >= 9 && randomUnit() < 0.08;
  }

  if (difficulty === 'normal') {
    const shaky = reward <= 2 && estimate < 1.4 && weakHand;
    return shaky && game.n >= 8 && randomUnit() < 0.18;
  }

  const profile = hardProfile(botName, style);
  const allScores = allowedBidCandidates(game).map(candidate => exactBidUtility(game, seat, candidate, estimate, profile));
  const bestBidScore = Math.max(...allScores);
  const roundPressure = game.n >= 10 ? 0.18 : game.n >= 8 ? 0.07 : -0.05;
  const weakness = weakHand ? 0.45 : 0;
  const shortness = summary.shortSuits >= 3 && trump === null ? 0.2 : 0;
  const passScore = profile.passBias + roundPressure + weakness + shortness - bestBidScore * 0.42;
  const threshold = isCamila(botName) ? 0.95 : botName === 'TanteEs' ? 0.18 : 0.34;
  return passScore > threshold;
}

/** On a Hoeist? six the first bidder chooses trump using only their own hand. */
function chooseBotTrump(game, seat, difficulty = 'normal', style = 'tactical', botName = '', gameType = 'boerenbridge') {
  if (isHenk(botName) && gameType === 'hoeist') return psvTrump(game, seat);
  const hand = game.hands[seat];
  const profile = difficulty === 'hard' ? hardProfile(botName, style) : null;
  const suits = [0, 1, 2, 3].map(suit => {
    const own = hand.filter(card => card.s === suit);
    const honours = own.reduce((sum, card) => sum + (card.r >= 11 ? 2.1 : card.r === 10 ? 1.2 : card.r >= 8 ? 0.55 : 0.1), 0);
    const length = own.length * (difficulty === 'hard' ? 1.05 : 0.8);
    const styleBonus = profile
      ? (profile.longSuit * Math.max(0, own.length - 2) * 0.35) +
        (profile.aggression * own.filter(card => card.r >= 10).length * 0.16)
      : 0;
    return { suit, value: length + honours + styleBonus + (randomUnit() - 0.5) * (profile?.variation || 0.15) };
  });
  suits.sort((a, b) => b.value - a.value);
  if (gameType === 'hoeist' && difficulty === 'hard' && isCamila(botName) && suits[0].value - suits[1].value < 0.6) {
    // Camila likes forcing the action even with only a slight edge in trump density.
    return suits.sort((a, b) => {
      const aCount = hand.filter(card => card.s === a.suit).length;
      const bCount = hand.filter(card => card.s === b.suit).length;
      return bCount - aCount || b.value - a.value;
    })[0].suit;
  }
  return suits[0].suit;
}

function botBid(game, seat, difficulty, style, botName = '', gameType = 'boerenbridge') {
  if (gameType === 'hoeist') return decideHoeistBid(game, seat, difficulty, style, botName);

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
  if (game.trump === null) return 0; // Hoeist? dice face one: no trump suit.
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
  const target = game.bids[seat] === 'PAS' ? 0 : game.bids[seat];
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

// Ming values trump as an endgame resource. She follows suit whenever required,
// and otherwise keeps trump when there is a sensible non-trump play.
// She may spend a cheap winning trump near the end if her bid requires it.
function mingPickCard(game, seat) {
  const legal = legalCards(game, seat);
  if (!legal.length) throw Error('Bot heeft geen speelbare kaarten');
  if (legal.length === 1 || game.trump === null) return null;
  const hand = game.hands[seat];
  const trump = game.trump;
  const nonTrump = legal.filter(card => card.s !== trump);
  const trumps = legal.filter(card => card.s === trump);
  if (!trumps.length || !nonTrump.length) return null;
  const led = game.trick[0]?.card.s;
  // A trump lead forces a trump response when Ming has trump cards.
  // Following another suit also takes priority over her preference to save.
  if (game.trick.length && (led === trump || hand.some(card => card.s === led))) return null;
  const remaining = game.n - game.trickCount;
  const bid = game.bids[seat];
  const needs = bid === 'PAS' ? 0 : Math.max(0, (bid || 0) - game.won[seat]);
  // Normally keep every trump for the endgame, even when she could ruff now.
  // Exception: when her remaining required wins cannot be postponed, spend the
  // LOWEST trump that currently wins (never waste an Ace unnecessarily).
  if (needs > 0 && remaining <= 2 && needs >= remaining) {
    if (game.trick.length) {
      const current = Math.max(...game.trick.map(v => trickPower(v.card, led, trump)));
      const winners = trumps.filter(card => trickPower(card, led, trump) > current)
        .sort((a,b) => a.r - b.r);
      if (winners.length) return winners[0].id;
    } else {
      return trumps.reduce((lowest, card) => card.r < lowest.r ? card : lowest).id;
    }
  }
  // Otherwise play a non-trump card; hard scoring remains responsible for
  // deciding which non-trump suits/ranks to prioritize.
  const profile = hardProfile('Ming', 'careful');
  const played = playedIds(game);
  const knowledge = {played, voids:knownVoids(game),unknownTrumps:unseenTrumps(game,seat,played)};
  return nonTrump.map(card => ({card,score:scoreHardCandidate(game,seat,card,profile,knowledge)}))
    .sort((a,b) => b.score - a.score || a.card.r - b.card.r)[0].card.id;
}

function hardBotCard(game, seat, botName, style) {
  const legal = legalCards(game, seat);
  if (!legal.length) throw new Error('Bot heeft geen speelbare kaarten');
  const trump = game.trump;
  const trumps = legal.filter(c => c.s === trump);
  if (isCamila(botName) && trumps.length) {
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
  if (isHenk(botName) && game.gameType === 'hoeist') return psvPickCard(game, seat);
  if (game.gameType === 'hoeist' && (botName === 'Ming' || botName === 'Nakske')) {
    const mingCard = mingPickCard(game, seat);
    if (mingCard !== null) return mingCard;
  }
  const legal = legalCards(game, seat);
  if (!legal.length) throw new Error('Bot heeft geen speelbare kaarten');
  if (difficulty === 'hard') return hardBotCard(game, seat, botName, style);

  const trump = game.trump;
  const trumpCards = legal.filter(card => card.s === trump);
  if (isCamila(botName) && trumpCards.length) {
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

module.exports = { chooseBotTrump,
  BOT_NAMES,
  BOT_STYLES,
  HARD_PROFILES,
  hardProfile,
  knownVoids,
  randomChoice,
  botBid,
  botShouldPass,
  pickBotCard,
  unseenHigher,
};

});
load('./offline-engine',function(module,exports,require){
'use strict';
// Local Hoeist game runner. No server, network, database or timer dependencies.
const {deal, action, advance} = require('./game');
const {BOT_NAMES, BOT_STYLES, botBid, botShouldPass, pickBotCard, chooseBotTrump} = require('./bots');
const ROUNDS = Object.freeze([10,9,8,7,6,5,5,6,7,8,9,10]);
function newOfflineGame(name='Speler', difficulty='normal') {
  const roster = [
    {name: String(name).slice(0,24) || 'Speler', bot:false, connected:true, ready:true},
    ...[0,1,2].map((index)=>({name:BOT_NAMES[index],bot:true, connected:true,ready:true,
      difficulty: difficulty === 'mixed' ? ['easy','normal','hard'][index] : difficulty,
      style: BOT_STYLES[index]})),
  ];
  const room={code:'OFFLINE',gameType:'hoeist',host:0,rounds:[...ROUNDS],cardTheme:'standard',players:roster,
    game:{round:0,scores:[0,0,0,0],history:[],fireUsed:[false,false,false,false],passUsed:[false,false,false,false]}};
  deal(room);
  return room;
}
function nextBotTurn(room){
 const g=room.game;
 const seat=g.phase==='dice'||g.phase==='trump'?g.leader:
   g.phase==='bid'?(g.leader+g.bidIndex)%4:g.phase==='play'?g.current:-1;
 if(seat<0 || !room.players[seat]?.bot) return false;
 const bot=room.players[seat];const args=[g,seat,bot.difficulty,bot.style,bot.name,'hoeist'];
 if(g.phase==='dice') action(room,seat,'rollDice');
 else if(g.phase==='trump') action(room,seat,'trump',chooseBotTrump(...args));
 else if(g.phase==='bid') {
   if(botShouldPass(...args)) action(room,seat,'pass');
   else action(room,seat,'bid',botBid(...args));
 } else if(g.phase==='play') action(room,seat,'play',pickBotCard(g,seat,bot.difficulty,bot.style,bot.name));
 return true;
}
function publicOfflineState(room,seat=0){
 const g=room.game;
 return {
  code:room.code,gameType:'hoeist',seat,host:room.host,totalRounds:room.rounds.length,cardTheme:room.cardTheme,
  players:room.players.map((p,i)=>({...p,seat:i})),
  game:{round:g.round,n:g.n,phase:g.phase,leader:g.leader,trump:g.trump,diceRoll:g.diceRoll,
   bids:[...g.bids],passUsed:[...g.passUsed],won:[...g.won],scores:[...g.scores],
   hand:[...g.hands[seat]],current:g.current,bidIndex:g.bidIndex,trick:g.trick.map(x=>({...x})),
   trickCount:g.trickCount,lastWinner:g.lastWinner,lastTrick:g.lastTrick,history:g.history,
   delta:g.delta,phaseDeadline:null,totalRounds:room.rounds.length,
   insultCounts:g.insultCounts,laughCounts:g.laughCounts,fireUsed:g.fireUsed||[false,false,false,false],ready:g.ready||[]}
 };
}
module.exports={ROUNDS,newOfflineGame,nextBotTurn,publicOfflineState,action,advance};

});
global.HoeistEngine=modules['./offline-engine'];
})(window);
