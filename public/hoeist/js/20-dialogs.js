/* Roog's Games 2.2 — Dialog windows, game rules and score history.
   Ordered classic scripts share the existing public handlers used by HTML. */


let modalTrigger=null,modalEscapeHandler=null;

function openDialog(title,body,actions){
 modalTrigger=document.activeElement;
 $('dialogTitle').textContent=title;
 const content=$('dialogContent');content.replaceChildren();
 if(typeof body==='string')content.textContent=body;else if(body)content.appendChild(body);
 const bar=$('dialogActions');bar.replaceChildren();
 for(const action of actions){const b=document.createElement('button');b.type='button';b.textContent=action.label;b.className=action.className||'';b.addEventListener('click',action.onClick);bar.appendChild(b)}
 $('appDialog').classList.remove('hidden');document.body.style.overflow='hidden';
 const dialog=$('appDialog').querySelector('.app-modal');dialog.focus();
}

function closeDialog(){if($('appDialog').classList.contains('hidden'))return;$('appDialog').classList.add('hidden');document.body.style.overflow='';if(modalTrigger?.isConnected)modalTrigger.focus();modalTrigger=null}

document.addEventListener('keydown',e=>{
 if($('appDialog').classList.contains('hidden'))return;
 if(e.key==='Escape'){e.preventDefault();closeDialog()}
 if(e.key==='Tab'){
  const focusable=[...$('appDialog').querySelectorAll('button:not(:disabled),input:not(:disabled)')];
  if(!focusable.length)return;const first=focusable[0],last=focusable[focusable.length-1];
  if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}
  else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}
 }
});

/** Beide spellen gebruiken hetzelfde Acties-menu. */
function appendActionRules(content) {
 const title = document.createElement('h3');
 title.textContent = 'Acties tijdens het spel';
 title.className = 'rules-actions-title';
 const list = document.createElement('ul');
 list.className = 'rules-actions-list';
 list.innerHTML = `
  <li><strong>💬 Scheld:</strong> laat voor alle spelers een willekeurige grappige uitroep zien. Maximaal 3 keer per ronde.</li>
  <li><strong>🔥 FIRE!:</strong> verras iedereen (inclusief jezelf) met één willekeurig visueel effect. Eén keer per partij.</li>
  <li><strong>😂 Lach:</strong> laat voor alle spelers één van drie willekeurige lachgeluiden horen. Maximaal 3 keer per ronde.</li>
  <li><strong>📊 Scoreverloop:</strong> bekijk per gespeelde ronde de biedingen, behaalde slagen en punten.</li>
  <li><strong>↩ Vorige slag:</strong> bekijk de vier kaarten en de winnaar van de vorige slag.</li>
  <li><strong>🔊 Geluid:</strong> zet alle spelgeluiden aan of uit op je eigen apparaat.</li>
  <li><strong>🔍 Seniorenstand:</strong> vergroot de speltekst; opnieuw drukken herstelt de normale stand.</li>
  <li><strong>← Verlaat spel:</strong> ga uit de spelkamer na bevestiging.</li>`;
 content.append(title, list);
}

/** Korte uitleg, rechtstreeks gebaseerd op de regels in lib/game.js. */
function openBoerenbridgeRules(){
 const content=document.createElement('ol');
 content.className='boerenbridge-rules';
 content.innerHTML=`
 <li><strong>Vier spelers.</strong> Speel 6, 12 of 26 rondes; per ronde krijgt iedereen evenveel kaarten.</li>
 <li><strong>Troef en bieden.</strong> Bij 13 kaarten kiest de eerste speler blind troef; bij minder kaarten bepaalt een overgebleven kaart de troef. Iedereen biedt het aantal slagen dat hij denkt te halen. De laatste bieder mag het totaal niet gelijk maken aan het aantal slagen.</li>
 <li><strong>Bod (B) en Slagen (S).</strong> B is hoeveel slagen je vooraf voorspelt te halen. S is hoeveel slagen je in deze ronde daadwerkelijk hebt gewonnen. Je ziet B en S bij elke speler op tafel.</li>
 <li><strong>Kaarten spelen.</strong> Je moet kleur bekennen als dat kan. De hoogste troef wint; zonder troef wint de hoogste kaart van de uitgekomen kleur. De slagwinnaar komt opnieuw uit.</li>
 <li><strong>Punten.</strong> Precies je bod gehaald? +10 punten bij 8–13 kaarten, +5 bij 1–7 kaarten. Anders −1 punt per slag verschil.</li>
 <li><strong>Winnaar.</strong> Na de laatste ronde wint de speler met de meeste punten.</li>`;
 appendActionRules(content);
 openDialog('Zo speel je Boerenbridge',content,[{label:'Begrepen',className:'alt',onClick:closeDialog}]);
}

