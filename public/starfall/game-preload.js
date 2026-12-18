/*121 preload beelden, niet blokkerend; 1.27 getemd: geen decode tijdens spelen, grote beelden uitgesloten*/
(function(){var seen=new Set(),done=0,resolve;window.__preloaded121=new Promise(function(r){resolve=r});
function gameVisible(){var g=document.getElementById('game');return !!(g&&!g.classList.contains('hidden')&&getComputedStyle(g).display!=='none')}
function collect(){var set=new Set();
 document.querySelectorAll('img').forEach(function(e){if(e.src&&e.src.indexOf('data:image')===0)set.add(e.src)});
 document.querySelectorAll('image').forEach(function(e){var h=e.getAttribute('href')||e.getAttribute('xlink:href');if(h&&h.indexOf('data:image')===0)set.add(h)});
 document.querySelectorAll('style').forEach(function(st){var m=st.textContent.match(/data:image[^"')\s]+/g);
  if(m)m.forEach(function(u){set.add(u)})});
 return Array.from(set).filter(function(u){return u.length<=600000&&!seen.has(u)&&seen.add(u)})}
function decodeAll(urls,cb){var idx=0;
 function chunk(){if(gameVisible()||idx>=urls.length){cb();return}
  var end=Math.min(idx+2,urls.length),pending=[];
  for(;idx<end;idx++){var im=new Image();im.src=urls[idx];
   pending.push((im.decode?im.decode():Promise.resolve()).catch(function(){}).then(function(){done++}))}
  Promise.all(pending).then(function(){(window.requestIdleCallback||function(f){setTimeout(f,30)})(chunk)})}
 chunk()}
function start(){decodeAll(collect(),function(){resolve({total:seen.size,done:done})})}
if(document.readyState==='complete')setTimeout(start,0);else window.addEventListener('load',function(){setTimeout(start,0)})})();
