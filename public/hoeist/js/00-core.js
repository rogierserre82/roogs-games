/* Roog's Games 2.2 — Shared state, socket connection and game selection.
   Ordered classic scripts share the existing public handlers used by HTML. */

let activeGameType='boerenbridge';

const socket=window.HoeistOffline.create(io(window.ROOG_SERVER_URL || undefined, window.ROOG_SERVER_URL ? { transports: ['websocket'], reconnection: true } : { path: '/hoeist/socket.io' })),suits=['♣','♦','♥','♠'],ranks=['2','3','4','5','6','7','8','9','10','J','Q','K','A'];
let session=window.location.pathname.startsWith('/__dev')?null:JSON.parse(localStorage.getItem('roogs-hoeist-session')||'null');
let S=null,lastTrickOpen=false,lastTrickTimer=null,selectedCard=null,previousTrickKey='',audioCtx=null,muted=localStorage.getItem('roogs-muted')==='true';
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
const seatRecovery=window.HoeistSeatRecovery.create({
 getSession:()=>session,
 isConnected:()=>Boolean(socket.connected && !socket.offline),
 sendJoin:(payload, callback)=>socket.emit('join',payload,callback),
 onNotice:connectionNotice,
 onRecovered:(_response, hadToRetry)=>{
  if (hadConnection || hadToRetry) showRecoveredNotice('Je bent terug op je eigen stoel!');
  else clearConnectionNotice();
 },
 onInvalid:reason=>{
  connectionNotice('Je oude kamer kon niet hersteld worden: '+reason, 'error');
  session=null; S=null;
  localStorage.removeItem('roogs-hoeist-session');
  $('game').classList.add('hidden');
  $('lobby').classList.add('hidden');
  $('gameSelect').classList.add('hidden');
  $('home').classList.remove('hidden');
 }
});
socket.on('disconnect', () => {
 seatRecovery.stop();
 if (socket.offline) return;
 clearTimeout(connectionNoticeTimer);
 if (session && session.code!=='OFFLINE') connectionNotice('Verbinding verbroken. We proberen je automatisch terug op je stoel te zetten…');
});
socket.on('connect_error', () => {
 if (socket.offline) return;
 if (session && session.code!=='OFFLINE') connectionNotice('Geen verbinding met de spelserver. Je partij wordt bewaard; opnieuw verbinden wordt geprobeerd.');
});
socket.on('connect', () => {
 if (socket.offline || session?.code==='OFFLINE') return;
 if (!session) { clearConnectionNotice(); return; }
 connectionNotice('Verbinding hersteld. Je stoel en kaarten worden opgehaald…', 'recovering');
 seatRecovery.start();
 hadConnection=true;
});
socket.on('seatRecovered', () => {
 showRecoveredNotice('Je bent weer verbonden op je eigen stoel!');
});
socket.on('roomClosed', message => {
 seatRecovery.stop();
 connectionNotice(message || 'Deze kamer is gesloten.', 'error');
 session = null; S = null;
 localStorage.removeItem('roogs-hoeist-session');
 $('game').classList.add('hidden');
 $('lobby').classList.add('hidden');
 $('gameSelect').classList.remove('hidden');
});


// v0.8: show local save feedback in the action menu without taking space from cards.
socket.on('offlineSaveStatus',function(status){
 const indicator=document.getElementById('offlineSaveIndicator');
 if(!indicator)return;
 indicator.classList.remove('hidden');
 indicator.textContent=status.ok?'✓ Offline opgeslagen':'⚠ Opslaan mislukt';
 indicator.dataset.ok=String(!!status.ok);
});

socket.on('state',s=>{const old=S?.game;
// Both offline and online game-state streams use this same event; never replay on reconnect.
if(old&&s.game&&s.gameType==='hoeist'&&window.HoeistAceTrump?.(old,s.game)){
 playOpeningSound('Hoeist.m4a',0.9);
}
if (old && s.game && s.game.phase === 'trickEnd' &&
    old.phase !== 'trickEnd' && s.game.lastWinner === s.seat) {
  const me = s.seat;
  const bid = s.game.bids[me];
  const justWentOver = Number.isInteger(bid) && s.game.won[me] > bid &&
    old.won[me] <= bid;
  // The player's own won trick gets the supplied short fanfare exactly once.
  // Keep the overbid warning, but let the winslag clip finish first.
  playOpeningSound('winslag.mp3', 0.78);
  if (justWentOver) setTimeout(() => playOpeningSound('youlose.wav', 0.72), 2350);
}if(s.game?.phase==='finished'&&old?.phase!=='finished'){const best=Math.max(...s.game.scores);if(s.game.scores[s.seat]===best)celebrate()}if(old&&s.game&&old.round!==s.game.round)selectedCard=null;if(s.game?.phase!=='finished')stopCelebration();
// Prevent a lingering highlighted selection from the previous trick or round.
if(s.game?.phase==='roundEnd' && old?.phase!=='roundEnd')window.getSelection()?.removeAllRanges();
const handRects=captureHandRects(old,s.game,s.seat);S=s;setActiveGame(s.gameType || 'boerenbridge');render();holdFlyingTargets();animateNewPlayedCards(old,s.game,s.players,s.seat,handRects)});
function setActiveGame(type){
 activeGameType=type==='hoeist'?'hoeist':'boerenbridge';
 const hoeist=activeGameType==='hoeist';
 $('selectedGameTitle').textContent=hoeist?'Hoeist?':'Boerenbridge';
 $('boerenbridgeRoundsLabel').classList.toggle('hidden',hoeist);
 $('hoeistRoundsInfo').classList.toggle('hidden',!hoeist);
 $('lobbyGameName').textContent=hoeist?'Hoeist?':'Boerenbridge';
 $('home').setAttribute('aria-label',(hoeist?'Hoeist?':'Boerenbridge')+' starten');
 $('lobby').setAttribute('aria-label',(hoeist?'Hoeist?':'Boerenbridge')+' spelkamer');
}

function save(r){
 setActiveGame(r.gameType||activeGameType);
 session={...r,name:$('name').value.trim(),gameType:activeGameType};
 localStorage.setItem('roogs-hoeist-session',JSON.stringify(session));
}

function enterGame(type,openingSound){
 setActiveGame(type);
 playerNameConfirmed=false;
 $('playerNameStep').classList.remove('hidden');
 $('playerChoiceStep').classList.add('hidden');
 hideChoices();
 if(openingSound)playOpeningSound(openingSound,.85);
 $('gameSelect').classList.add('hidden');
 $('home').classList.remove('hidden');
 $('name').focus();
}

function selectGame(){enterGame('hoeist','scifi.wav')}

function selectHoeist(){enterGame('hoeist','scifi.wav')}

// Standalone Hoeist app entrypoint; existing UI nodes remain for compatibility.
document.addEventListener("DOMContentLoaded", () => {
  if (session?.code==='OFFLINE' || (!session && window.HoeistOffline.hasSaved())) {
    const restored=window.HoeistOffline.resume();
    if(restored){session=restored;localStorage.setItem('roogs-hoeist-session',JSON.stringify(session));}
    else if(session?.code==='OFFLINE'){session=null;localStorage.removeItem('roogs-hoeist-session');}
  }
  if (!S?.game && !session) { setActiveGame("hoeist"); document.getElementById("gameSelect").classList.add("hidden"); document.getElementById("home").classList.remove("hidden"); }
});