function openHoeistRules(){
 const content=document.createElement('ol');
 content.className='boerenbridge-rules';
 content.innerHTML=`
 <li><strong>Vier spelers, 12 rondes.</strong> Speel 10 → 5 → 5 → 10 kaarten.</li>
 <li><strong>Rode dobbelsteen.</strong> De eerste bieder gooit vóór het bieden: 1 = geen troef, 2 = ♥, 3 = ♠, 4 = ♦, 5 = ♣, 6 = zelf troef kiezen op basis van je kaarten.</li>
 <li><strong>Bieden.</strong> Voorspel je slagen. De laatste bieder mag het totaal niet precies gelijk maken aan het aantal slagen.</li>
 <li><strong>Bod (B) en Slagen (S).</strong> B is je voorspelde aantal slagen; S is het aantal dat je in deze ronde al hebt gewonnen. Beide staan bij elke speler op tafel.</li>
 <li><strong>Punten.</strong> Bod precies gehaald: +je bod. Niet gehaald: −je bod, ongeacht hoeveel slagen verschil. Bod 0 levert +3 of −3 punten op.</li>
 <li><strong>PAS.</strong> Eén keer per speler per partij; alleen als niemand in deze ronde eerder PAS koos. PAS levert altijd 0 punten op.</li>
 <li><strong>Spelen en winnen.</strong> Kleur bekennen is verplicht. Troef wint, anders de hoogste kaart van de uitgekomen kleur. De hoogste eindscore wint.</li>`;
 appendActionRules(content);
 const note=document.createElement('p');
 note.className='rules-live-note';
 note.textContent='Je kunt deze uitleg tijdens een partij altijd teruglezen. Online loopt het spel ondertussen gewoon door.';
 content.appendChild(note);
 openDialog('Zo speel je Hoeist?',content,[{label:'Sluiten',className:'alt',onClick:closeDialog}]);
}

function roomLink(){
 const code=String(S?.code||'');
 if(window.Capacitor || location.protocol==='capacitor:' || location.protocol==='https:' && location.hostname==='localhost') {
  return 'Speel Hoeist? met me! Mijn kamercode is '+code+'. Open Hoeist?, kies Deelnemen en vul deze code in.';
 }
 return location.origin+location.pathname+'?room='+encodeURIComponent(code)+'&game=hoeist';
}

function copyFallback(link){
 const wrap=document.createElement('div');const p=document.createElement('p');p.textContent='Selecteer en kopieer de uitnodiging:';wrap.appendChild(p);
 const input=document.createElement('input');input.className='modal-text-input';input.value=link;input.readOnly=true;input.setAttribute('aria-label','Uitnodigingslink');wrap.appendChild(input);
 openDialog('Uitnodigingslink kopiëren',wrap,[{label:'Sluiten',className:'alt',onClick:closeDialog}]);input.focus();input.select();
}

function copyRoom(){const link=roomLink();if(!navigator.clipboard?.writeText){copyFallback(link);return}navigator.clipboard.writeText(link).then(()=>error('Uitnodiging gekopieerd')).catch(()=>copyFallback(link))}

function shareRoom(){const invite=roomLink();if(navigator.share)navigator.share(invite.startsWith('http')?{title:'Hoeist?',url:invite}:{title:'Hoeist?',text:invite}).catch(()=>{});else copyRoom()}

function openScoreHistory(){
 if(!S?.game)return;
 const hist=S.game.history||[],wrap=document.createElement('div');
 if(!hist.length){wrap.textContent='Er zijn nog geen rondes afgerond. Na de eerste ronde verschijnt hier het scoreverloop.'}
 else{
  const key=document.createElement('p');key.className='history-key';key.textContent='Per speler: bod / gehaald / punten in deze ronde';wrap.appendChild(key);
  const scroll=document.createElement('div');scroll.className='history-scroll';const table=document.createElement('table');table.className='history-table';
  const thead=document.createElement('thead'),hr=document.createElement('tr');
  for(const name of ['Ronde / kaarten',...S.players.map(p=>p.name)]){const th=document.createElement('th');th.textContent=name;hr.appendChild(th)}
  thead.appendChild(hr);table.appendChild(thead);
  const body=document.createElement('tbody');const total=[0,0,0,0];
  hist.forEach((h,i)=>{
   const tr=document.createElement('tr'),round=document.createElement('td');round.textContent=(i+1)+' / '+h.n;tr.appendChild(round);
   for(let j=0;j<4;j++){
    total[j]+=h.delta[j];const td=document.createElement('td');
    const v=document.createElement('b');v.textContent=h.bids[j]+' / '+h.won[j]+' / '+(h.delta[j]>=0?'+':'')+h.delta[j];if(h.delta[j]>0)v.className='score-good';td.appendChild(v);
    tr.appendChild(td);
   }
   body.appendChild(tr);
  });table.appendChild(body);const footer=document.createElement('tfoot'),tr=document.createElement('tr'),f=document.createElement('th');f.textContent='Totaal';tr.appendChild(f);
  total.forEach(v=>{const td=document.createElement('td');const b=document.createElement('b');b.textContent=v;td.appendChild(b);tr.appendChild(td)});footer.appendChild(tr);table.appendChild(footer);
  scroll.appendChild(table);wrap.appendChild(scroll);
 }
 openDialog('📊 Scoreverloop',wrap,[{label:'Sluiten',className:'alt',onClick:closeDialog}]);
}
