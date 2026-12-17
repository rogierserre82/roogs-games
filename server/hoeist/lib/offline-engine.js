'use strict';
// Local Hoeist game runner. No server, network, database or timer dependencies.
const {deal, action, advance} = require('./game');
const {BOT_NAMES, BOT_STYLES, botBid, botShouldPass, pickBotCard, chooseBotTrump} = require('./bots');
const ROUNDS = Object.freeze([10,9,8,7,6,5,5,6,7,8,9,10]);
function newOfflineGame(name='Speler', difficulty='normal') {
  const roster = [
    {name: String(name).slice(0,24) || 'Speler', bot:false, connected:true, ready:true},
    ...[0,1,2].map((index)=>({name:BOT_NAMES[index],bot:true, connected:true,ready:true,
      difficulty: difficulty === 'mixed' ? ['easy','normal','hard'][index] : difficulty,
      style: BOT_STYLES[index]})),
  ];
  const room={code:'OFFLINE',gameType:'hoeist',host:0,rounds:[...ROUNDS],cardTheme:'standard',players:roster,
    game:{round:0,scores:[0,0,0,0],history:[],fireUsed:[false,false,false,false],passUsed:[false,false,false,false]}};
  deal(room);
  return room;
}
function nextBotTurn(room){
 const g=room.game;
 const seat=g.phase==='dice'||g.phase==='trump'?g.leader:
   g.phase==='bid'?(g.leader+g.bidIndex)%4:g.phase==='play'?g.current:-1;
 if(seat<0 || !room.players[seat]?.bot) return false;
 const bot=room.players[seat];const args=[g,seat,bot.difficulty,bot.style,bot.name,'hoeist'];
 if(g.phase==='dice') action(room,seat,'rollDice');
 else if(g.phase==='trump') action(room,seat,'trump',chooseBotTrump(...args));
 else if(g.phase==='bid') {
   if(botShouldPass(...args)) action(room,seat,'pass');
   else action(room,seat,'bid',botBid(...args));
 } else if(g.phase==='play') action(room,seat,'play',pickBotCard(g,seat,bot.difficulty,bot.style,bot.name));
 return true;
}
function publicOfflineState(room,seat=0){
 const g=room.game;
 return {
  code:room.code,gameType:'hoeist',seat,host:room.host,totalRounds:room.rounds.length,cardTheme:room.cardTheme,
  players:room.players.map((p,i)=>({...p,seat:i})),
  game:{round:g.round,n:g.n,phase:g.phase,leader:g.leader,trump:g.trump,diceRoll:g.diceRoll,
   bids:[...g.bids],passUsed:[...g.passUsed],won:[...g.won],scores:[...g.scores],
   hand:[...g.hands[seat]],current:g.current,bidIndex:g.bidIndex,trick:g.trick.map(x=>({...x})),
   trickCount:g.trickCount,lastWinner:g.lastWinner,lastTrick:g.lastTrick,history:g.history,
   delta:g.delta,phaseDeadline:null,totalRounds:room.rounds.length,
   insultCounts:g.insultCounts,laughCounts:g.laughCounts,fireUsed:g.fireUsed||[false,false,false,false],ready:g.ready||[]}
 };
}
module.exports={ROUNDS,newOfflineGame,nextBotTurn,publicOfflineState,action,advance};
