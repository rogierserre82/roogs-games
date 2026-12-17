/* Roog's Games 2.2 — In-game menu, player actions, messages and timers.
   Ordered classic scripts share the existing public handlers used by HTML. */

function showLastTrick(){
 const el=$('lastTrickPanel'),btn=$('lastTrickBtn'),t=S?.game?.lastTrick;
 btn.disabled=!t;btn.textContent=lastTrickOpen?'↩ Verberg slag':'↩ Vorige slag';btn.setAttribute('aria-label',lastTrickOpen?'Verberg vorige slag':'Bekijk vorige slag');
 el.classList.toggle('hidden',!lastTrickOpen||!t);
 if(t&&lastTrickOpen)el.innerHTML='<b>Vorige slag · winnaar: '+esc(S.players[t.winner]?.name||'')+'</b><div class="trick">'+t.cards.map(x=>'<div class="played">'+esc(S.players[x.p]?.name||'')+'<div>'+card(x.card, true)+'</div></div>').join('')+'</div>';
}

// Version 1.8.2: one compact menu replaces the permanent row of action buttons.
function closeGameMenu(restoreFocus=false) {
 const menu=$('gameActionMenu'),trigger=$('gameMenuButton');
 if(!menu)return;
 menu.classList.add('hidden');$('gameMenuBackdrop').classList.add('hidden');
 trigger.setAttribute('aria-expanded','false');
 if(restoreFocus && document.activeElement && menu.contains(document.activeElement))trigger.focus();
}

function toggleGameMenu() {
 const menu=$('gameActionMenu');
 if(!menu.classList.contains('hidden')){closeGameMenu(true);return;}
 if(!S?.game)return;
 syncGameMenu();
 menu.classList.remove('hidden');$('gameMenuBackdrop').classList.remove('hidden');
 const trigger=$('gameMenuButton'),r=trigger.getBoundingClientRect();
 const room=Math.max(0,window.innerHeight-menu.getBoundingClientRect().height-7);
 menu.style.top=Math.round(Math.max(5,Math.min(r.bottom+5,room)))+'px';
 menu.style.right=Math.round(Math.max(5,window.innerWidth-r.right))+'px';
 trigger.setAttribute('aria-expanded','true');
 menu.querySelector('button:not(:disabled)')?.focus();
}

function runGameMenuAction(actionName) {
 closeGameMenu(true);
 const handlers={insult:showInsult,fire:launchFire,laugh:launchLaugh,score:openScoreHistory,rules:openHoeistRules,lastTrick:toggleLastTrick,mute:toggleMute,largeText:toggleLargeText,leave:leaveRoom};
 handlers[actionName]?.();
}

// True senior mode: the 2.7.1 magnified text size is now the normal default.
// This extra size is local to the device and shared by both card games.
function applyLargeText() {
 document.body.classList.toggle('large-game-text',largeTextEnabled);
 const button=$('largeTextTopBtn');
 if(button){
  button.setAttribute('aria-pressed',String(largeTextEnabled));
  button.setAttribute('aria-label',largeTextEnabled?'Seniorenstand uitschakelen':'Seniorenstand inschakelen');
  button.title=largeTextEnabled?'Terug naar standaardtekst':'Extra grote teksten (seniorenstand)';
  button.classList.toggle('is-active',largeTextEnabled);
 }
}

function toggleLargeText(){
 largeTextEnabled=!largeTextEnabled;
 localStorage.setItem('roogs-senior-text',String(largeTextEnabled));
 applyLargeText();
 requestAnimationFrame(fitAllHands);
}

// Defer scripts load after the markup; restore the user's choice immediately.
applyLargeText();

function syncGameMenu(){
 const g=S?.game;if(!g)return;
 const used=g.laughCounts?.[S.seat]||0;
 const laugh=$('laughBtn');laugh.disabled=used>=3||g.phase==='finished';
 laugh.textContent=`😂 Lach (${Math.max(0,3-used)})`;laugh.setAttribute('aria-label',`Lach, ${Math.max(0,3-used)} keer over deze ronde`);
 const insult=$('insultBtn');insult.disabled=(g.insultCounts?.[S.seat]||0)>=3||g.phase==='finished';insult.setAttribute('aria-label',`Scheld, ${Math.max(0,3-(g.insultCounts?.[S.seat]||0))} keer over deze ronde`);
 const fire=$('fireBtn');fire.disabled=!!g.fireUsed?.[S.seat]||g.phase==='finished';
 const last=$('lastTrickBtn');last.disabled=!g.lastTrick;
 updateMuteButton();
 applyLargeText();
}

document.addEventListener('keydown',event=>{
 if(event.key==='Escape' && !$('gameActionMenu').classList.contains('hidden')){
  event.preventDefault();closeGameMenu(true);
 }
});

function launchLaugh(){
 if(!session || !S?.game || (S.game.laughCounts?.[S.seat]||0)>=3)return;
 // No text toast or visual effect: the laughter sound is the entire action.
 socket.emit('laugh',session);
}

socket.on('laughEffect',data=>{
 if(!data || ![1,2,3].includes(data.clip))return;
 playOpeningSound(`laughing${data.clip}.wav`,.75);
});

let insultTimer=null;

function showInsult(){if(session&&S?.game)socket.emit('insult',session)}

function displayInsult(text){const el=$('insultOverlay');el.textContent=text;el.classList.remove('hidden');clearTimeout(insultTimer);insultTimer=setTimeout(()=>el.classList.add('hidden'),1800)}

socket.on('insultShown',data=>displayInsult(data.text));

socket.on('insultLimit',()=>displayInsult('je scheld te veel!'));


setInterval(()=>{if(!S?.game?.phaseDeadline)return;const remaining=Math.max(0,Math.ceil((S.game.phaseDeadline-Date.now())/1000));document.querySelectorAll('.countdown').forEach(el=>el.textContent=remaining)},250);

/* Restart with the same players */


function replayGame(){if(session)socket.emit('replay',session)}
