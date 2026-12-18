/*121 preload beelden, niet blokkerend*/
(function(){var seen=new Set(),done=0,resolve;window.__preloaded121=new Promise(function(r){resolve=r});
function collect(){var set=new Set();
 document.querySelectorAll('img').forEach(function(e){if(e.src&&e.src.indexOf('data:image')===0)set.add(e.src)});
 document.querySelectorAll('image').forEach(function(e){var h=e.getAttribute('href')||e.getAttribute('xlink:href');if(h&&h.indexOf('data:image')===0)set.add(h)});
 document.querySelectorAll('style').forEach(function(st){var m=st.textContent.match(/data:image[^"')\s]+/g);
  if(m)m.forEach(function(u){set.add(u)})});
 return Array.from(set).filter(function(u){return !seen.has(u)&&seen.add(u)})}
function decodeAll(urls,cb){var idx=0;
 function chunk(){var end=Math.min(idx+4,urls.length),pending=[];
  for(;idx<end;idx++){var im=new Image();im.src=urls[idx];
   pending.push((im.decode?im.decode():Promise.resolve()).catch(function(){}).then(function(){done++}))}
  Promise.all(pending).then(function(){if(idx<urls.length){(window.requestIdleCallback||function(f){setTimeout(f,30)})(chunk)}else cb()})}
 if(urls.length)chunk();else cb()}
function second(){var tries=0;var iv=setInterval(function(){tries++;
  var g=document.getElementById('game');
  if(g&&getComputedStyle(g).display!=='none'&&document.querySelectorAll('#board image,#game image').length>20){
   clearInterval(iv);setTimeout(function(){decodeAll(collect(),function(){resolve({total:seen.size,done:done})})},500)}
  else if(tries>30){clearInterval(iv);resolve({total:seen.size,done:done})}},2000)}
function start(){decodeAll(collect(),second)}
if(document.readyState==='complete')setTimeout(start,0);else window.addEventListener('load',function(){setTimeout(start,0)})})();
