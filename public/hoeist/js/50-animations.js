/* Roog's Games 2.2 — Celebration, card movement and replay.
   Ordered classic scripts share the existing public handlers used by HTML. */

let celebrationTimer=null,celebrationAudio=null;
let nextBotCardRevealAt=0;

function stopCelebration(){clearTimeout(celebrationTimer);const el=$('celebration');if(el){el.classList.add('hidden');el.replaceChildren()}document.querySelector('.hoeist-win-banner')?.remove();if(celebrationAudio){try{celebrationAudio.stop()}catch(e){}celebrationAudio=null}}

function celebrate(){stopCelebration();const el=$('celebration');el.classList.remove('hidden');const banner=document.createElement('div');banner.className='hoeist-win-banner';banner.textContent='🎉 Gefeliciteerd, gewonnen! 🎉';requestAnimationFrame(()=>{const results=document.querySelector('#controls .final-results');if(results)results.insertBefore(banner,results.firstChild);});const colors=['#ffe04d','#0ac3bb','#ff6480','#ffffff','#ff9b35'];for(let i=0;i<95;i++){const c=document.createElement('i');c.className='confetti';c.style.left=(Math.random()*100)+'%';c.style.background=colors[i%colors.length];c.style.animationDuration=(3+Math.random()*5)+'s';c.style.animationDelay=(Math.random()*2)+'s';el.appendChild(c)}playVictoryMusic();celebrationTimer=setTimeout(stopCelebration,10000)}

function playVictoryMusic() {
  if (muted) return;
  try {
    const audio = new Audio('winner.mp3');
    audio.volume = 0.85;
    const clearAudio = () => {
      if (celebrationAudio?.audio === audio) celebrationAudio = null;
    };
    audio.addEventListener('ended', clearAudio, { once: true });
    audio.addEventListener('error', clearAudio, { once: true });
    celebrationAudio = {
      audio,
      stop: () => { audio.pause(); audio.currentTime = 0; },
    };
    audio.play().catch(clearAudio);
  } catch (error) {
    console.warn('Winnaarsgeluid niet beschikbaar', error);
  }
}


// Animate cards played by bots and people; each card starts from its owner or the local hand.
const cardFlights=new Map();

function captureHandRects(old,next,seat){
 const rects=new Map();if(!old||!next||old.round!==next.round)return rects;
 for(const t of next.trick||[]){if(t.p!==seat||old.trick?.some(x=>x.card.id===t.card.id))continue;
 const el=document.querySelector('#controls .hand [data-hand-id="'+t.card.id+'"]');if(el)rects.set(t.card.id,el.getBoundingClientRect());}
 return rects;
}

function holdFlyingTargets(){for(const id of cardFlights.keys()){const target=document.querySelector('#trick [data-card="'+id+'"] .card');if(target)target.style.visibility='hidden'}}

function animateNewPlayedCards(old,g,players,seat,handRects){
 if(!g||!old||!['play','trickEnd'].includes(g.phase)||!g.trick?.length)return;
 const previous=new Set(old.round===g.round&&old.trickCount===g.trickCount?(old.trick||[]).map(t=>t.card.id):[]);
 const additions=g.trick.filter(t=>!previous.has(t.card.id));
 if(!additions.length||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 requestAnimationFrame(()=>additions.forEach(t=>{
  if(cardFlights.has(t.card.id))return;
  const startFlight=()=>{
   const dest=document.querySelector('#trick [data-card="'+t.card.id+'"] .card');
   const origin=document.querySelector('#players .seat-'+(['bottom','left','top','right'][(t.p-seat+4)%4]));
   if(!dest||!origin)return;
   const to=dest.getBoundingClientRect();
   const from=handRects.get(t.card.id)||origin.getBoundingClientRect();
   const x=from.left+from.width/2-to.width/2,y=from.top+from.height/2-to.height/2;
   const ghost=dest.cloneNode(true);ghost.classList.add('bot-flying-card','table-card');
   // The ghost moves below <body>, outside #game. Copy the table's exact font
   // sizes too, so its rank and suit cannot change during the card flight.
   const rank=dest.querySelector('small'),suit=dest.querySelector('.card-suit');
   if(rank)ghost.style.setProperty('--trick-card-rank',getComputedStyle(rank).fontSize);
   if(suit)ghost.style.setProperty('--trick-card-suit',getComputedStyle(suit).fontSize);
   Object.assign(ghost.style,{position:'fixed',left:x+'px',top:y+'px',width:to.width+'px',height:to.height+'px',margin:0,zIndex:3000,pointerEvents:'none'});
   document.body.appendChild(ghost);dest.style.visibility='hidden';cardFlights.set(t.card.id,ghost);
   const dx=to.left-x,dy=to.top-y;
   const flight=ghost.animate([{transform:'translate(0,0) scale(.9) rotate(-5deg)',opacity:.8},{transform:`translate(${dx}px,${dy}px) scale(1) rotate(0deg)`,opacity:1}],{duration:340,easing:'cubic-bezier(.2,.75,.25,1)',fill:'forwards'});
   const finish=()=>{ghost.remove();cardFlights.delete(t.card.id);const latest=document.querySelector('#trick [data-card="'+t.card.id+'"] .card');if(latest)latest.style.visibility=''};
   flight.onfinish=finish;flight.oncancel=finish;
  };

  const player=players?.[t.p];
  const isBot=!!(player?.bot||player?.temporaryBot);
  if(!isBot){startFlight();return;}

  const now=Date.now();
  const startAt=Math.max(now,nextBotCardRevealAt);
  nextBotCardRevealAt=startAt+500;
  setTimeout(startFlight, Math.max(0,startAt-now));
 }));
}
