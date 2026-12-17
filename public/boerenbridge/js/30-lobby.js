/* Roog's Games 2.2 — Lobby, chat, player name, rooms and invitations.
   Ordered classic scripts share the existing public handlers used by HTML. */

function toggleReady(){if(session&&S)socket.emit('ready',{...session,ready:!S.players[S.seat]?.ready})}
function moveSeat(i){socket.emit('seatMove',{...session,to:i})}
function removeBot(i){socket.emit('removeBot',{...session,seat:i})}
function sendChat(){const el=$('chatInput');if(!el.value.trim())return;socket.emit('chat',{...session,text:el.value});el.value=''}
socket.on('chatMessage',m=>{const el=$('chatMessages');const div=document.createElement('div');div.textContent=m.name+': '+m.text;el.appendChild(div);el.scrollTop=el.scrollHeight});

function playCard(id){
 if(selectedCard===id){
  selectedCard=null;
  act('play',id);
  sound('card');
  return;
 }
 selectedCard=id;
 // Selecting a card only changes its highlight: leave the entire table intact.
 document.querySelectorAll('#controls .hand [data-hand-id]').forEach(button=>{
  button.classList.toggle('selected', Number(button.dataset.handId)===id);
 });
}
function nextReady(){socket.emit('nextReady',session)}

let playerNameConfirmed=false;

function confirmPlayerName(){
 const name=$('name').value.trim();
 if(!name){$('name').focus();error('Vul eerst je naam in.');return;}
 $('name').value=name;
 $('confirmedName').textContent=name;
 $('playerNameStep').classList.add('hidden');
 $('playerChoiceStep').classList.remove('hidden');
 playerNameConfirmed=true;
 // Invite links are filled in ahead of time, but cannot skip the name step.
 if($('code').value.trim())showJoin();
}

function editPlayerName(){
 playerNameConfirmed=false;
 hideChoices();
 $('playerChoiceStep').classList.add('hidden');
 $('playerNameStep').classList.remove('hidden');
 $('name').focus();
}

function goToGames(){hideChoices();$('home').classList.add('hidden');$('gameSelect').classList.remove('hidden')}

function hideChoices(){$('joinFields').classList.add('hidden');$('createFields').classList.add('hidden')}

function showJoin(){if(!playerNameConfirmed)return;hideChoices();$('joinFields').classList.remove('hidden');$('code').focus()}

function showCreate(){if(!playerNameConfirmed)return;hideChoices();$('createFields').classList.remove('hidden')}

// One-touch solo mode. Uses the same server-side atomic skipPlayers
// action as the lobby; no separate bot or game logic is introduced.
let quickSoloPending = false;
function newGuestName() {
 const bytes = new Uint16Array(1);
 if (window.crypto?.getRandomValues) window.crypto.getRandomValues(bytes);
 else bytes[0] = Math.floor(Math.random() * 65536);
 return `Gast-${String(100 + bytes[0] % 900)}`;
}
function quickSoloStart() {
 if (quickSoloPending || session || S?.game) return;
 if (!socket.connected) { error('Geen verbinding. Controleer je internet en probeer opnieuw.'); return; }
 quickSoloPending = true;
 const button = $('quickSoloBtn');
 if (button) { button.disabled = true; button.textContent = 'Partij starten…'; }
 const name = newGuestName();
 $('name').value = name;
 // Quick mode uses 12 rounds; friends can still select another
 // duration and deck in the normal lobby.
 socket.emit('create', { name, roundCount: 12, cardTheme: 'standard' }, response => {
  if (response?.error || !response?.token) {
   quickSoloPending = false;
   if (button) { button.disabled = false; button.textContent = '⚡ Direct spelen tegen 3 bots'; }
   error(response?.error || 'Kamer maken is niet gelukt. Probeer opnieuw.');
   return;
  }
  save(response);
  // The created room already belongs to this socket: no race on S/state.
  socket.emit('skipPlayers', { code: response.code, token: response.token }, result => {
   quickSoloPending = false;
   if (button) { button.disabled = false; button.textContent = '⚡ Direct spelen tegen 3 bots'; }
   if (result?.error) error('De kamer is gemaakt, maar direct starten mislukte: ' + result.error);
  });
 });
}

function create(){let name=$('name').value.trim();if(!name)return error('Vul je naam in');socket.emit('create',{name,roundCount:Number($('roundCount').value),cardTheme:document.querySelector('input[name="cardTheme"]:checked')?.value||'standard'},r=>{if(r?.error)return error(r.error);save(r)})}
function join(){let name=$('name').value.trim(),code=$('code').value.trim().toUpperCase();if(!name||!code)return error('Vul je naam en kamercode in');socket.emit('join',{name,code},r=>{if(!r.error)save(r)})}
function addBot(){socket.emit('addBot',{...session,difficulty:$('botDifficulty').value})}

// Start solo immediately with three bots, but never displace human players.
let skipPlayersPending = false;
function skipPlayers() {
 if (!session || !S || S.game || S.seat !== S.host || skipPlayersPending) return;
 if (S.players.filter(player => player && !player.bot).length !== 1) return;
 skipPlayersPending = true;
 const button = $('skipPlayersBtn');
 if (button) button.disabled = true;
 // Audio is started within the click gesture, which supports mobile browsers.
 playOpeningSound('opening.wav', .8);
 socket.emit('skipPlayers', session, response => {
  skipPlayersPending = false;
  if (response?.error) error(response.error);
  if (button && !S?.game) renderLobby();
 });
}


