
(()=>{
 const slot=document.getElementById('tacticalSlot843'),panel=document.getElementById('tacticalPanel84'),strip=document.getElementById('tacticalCards84'),game=document.getElementById('game');
 let pending=0;
 function fit(){
  pending=0;
  const cards=Array.from(strip.children);
  if(!panel.getClientRects().length||!cards.length){game.style.removeProperty('--tactical-height843');return}
  const rows=new Set(cards.map(c=>c.offsetTop)).size;
  const tallest=Math.max(...cards.map(c=>c.querySelector('span')?.getBoundingClientRect().height||0));
  const overhead=slot.offsetHeight-strip.offsetHeight+(rows-1)*(parseFloat(getComputedStyle(strip).rowGap)||0);
  const needed=Math.ceil(overhead+rows*(tallest+5));
  const narrow=matchMedia('(max-width:760px) and (orientation:portrait),(orientation:landscape) and (max-height:560px)').matches;
  const minimum=narrow?80:matchMedia('(min-width:761px) and (min-height:561px)').matches?68:0;
  if(!minimum)return game.style.removeProperty('--tactical-height843');
  const next=needed>minimum?needed+'px':'';
  if(game.style.getPropertyValue('--tactical-height843')!==next)game.style.setProperty('--tactical-height843',next);
 }
 function schedule(){if(!pending)pending=requestAnimationFrame(fit)}
 new MutationObserver(schedule).observe(panel,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden','data-mode']});
 if(window.ResizeObserver)new ResizeObserver(schedule).observe(strip);
 window.addEventListener('resize',schedule);schedule();
})();
