/* 1.3 - Play Hoeist! only when a non-trump Ace that was winning
   the trick is beaten by a newly played trump card. */
(function(root){
 'use strict';
 function aceTrumpedOnTransition(before,after){
  if(!before||!after||before.round!==after.round||before.trickCount!==after.trickCount||
     !Number.isInteger(after.trump)||after.trump<0||after.trump>3||
     !Array.isArray(before.trick)||!Array.isArray(after.trick))return false;
  if(after.trick.length!==before.trick.length+1||!before.trick.length)return false;
  const prior=before.trick;
  for(let i=0;i<prior.length;i++){
    if(prior[i]?.card?.id!==after.trick[i]?.card?.id)return false;
  }
  const played=after.trick[after.trick.length-1]?.card;
  if(!played||played.s!==after.trump)return false;
  // Existing trump already outranked the Ace; only trigger on the moment it falls.
  if(prior.some(entry=>entry.card?.s===after.trump))return false;
  const lead=prior[0]?.card?.s;
  return prior.some(entry=>entry.card?.s===lead&&entry.card?.r===12&&entry.card?.s!==after.trump);
 }
 root.HoeistAceTrump=aceTrumpedOnTransition;
 if(typeof module!=='undefined'&&module.exports)module.exports={aceTrumpedOnTransition};
})(typeof window!=='undefined'?window:globalThis);
