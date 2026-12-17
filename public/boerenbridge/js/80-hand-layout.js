/* Roog's Games 2.2 — Responsive positioning of player cards.
   Ordered classic scripts share the existing public handlers used by HTML. */


// 1.8.1: Explicitly position EVERY card inside the hand using its measured
// width. On small screens, 9–13 cards form two compact, overlapping rows.
// This prevents unreadably thin strips and removes dependence on flex margins.
function fitAllHands(){
 const isPhone=window.matchMedia('(max-width: 700px), (max-height: 650px)').matches;
 const viewportHeight=Math.round(window.visualViewport?.height||window.innerHeight);
 const landscape=window.innerWidth>window.innerHeight;
 document.querySelectorAll('#game .hand, #game .bid-hand').forEach(hand=>{
  const cards=[...hand.querySelectorAll('.card')];
  const count=cards.length;
  if(!count)return;
  const available=Math.floor(hand.getBoundingClientRect().width);
  if(available<40)return;
  const rows=(isPhone && count>=9)?2:1;
  const columns=Math.ceil(count/rows);
  const compact=viewportHeight<=660;
  const cardWidth=Math.min(available-4,landscape?(compact?64:72):(compact?66:76));
  const cardHeight=landscape?(compact?58:70):(compact?(viewportHeight<600?54:65):82);
  const space=4;
  const usable=Math.max(0,available-6-cardWidth);
  const stride=columns<=1?0:Math.max(0,Math.min(cardWidth,usable/(columns-1)));
  const occupied=cardWidth+(columns-1)*stride;
  const rowGap=5;
  const totalHeight=rows*cardHeight+(rows-1)*rowGap;
  hand.style.setProperty('--fan-height',`${totalHeight}px`);
  hand.style.setProperty('--fan-card-width',`${cardWidth}px`);
  hand.style.setProperty('--fan-card-height',`${cardHeight}px`);
  hand.dataset.fanRows=String(rows);
  for(let i=0;i<count;i++){
   const row=Math.floor(i/columns);
   const col=i%columns;
   const inRow=Math.min(columns,count-row*columns);
   const rowWidth=cardWidth+(inRow-1)*stride;
   const left=Math.max(0,Math.floor((available-rowWidth)/2+col*stride));
   const top=row*(cardHeight+rowGap);
   const card=cards[i];
   card.style.setProperty('--fan-x',`${left}px`);
   card.style.setProperty('--fan-y',`${top}px`);
   card.style.zIndex=String(i+1);
  }
 });
}

window.addEventListener('resize',()=>requestAnimationFrame(fitAllHands),{passive:true});

window.addEventListener('orientationchange',()=>{closeGameMenu();setTimeout(fitAllHands,180)});

if(window.visualViewport)window.visualViewport.addEventListener('resize',()=>requestAnimationFrame(fitAllHands),{passive:true});
