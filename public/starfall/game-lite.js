/* 1.10 FPS guard: ambient automatisch uit onder 32 fps, lite onder 18 fps.
Simplify (incl. eerste spel/intro race): ambient standaard uit; handmatig aanzetten
wint tijdens dat potje en overschrijft de onthouden voorkeur voor normaal spel niet.
Buiten simplify: handmatige keuze (onthouden) wint van automatisch. */
(function(){
 var KEY='starfallAmbient109', manual=null;
 try{manual=localStorage.getItem(KEY);}catch(e){}
 var autoOff=false, sessionOverride110=null, wasSimplified=null;
 function simplified(){var g=document.getElementById('game');return !!(g&&g.classList.contains('simplified'));}
 function isOff(){
   if(simplified())return sessionOverride110===null?true:sessionOverride110==='off';
   return manual==='off'||(manual!=='on'&&autoOff);
 }
 function apply(){
   document.documentElement.classList.toggle('ambient-off109',isOff());
   var b=document.getElementById('ambientBtn109');
   if(b){var nl=(document.documentElement.lang||'').toLowerCase().indexOf('nl')===0;
     b.textContent='Ambient: '+(isOff()?(nl?'uit':'off'):(nl?'aan':'on'));
     b.setAttribute('aria-pressed',String(!isOff()));
     b.title=nl?'Ambient-animaties aan/uit':'Ambient animations on/off';}
 }
 function syncMode(){
   var s=simplified();
   if(wasSimplified===null){wasSimplified=s;}
   else if(s!==wasSimplified){wasSimplified=s;sessionOverride110=null;}
   apply();
 }
 function bind(){
   var b=document.getElementById('ambientBtn109');
   if(b&&!b.__ambient109){b.__ambient109=true;
     b.addEventListener('click',function(){
       if(simplified()){sessionOverride110=isOff()?'on':'off';}
       else{manual=isOff()?'on':'off';
         try{localStorage.setItem(KEY,manual);}catch(e){}}
       apply();
     });}
   var g=document.getElementById('game');
   if(g&&window.MutationObserver&&!g.__ambientObs110){g.__ambientObs110=true;
     new MutationObserver(syncMode).observe(g,{attributes:true,attributeFilter:['class']});}
   syncMode();
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bind);else bind();
 setInterval(syncMode,700);
 window.__ambient109={isOff:isOff,simplified:simplified,
   get manual(){return manual;},get autoOff(){return autoOff;},
   get sessionOverride(){return sessionOverride110;}};
 var frames=0,start=performance.now(),checks=0;
 function loop(now){
   frames++;
   if(now-start>=3000){
     var fps=frames/((now-start)/1000);frames=0;start=now;checks++;
     if(!document.hidden){
       var manualOn=manual==='on'||sessionOverride110==='on';
       if(fps<32&&!manualOn&&!autoOff){autoOff=true;apply();}
       if(fps<18){document.documentElement.classList.add('lite10');return;}
     }
     if(checks>=60)return;
   }
   requestAnimationFrame(loop);
 }
 setTimeout(function(){start=performance.now();requestAnimationFrame(loop);},5000);
})();
