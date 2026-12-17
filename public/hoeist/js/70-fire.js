/* Roog's Games 2.2 — FIRE! effects and sound.
   Ordered classic scripts share the existing public handlers used by HTML. */


// 1.8: the server chooses one surprise. Effects are purely visual on the
// everyone in the room, including the sender; they never modify game state.
let fireEffectTimer = null;

function launchFire(){
 if(!session || !S?.game || S.game.fireUsed?.[S.seat]) return;
 socket.emit('fire',session,reply=>{
  if(reply?.error) error(reply.error);
  else if(reply?.ok){
   const b=$('fireBtn');if(b){b.disabled=true;b.textContent='🔥 Gebruikt';}
   // No on-screen text is shown when FIRE! is used.
  }
 });
}

function hideFireEffect(){
 clearTimeout(fireEffectTimer);
 const overlay=$('fireOverlay');overlay.className='fire-overlay hidden';overlay.replaceChildren();
 document.body.classList.remove('fire-glitch-body', 'fire-blast-active');
}

function fireSound(effect){
 if(muted)return;
 if(effect==='bullets'){playOpeningSound('gun.wav',.85);return;}
 try{
  audioCtx=audioCtx||new (window.AudioContext||window.webkitAudioContext)();
  if(audioCtx.state==='suspended')audioCtx.resume().catch(()=>{});
  const now=audioCtx.currentTime;
  const oscillator=audioCtx.createOscillator(), gain=audioCtx.createGain();
  oscillator.type=effect==='blast'?'sawtooth':effect==='glitch'?'square':'triangle';
  oscillator.frequency.setValueAtTime(effect==='blast'?150:effect==='glitch'?420:520,now);
  oscillator.frequency.exponentialRampToValueAtTime(effect==='blast'?48:effect==='glitch'?165:330,now+.38);
  gain.gain.setValueAtTime(.0001,now);
  gain.gain.exponentialRampToValueAtTime(.045,now+.035);
  gain.gain.exponentialRampToValueAtTime(.0001,now+.46);
  oscillator.connect(gain);gain.connect(audioCtx.destination);
  oscillator.start(now);oscillator.stop(now+.47);
 }catch(e){}
}

socket.on('fireEffect',data=>{
 if(!data||!['blast','glitch','bullets','chaos'].includes(data.effect))return;
 hideFireEffect();
 const effect=data.effect, overlay=$('fireOverlay');
 overlay.className='fire-overlay fire-'+effect;
 if(effect==='blast'){
  // Cinematic edge fire: a short impact flash, layered flames and sparks.
  // No emoji, text, or extra images; the center of the table stays visible.
  document.body.classList.add('fire-blast-active');
  const flash=document.createElement('div');
  flash.className='fire-impact-flash';
  overlay.appendChild(flash);

  const edges=[
   {side:'bottom',count:17},
   {side:'left',count:8},
   {side:'right',count:8},
  ];
  edges.forEach(({side,count})=>{
   const edge=document.createElement('div');
   edge.className=`fire-edge fire-edge-${side}`;
   for(let i=0;i<count;i++){
    const flame=document.createElement('span');
    flame.className='fire-flame';
    const stagger=(i*47+side.length*13)%91;
    flame.style.setProperty('--position',`${(i+.5)*100/count}%`);
    flame.style.setProperty('--flame-height',`${64+(stagger%45)}%`);
    flame.style.setProperty('--flame-width',`${68+(stagger%45)}%`);
    flame.style.setProperty('--flame-delay',`${-((i*17)%47)/100}s`);
    flame.style.setProperty('--flame-tilt',`${((i*11)%23)-11}deg`);
    edge.appendChild(flame);
   }
   overlay.appendChild(edge);
  });

  for(let i=0;i<18;i++){
   const spark=document.createElement('span');
   spark.className='fire-ember';
   const fromLeft=i%3===0;
   const fromRight=i%3===1;
   spark.style.setProperty('--spark-x',`${fromLeft?2:fromRight?98:9+((i*31)%82)}%`);
   spark.style.setProperty('--spark-y',`${fromLeft||fromRight?18+((i*19)%68):93}%`);
   spark.style.setProperty('--spark-dx',`${fromLeft?24+((i*7)%28):fromRight?-24-((i*7)%28):((i*13)%31)-15}vw`);
   spark.style.setProperty('--spark-dy',`${-18-((i*17)%43)}vh`);
   spark.style.setProperty('--spark-delay',`${(i%6)*.10}s`);
   overlay.appendChild(spark);
  }
 }else if(effect==='glitch'){
  document.body.classList.add('fire-glitch-body');
  const fault=document.createElement('div');fault.className='fire-glitch-lines';overlay.appendChild(fault);
 }else if(effect==='bullets'){
  // The impacts are purely cosmetic, do not intercept touches, and have no text.
  const positions=[[19,20],[56,17],[82,35],[36,48],[68,63],[13,73],[88,83]];
  positions.forEach(([x,y],index)=>{
   const hole=document.createElement('span');
   hole.className='fire-bullet-hole';
   hole.style.left=x+'%';hole.style.top=y+'%';
   hole.style.setProperty('--angle',((index*59)%360)+'deg');
   hole.style.animationDelay=(index*90)+'ms';
   overlay.appendChild(hole);
  });
 }else if(effect==='chaos'){
  const suits=['♥','♠','♦','♣'];
  for(let i=0;i<16;i++){
   const fake=document.createElement('span');fake.className='fire-loose-card';
   fake.textContent=['A','K','Q','J','10','7'][i%6]+' '+suits[i%4];
   fake.style.setProperty('--dx',(((i*37)%180)-90)+'vw');
   fake.style.setProperty('--dy',(((i*43)%150)-75)+'vh');
   fake.style.setProperty('--rot',((i*53)%230-115)+'deg');
   fake.style.animationDelay=(i%4*.06)+'s';
   overlay.appendChild(fake);
  }
 }
 fireSound(effect);
 const reduceMotion=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
 const duration=effect==='bullets'||effect==='blast'?3000:reduceMotion?1600:effect==='chaos'?4300:3600;
 fireEffectTimer=setTimeout(hideFireEffect,duration);
});
