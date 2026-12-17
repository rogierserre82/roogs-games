/* Offline socket-compatible adapter: local play never contacts the game server. */
(function(global){
'use strict';
const engine=global.HoeistEngine;
let room=null, enabled=false, generation=0;
const STORAGE_KEY='hoeist-offline-save-v1';
const SAVE_VERSION=1;
function validSavedRoom(candidate){
 if(!candidate || candidate.code!=='OFFLINE' || candidate.gameType!=='hoeist' ||
    !Array.isArray(candidate.players) || candidate.players.length!==4 ||
    candidate.players[0]?.bot!==false || candidate.players.slice(1).some(player=>player?.bot!==true) ||
    !Array.isArray(candidate.rounds) || candidate.rounds.join(',')!==engine.ROUNDS.join(',') ||
    !candidate.game || !Number.isInteger(candidate.game.round) ||
    candidate.game.round<0 || candidate.game.round>12 ||
    !Array.isArray(candidate.game.hands) || candidate.game.hands.length!==4 ||
    candidate.game.hands.some(hand=>!Array.isArray(hand)||hand.length>13) ||
    !Array.isArray(candidate.game.scores) || candidate.game.scores.length!==4 ||
    !['dice','diceResult','trump','bid','play','trickEnd','roundEnd','finished'].includes(candidate.game.phase)) return false;
 return true;
}
function readSaved(){
 try {
  const entry=JSON.parse(global.localStorage.getItem(STORAGE_KEY)||'null');
  if (entry?.version!==SAVE_VERSION || !validSavedRoom(entry.room)) return null;
  for (const player of entry.room.players) {
   if (!player.bot) continue;
   if (player.name==='PSV040') player.name='Henk';
   if (player.name==='FCDB') player.name='Camila';
   if (player.name==='Nakske') player.name='Ming';
  }
  return entry.room;
 } catch (_) {return null;}
}
function persist(){
 if(!room)return false;
 try {
  global.localStorage.setItem(STORAGE_KEY,JSON.stringify({version:SAVE_VERSION,room}));
  dispatch('offlineSaveStatus',{ok:true});
  return true;
 } catch (e) {
  dispatch('offlineSaveStatus',{ok:false});
  dispatch('errorMessage','Offline voortgang opslaan is niet gelukt. Controleer de beschikbare opslag.');
  return false;
 }
}
function flush(){return enabled && !!room ? persist() : false;}
function discard(){try{global.localStorage.removeItem(STORAGE_KEY);}catch(_){}}

const listeners=new Map();
let client=null;
function dispatch(event,data){for(const handler of listeners.get(event)||[]) handler(data);}
function snapshot(){if(room){persist();dispatch('state',engine.publicOfflineState(room));}}
function later(fn,ms){const expected=generation;setTimeout(()=>{if(enabled&&expected===generation)fn();},ms);}
function pump(){
 if(!room)return;
 const g=room.game;
 if(['diceResult','trickEnd','roundEnd'].includes(g.phase)){
  const phase=g.phase;
  later(()=>{if(room.game.phase!==phase)return;engine.advance(room,phase);snapshot();pump();},
   phase==='diceResult'?1800:phase==='trickEnd'?1350:5000);
  return;
 }
 if(g.phase==='finished')return;
 const seat=g.phase==='dice'||g.phase==='trump'?g.leader:g.phase==='bid'?(g.leader+g.bidIndex)%4:g.phase==='play'?g.current:-1;
 if(seat>=0&&room.players[seat]?.bot){
  later(()=>{try{engine.nextBotTurn(room);snapshot();pump();}catch(e){dispatch('errorMessage',e.message);}},450);
 }
}
function localEmit(event,payload,callback){
 try{
  if(event==='action'){
   if(!room)throw Error('Offline partij ontbreekt');
   engine.action(room,0,payload.type,payload.data);snapshot();pump();
  }else if(event==='nextReady'){
   if(room?.game.phase==='roundEnd') {engine.advance(room,'roundEnd');snapshot();pump();}
  }else if(event==='replay'){
   room=engine.newOfflineGame(room.players[0].name,'mixed');snapshot();pump();
  }else if(event==='leave'){
   generation++;room=null;enabled=false;discard();callback?.({ok:true});
  }else if(event==='fire') {
   if(!room)throw Error('Offline partij ontbreekt');
   if(!Array.isArray(room.game.fireUsed))room.game.fireUsed=[false,false,false,false];
   if(room.game.fireUsed[0])throw Error('FIRE! is al gebruikt in deze partij');
   room.game.fireUsed[0]=true;
   snapshot();
   const options=['blast','glitch','bullets','chaos'];
   const random=new Uint32Array(1);global.crypto.getRandomValues(random);
   dispatch('fireEffect',{effect:options[random[0]%options.length],by:room.players[0].name});
   callback?.({ok:true});
  }else if(event==='insult') dispatch('insultShown',{text:'Wat een kaarten!'});
  else if(event==='laugh')dispatch('laughEffect',{clip:1,by:room?.players[0].name||'Speler'});
  else if(event==='create'||event==='join')callback?.({error:'Gebruik de online modus voor kamers met vrienden.'});
  else callback?.({ok:true});
 }catch(error){dispatch('errorMessage',error.message);callback?.({error:error.message});}
}
function create(online){
 client=online;
 return {
  on(event,callback){if(!listeners.has(event))listeners.set(event,[]);listeners.get(event).push(callback);online.on(event,(...args)=>{if(!enabled)callback(...args);});return this;},
  emit(event,...args){if(enabled)localEmit(event,...args);else online.emit(event,...args);return this;},
  get connected(){return enabled||online.connected;},
  get offline(){return enabled;},
 };
}
function start(name){
 generation++;enabled=true;room=engine.newOfflineGame(name,'mixed');
 snapshot();pump();
 return {code:'OFFLINE',token:'local',seat:0,gameType:'hoeist',name};
}
function resume(){
 const saved=readSaved();
 if(!saved)return null;
 generation++;enabled=true;room=saved;
 snapshot();pump();
 return {code:'OFFLINE',token:'local',seat:0,gameType:'hoeist',name:room.players[0].name};
}
function hasSaved(){return !!readSaved();}
global.HoeistOffline={create,start,resume,hasSaved,discard,flush,get active(){return enabled;}};
})(window);
