/* Roog's Games 2.2 — Shared state, socket connection and Boerenbridge start.
   Ordered classic scripts share the existing public handlers used by HTML. */

const socket=io(),suits=['♣','♦','♥','♠'],ranks=['2','3','4','5','6','7','8','9','10','J','Q','K','A'];
let session=window.location.pathname.startsWith('/__dev')?null:JSON.parse(localStorage.getItem('roogs-session')||'null'),S=null,lastTrickOpen=false,lastTrickTimer=null,selectedCard=null,previousTrickKey='',audioCtx=null,muted=localStorage.getItem('roogs-muted')==='true';
// 2.7.2: the former magnified style is now the default. A new key avoids
// automatically moving existing users into the stronger senior mode.
let largeTextEnabled=localStorage.getItem('roogs-senior-text')==='true';
const playingSounds=new Set();
const $=x=>document.getElementById(x);
// Avoid rebuilding a DOM subtree unless its server-derived markup changed.
// Preserves card animations and focus on unrelated updates; WeakMap has no persistent retention.
const renderedMarkup = new WeakMap();
function updateMarkupIfChanged(element, html) {
 if (renderedMarkup.get(element) === html) return false;
 element.innerHTML = html;
 renderedMarkup.set(element, html);
 return true;
}

const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const suitColor=s=>s===1||s===2?'red':'';
// Physical card faces are always derived from the real card value/suit.
// Hip's face is pure CSS in the hand; the table and card flight stay standard.
const card=(c, onTable=false)=>`<span class="card ${onTable ? 'table-card ' : ''}${suitColor(c.s)}" data-rank="${ranks[c.r]}" data-suit="${suits[c.s]}"><small>${ranks[c.r]}</small><span class="card-suit">${suits[c.s]}</span></span>`;
function error(e){$('error').textContent=e;setTimeout(()=>$('error').textContent='',6000)}
socket.on('errorMessage',error);
function connectionNotice(message, kind = 'warning') {
 const banner = $('connectionNotice');
 if (!banner) return;
 banner.textContent = message;
 banner.dataset.kind = kind;
 banner.classList.remove('hidden');
}
function clearConnectionNotice() {
 $('connectionNotice')?.classList.add('hidden');
}
let hadConnection = false;
let connectionNoticeTimer = null;
function showRecoveredNotice(message) {
 clearTimeout(connectionNoticeTimer);
 connectionNotice(message, 'success');
 connectionNoticeTimer = setTimeout(() => {
  if (socket.connected) clearConnectionNotice();
 }, 3500);
}
socket.on('disconnect', () => {
 clearTimeout(connectionNoticeTimer);
 if (session) connectionNotice('Verbinding verbroken. We proberen je automatisch terug op je stoel te zetten…');
});
socket.on('connect_error', () => {
 if (session) connectionNotice('Geen verbinding met de spelserver. Je partij wordt bewaard; opnieuw verbinden wordt geprobeerd.');
});
socket.on('connect', () => {
 const wasDisconnected = hadConnection;
 hadConnection = true;
 if (!session) { clearConnectionNotice(); return; }
 connectionNotice('Verbinding hersteld. Je stoel en kaarten worden opgehaald…', 'recovering');
 socket.emit('join', { ...session, name: session.name }, response => {
  if (response?.error) {
   connectionNotice('Je oude kamer kon niet hersteld worden: ' + response.error, 'error');
   // Invalid session must not accidentally become a new game via the old token.
   session = null;
   S = null;
   localStorage.removeItem('roogs-session');
   $('game').classList.add('hidden');
   $('lobby').classList.add('hidden');
   $('gameSelect').classList.remove('hidden');
   return;
  }
  if (response && wasDisconnected) showRecoveredNotice('Je bent terug op je eigen stoel!');
  else clearConnectionNotice();
 });
});
socket.on('seatRecovered', () => {
 showRecoveredNotice('Je bent weer verbonden op je eigen stoel!');
});
socket.on('roomClosed', message => {
 connectionNotice(message || 'Deze kamer is gesloten.', 'error');
 session = null; S = null;
 localStorage.removeItem('roogs-session');
 $('game').classList.add('hidden');
 $('lobby').classList.add('hidden');
 $('gameSelect').classList.remove('hidden');
});

socket.on('state',s=>{const old=S?.game;if (old && s.game && s.game.phase === 'trickEnd' &&
    old.phase !== 'trickEnd' && s.game.lastWinner === s.seat) {
  const me = s.seat;
  const bid = s.game.bids[me];
  const justWentOver = Number.isInteger(bid) && s.game.won[me] > bid &&
    old.won[me] <= bid;
  if (justWentOver) playOpeningSound('youlose.wav', 0.85);
  else sound('win');
}if(s.game?.phase==='finished'&&old?.phase!=='finished'){const best=Math.max(...s.game.scores);if(s.game.scores[s.seat]===best)celebrate()}if(old&&s.game&&old.round!==s.game.round)selectedCard=null;if(s.game?.phase!=='finished')stopCelebration();
// Prevent a lingering highlighted selection from the previous trick or round.
if(s.game?.phase==='roundEnd' && old?.phase!=='roundEnd')window.getSelection()?.removeAllRanges();
const handRects=captureHandRects(old,s.game,s.seat);S=s;render();holdFlyingTargets();animateNewPlayedCards(old,s.game,s.players,s.seat,handRects)});
function save(r){
 session={...r,name:$('name').value.trim()};
 localStorage.setItem('roogs-session',JSON.stringify(session));
}

function enterGame(openingSound){
 playerNameConfirmed=false;
 $('playerNameStep').classList.remove('hidden');
 $('playerChoiceStep').classList.add('hidden');
 hideChoices();
 if(openingSound)playOpeningSound(openingSound,.85);
 $('gameSelect').classList.add('hidden');
 $('home').classList.remove('hidden');
 $('name').focus();
}

function selectGame(){enterGame('opening_boerenbridge.mp3')}