function leaveRoom(){
 if(!session)return;
 openDialog('Spel verlaten?','Wil je het spel verlaten en teruggaan naar het scherm om een spel te starten of deel te nemen?',[{label:'Annuleren',className:'alt',onClick:closeDialog},{label:'Ja, verlaat spel',className:'danger',onClick:()=>{
  closeDialog();socket.emit('leave',session,r=>{if(r?.error){error(r.error);return}session=null;S=null;localStorage.removeItem('roogs-session');lastTrickOpen=false;stopCelebration();hideFireEffect();closeGameMenu();document.body.classList.remove('game-active','game-fit-screen','game-results-screen');
  $('home').classList.remove('hidden');$('gameSelect').classList.add('hidden');hideChoices();$('lobby').classList.add('hidden');$('game').classList.add('hidden');$('code').value='';});
 }}]);
}

function toggleLastTrick(){
 if(!S?.game?.lastTrick)return;
 lastTrickOpen=!lastTrickOpen;
 clearTimeout(lastTrickTimer);
 showLastTrick();
 if(lastTrickOpen)lastTrickTimer=setTimeout(()=>{lastTrickOpen=false;showLastTrick()},5000);
}

/* Lobby presentation and options */
/* Roog's Games 2.2 — Lobby/table rendering and first-screen initialization.
   Ordered classic scripts share the existing public handlers used by HTML. */

function toggleLobbyOptions(){
 const section=$('lobbyOptions');
 const shouldOpen=section.classList.contains('hidden');
 section.classList.toggle('hidden',!shouldOpen);
 $('lobbyBotsToggle').setAttribute('aria-expanded',String(shouldOpen));
}


function renderLobby(){
 const themeName={standard:'Standaard',vintage:'Ouderwets',modern:'Modern',hip:'Hip'}[S.cardTheme]||'Standaard';
 $('roomCode').textContent=S.code;
 $('roomRounds').textContent=`${S.totalRounds} rondes`;
 $('roomCardTheme').textContent=themeName;
 const count=S.players.filter(player=>player?.bot).length;
 $('lobbyBotCount').textContent=`${count} ${count===1?'bot':'bots'}`;
 document.body.dataset.cardTheme=S.cardTheme||'standard';
 $('game').dataset.cardTheme=S.cardTheme||'standard';
 const skipButton = $('skipPlayersBtn');
 if (skipButton) {
  const isHost = S.seat === S.host;
  const onlyOneHuman = S.players.filter(player => player && !player.bot).length === 1;
  skipButton.classList.toggle('hidden', !isHost || Boolean(S.game));
  skipButton.disabled = !isHost || !onlyOneHuman || Boolean(S.game) || skipPlayersPending;
  skipButton.title = onlyOneHuman
   ? 'Vul de lege stoelen met bots en start het spel direct'
   : 'Skip spelers kan alleen als je de enige menselijke speler bent';
 }
 $('lobbyBotsToggle').classList.toggle('hidden',S.seat!==S.host);
 if(S.seat!==S.host){
  $('lobbyOptions').classList.add('hidden');
  $('lobbyBotsToggle').setAttribute('aria-expanded','false');
 }
 const suit=['♠','♥','♦','♣'];
 const tone=['spade','heart','diamond','club'];
 updateMarkupIfChanged($('lobbyPlayers'), S.players.map((player,i)=>{
  const mine=S.seat===i;
  const isHost=S.host===i;
  const badge=mine?'<span class="lobby-you-badge">Jij</span>':'';
  const crown=isHost?'<span class="lobby-host-icon" title="Organisator" aria-label="Organisator">♛</span>':'';
  if(!player){return `<div class="lobby-seat-card empty ${tone[i]}"><div class="lobby-seat-symbol" aria-hidden="true">${suit[i]}</div><div class="lobby-seat-info"><b>Stoel ${i+1}</b><span class="lobby-status">Vrij</span></div><button type="button" class="lobby-seat-claim" onclick="moveSeat(${i})">Neem plaats</button></div>`;}
  const state=player.bot?'🤖 Bot':!player.connected?'Verbinding weg':player.ready?'✓ Klaar':'○ Nog niet klaar';
  const difficulty=player.bot?' · '+({easy:'Makkelijk',normal:'Normaal',hard:'Moeilijk'}[player.difficulty]||'Normaal'):'';
  const remove=player.bot&&S.seat===S.host?`<button type="button" class="lobby-remove-bot" onclick="removeBot(${i})" aria-label="Verwijder bot ${esc(player.name)}">×</button>`:'';
  return `<div class="lobby-seat-card ${mine?'is-me':''} ${player.ready||player.bot?'is-ready':''} ${tone[i]}"><div class="lobby-seat-symbol" aria-hidden="true">${suit[i]}</div><div class="lobby-seat-info"><div class="lobby-player-name">${crown}<b>${esc(player.name)}</b>${badge}</div><span class="lobby-status ${player.ready||player.bot?'ready':''}">${state}${difficulty}</span></div>${remove}</div>`;
 }).join(''));
 const ready=Boolean(S.players[S.seat]?.ready);
 $('readyButton').textContent=ready?'✓ Je bent klaar':'✓ Ik ben klaar';
 $('readyButton').classList.toggle('is-ready',ready);
 $('readyButton').setAttribute('aria-pressed',String(ready));
 $('start').disabled=S.seat!==S.host||S.players.some(p=>!p)||S.players.some(p=>p&&!p.bot&&!p.ready);
}
