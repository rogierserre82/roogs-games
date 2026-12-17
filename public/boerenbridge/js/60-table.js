function trumpInfoMarkup(trump) {
 const symbol = trump === null ? '?' : suits[trump];
 return `<span class="trump-label">Troef</span><b class="trump-symbol ${suitColor(trump)}">${symbol}</b>`;
}

function bidHand(hand) {
 return `<div class="bid-hand ${hand.length > 9 ? 'many-cards' : ''}">${hand.map(c => card(c)).join('')}</div>`;
}

function infoMarkup(g, turn, can, title, extra = '') {
 const status =
  g.phase === 'finished' ? 'Bekijk de einduitslag' :
  g.phase === 'roundEnd' ? 'Bekijk de rondescore' :
  g.phase === 'trickEnd' ? `${esc(S.players[g.lastWinner]?.name || 'Onbekend')} wint de slag · Volgende slag begint zo` :
  can ? '🔔 Jij bent aan de beurt' : `Aan de beurt: ${esc(S.players[turn]?.name || '—')}`;
 return `<b>${title}</b><div class="muted">${status} · Eerste bieder: ${esc(S.players[g.leader].name)}</div>${extra}`;
}

function emitStart(){if(!session||!S||S.seat!==S.host||$('start').disabled)return;playOpeningSound('opening.wav',.8);socket.emit('start',session)}

function act(type, data) {
 socket.emit('action', {...session, type, data});
}

