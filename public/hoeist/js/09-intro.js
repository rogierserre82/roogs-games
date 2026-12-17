/* 1.3 - Roog’s Games publisher intro. One short launch overlay per app start. */
(function(){
  'use strict';
  function startIntro(){
    const intro=document.getElementById('roogIntro');
    if(!intro)return;
    window.setTimeout(function(){
      intro.classList.add('is-leaving');
      window.setTimeout(function(){intro.remove();},380);
    },3000);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',startIntro,{once:true});
  else startIntro();
})();
