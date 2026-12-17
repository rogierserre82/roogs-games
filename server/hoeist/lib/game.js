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