function render() {
 if (!S) return;
 $('gameSelect').classList.add('hidden');
 $('home').classList.add('hidden');
 $('lobby').classList.toggle('hidden', !!S.game);
 $('game').classList.toggle('hidden', !S.game);
 document.body.classList.toggle('game-active', !!S.game);
 document.body.classList.toggle('game-fit-screen', !!S.game && ['trump', 'bid', 'play', 'trickEnd'].includes(S.game.phase));
 document.body.classList.toggle('game-results-screen', !!S.game && ['roundEnd', 'finished'].includes(S.game.phase));
 renderLobby();
 if (!S.game) return;

 const g = S.game;
 $('game').dataset.phase = g.phase;
 const me = S.seat;
 const turn = g.phase === 'bid' ? (g.leader + g.bidIndex) % 4 : g.phase === 'trump' ? g.leader : g.current;
 const can = me === turn;
 const title = g.phase === 'trump' ? 'Troef kiezen' :
  g.phase === 'bid' ? 'Bieden' :
  g.phase === 'play' ? 'Kaarten spelen' :
  g.phase === 'trickEnd' ? 'Slag afgelopen' :
  g.phase === 'roundEnd' ? 'Ronde afgelopen' : 'Partij afgelopen';

 $('roundLabel').textContent = g.phase === 'finished' ? '🏆 Einduitslag' : `Ronde ${g.round + 1}/${g.totalRounds} · ${g.n} kaarten`;
 const bidBalance = $('bidBalance');
 if (bidBalance) {
  const allBid = g.bids.every(b => b !== null);
  const diff = g.bids.reduce((a, b) => a + (Number.isInteger(b) ? b : 0), 0) - g.n;
  bidBalance.textContent = allBid ? (diff > 0 ? `${diff} overboden` : diff < 0 ? `${-diff} onderboden` : 'Precies geboden') : '';
  bidBalance.classList.toggle('hidden', !allBid || g.phase === 'finished');
 }

 showLastTrick();

 updateMarkupIfChanged($('players'), S.players.map((p, i) => {
  const relative = (i - me + 4) % 4;
  const position = ['bottom', 'left', 'top', 'right'][relative];
  const bidValue = esc(g.bids[i] ?? '–');
  const botTitle = p.bot ? 'Bot' : (p.temporaryBot ? 'Tijdelijke bot' : 'Speler');
  return `<div class="player seat-${position} ${turn === i ? 'active' : ''}" title="${botTitle}">` +
   `<div class="player-head"><span class="player-name">${esc(p.name)}${i === me ? ' (jij)' : ''}</span><span class="player-badge-dot player-dot-${i}" aria-hidden="true"></span></div>` +
   `<div class="player-statline" title="Bod ${bidValue}; slagen ${g.won[i]}"><span class="stat-chip"><span class="stat-key">B</span><strong class="stat-val">${bidValue}</strong></span><span class="stat-chip"><span class="stat-key">S</span><strong class="stat-val">${g.won[i]}</strong></span></div>` +
   `<div class="player-score"><span class="score-value">${g.scores[i]}</span><span class="score-unit">pnt</span></div>` +
  `</div>`;
 }).join(''));

 updateMarkupIfChanged($('trick'), g.trick.map(t => {
  const pos = ['bottom', 'left', 'top', 'right'][(t.p - me + 4) % 4];
  const winnerClass = g.phase === 'trickEnd' && t.p === g.lastWinner ? ' trick-winner' : '';
  return `<div class="played trick-${pos}${winnerClass}" data-player="${t.p}" data-card="${t.card.id}" title="${esc(S.players[t.p].name)}">${card(t.card, true)}</div>`;
 }).join(''));

 updateMarkupIfChanged($('trumpInfo'), trumpInfoMarkup(g.trump));

 let html = '';
 let infoExtra = '';

 if (g.phase === 'trump') {
  const buttons = `<div class="row trump-buttons" style="justify-content:center">${suits.map((s, i) => `<button class="suit ${suitColor(i)}" onclick="act('trump',${i})" aria-label="${['Klaveren', 'Ruiten', 'Harten', 'Schoppen'][i]}">${s}</button>`).join('')}</div>`;
  html = can
   ? `<h2>Kies blind de troefkleur</h2><p>Je kaarten zijn nog niet zichtbaar.</p>${buttons}`
   : '<p>Wachten tot de eerste bieder blind de troef kiest.</p>';
 }

 $('game').classList.toggle('bidding', g.phase === 'bid');

 if (g.phase === 'bid') {
  if (can) {
   const sum = g.bids.reduce((a, b) => a + (Number.isInteger(b) ? b : 0), 0);
   html = `<h2>Jouw bod · kies aantal slagen</h2><div class="bid-buttons">${Array.from({length: g.n + 1}, (_, i) => `<button ${g.bidIndex === 3 && sum + i === g.n ? 'disabled' : ''} onclick="act('bid',${i})">${i}</button>`).join('')}</div>${bidHand(g.hand)}`;
  } else {
   html = `<p>Wachten op de bieding van de volgende speler.</p>${bidHand(g.hand)}`;
  }
 }

 if (g.phase === 'play') {
  const valid = can ? g.hand.filter(c => !g.trick.length || c.s === g.trick[0].card.s || !g.hand.some(x => x.s === g.trick[0].card.s)) : [];
  if (can && valid.length === 1) selectedCard = valid[0].id;
  else if (!valid.some(c => c.id === selectedCard)) selectedCard = null;
  html = `<h2>${can ? 'Speel een kaart' : 'Jouw kaarten · wacht op je beurt'}</h2><div class="hand ${g.hand.length > 9 ? 'many-cards' : ''}">${g.hand.map(c => {
   const legal = can && (!g.trick.length || c.s === g.trick[0].card.s || !g.hand.some(x => x.s === g.trick[0].card.s));
   return `<button class="card ${suitColor(c.s)} ${selectedCard === c.id ? 'selected' : ''}" ${legal ? '' : 'disabled'} data-hand-id="${c.id}" data-rank="${ranks[c.r]}" data-suit="${suits[c.s]}" aria-label="Speel ${ranks[c.r]} ${suits[c.s]}" onclick="playCard(${c.id})"><small>${ranks[c.r]}</small><span class="card-suit">${suits[c.s]}</span></button>`;
  }).join('')}</div>`;
 }

 if (g.phase === 'trickEnd') {
  html = `<div class="hand ${g.hand.length > 9 ? 'many-cards' : ''}">${g.hand.map(c => card(c)).join('')}</div>`;
 }

 if (g.phase === 'roundEnd') {
  html = `<h2>Ronde afgerond</h2><table><tr><th>Speler</th><th>Bod</th><th>Slagen</th><th>Punten</th><th>Totaal</th></tr>${S.players.map((p, i) => `<tr><td>${esc(p.name)}</td><td>${g.bids[i]}</td><td>${g.won[i]}</td><td>${g.delta[i] > 0 ? '+' : ''}${g.delta[i]}</td><td><b>${g.scores[i]}</b></td></tr>`).join('')}</table><p>Volgende ronde automatisch over <b class="countdown">10</b> seconden.</p><button onclick="nextReady()" ${g.ready?.includes(me) ? 'disabled' : ''}>${g.ready?.includes(me) ? '✓ Jij bent klaar' : '✓ Ik ben klaar – Volgende ronde'}</button><p>${(g.ready || []).length} speler(s) klaar · bots zijn automatisch klaar</p>`;
 }

 if (g.phase === 'finished') {
  html = '<div class="final-layout"><div class="final-results"><h2>🏆 Einduitslag</h2>' +
   S.players.map((p, i) => ({name: p.name, score: g.scores[i]})).sort((a, b) => b.score - a.score).map((p, i) => `<p>${i + 1}. ${esc(p.name)}: ${p.score} punten</p>`).join('') +
   (S.seat === S.host ? '<button class="replay-button" onclick="replayGame()">🔄 Speel opnieuw met dezelfde spelers</button>' : '<p>Wachten tot de organisator een nieuwe partij start.</p>') +
   '</div></div>';
 }

 updateMarkupIfChanged($('info'), infoMarkup(g, turn, can, title, infoExtra));
 updateMarkupIfChanged($('controls'), html);
 syncGameMenu();

 const insultButton = $('insultBtn');
 if (insultButton) {
  const used = g.insultCounts?.[me] || 0;
  insultButton.textContent = `💬 Scheld (${Math.max(0, 3 - used)})`;
  insultButton.setAttribute('aria-label', `Scheld, ${Math.max(0, 3 - used)} keer over deze ronde`);
  insultButton.disabled = false;
 }

 const fb = $('fireBtn');
 if (fb) {
  const used = !!g.fireUsed?.[me];
  fb.disabled = used || g.phase === 'finished';
  fb.textContent = used ? '🔥 Gebruikt' : '🔥 FIRE!';
  fb.title = used ? 'FIRE! al gebruikt in deze partij' : 'Eén willekeurige verrassing voor iedereen, ook jou';
 }

 requestAnimationFrame(fitAllHands);}

if (session) {
 $('name').value = session.name || '';
} else if (new URLSearchParams(location.search).get('room')) {
 const params = new URLSearchParams(location.search);
 const code = params.get('room').slice(0, 6).toUpperCase();
 $('code').value = code;
 $('gameSelect').classList.add('hidden');
 $('home').classList.remove('hidden');
 $('name').focus();
}
