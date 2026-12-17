/* Roog's Games 2.2 — Sound effects, mute setting and service worker.
   Ordered classic scripts share the existing public handlers used by HTML. */

// Short synthesized card and trick sounds. All other sounds use the audio files below.
function sound(kind) {
 if (muted) return;
 try {
  audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
  const t = audioCtx.currentTime;
  const oscillator = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  oscillator.connect(gain);
  gain.connect(audioCtx.destination);

  if (kind === 'win') {
   oscillator.type = 'sine';
   oscillator.frequency.setValueAtTime(950, t);
   oscillator.frequency.linearRampToValueAtTime(1450, t + .12);
   oscillator.frequency.linearRampToValueAtTime(1050, t + .26);
   gain.gain.setValueAtTime(.0001, t);
   gain.gain.linearRampToValueAtTime(.09, t + .035);
   gain.gain.exponentialRampToValueAtTime(.001, t + .36);
   oscillator.start(t);
   oscillator.stop(t + .38);
  } else {
   oscillator.type = 'sine';
   oscillator.frequency.setValueAtTime(310, t);
   oscillator.frequency.exponentialRampToValueAtTime(240, t + .16);
   gain.gain.setValueAtTime(.035, t);
   gain.gain.exponentialRampToValueAtTime(.001, t + .23);
   oscillator.start(t);
   oscillator.stop(t + .24);
  }
 } catch (e) { /* WebAudio may be unavailable or blocked by autoplay rules. */ }
}

function playOpeningSound(src,volume){if(muted)return;try{const a=new Audio(src);a.volume=volume;playingSounds.add(a);a.addEventListener('ended',()=>playingSounds.delete(a),{once:true});a.addEventListener('error',()=>playingSounds.delete(a),{once:true});a.play().catch(()=>playingSounds.delete(a));}catch(e){}}

function updateMuteButton(){const b=$('muteBtn');b.textContent=muted?'🔇':'🔊';b.setAttribute('aria-label',muted?'Geluid aanzetten':'Geluid dempen');b.setAttribute('title',muted?'Geluid aanzetten':'Geluid dempen');b.setAttribute('aria-pressed',String(muted));const gameBtn=$('gameMuteBtn');if(gameBtn){gameBtn.textContent=muted?'🔇':'🔊';gameBtn.setAttribute('aria-label',muted?'Geluid aanzetten':'Geluid uitzetten');gameBtn.setAttribute('title',muted?'Geluid aanzetten':'Geluid uitzetten');gameBtn.setAttribute('aria-pressed',String(muted));}}

function toggleMute(){muted=!muted;localStorage.setItem('roogs-muted',String(muted));updateMuteButton();if(muted){for(const a of playingSounds){a.pause();a.currentTime=0}playingSounds.clear();if(celebrationAudio){try{celebrationAudio.stop()}catch(e){}celebrationAudio=null}if(audioCtx?.state==='running')audioCtx.suspend().catch(()=>{})}else if(audioCtx?.state==='suspended'){audioCtx.resume().catch(()=>{})}}

updateMuteButton();

if(!window.ROOG_SERVER_URL && 'serviceWorker' in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('/hoeist/sw.js').catch(()=>{}));
