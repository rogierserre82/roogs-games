/* CSP-safe delegated handlers. No dynamic code execution, inline event handlers, or arbitrary call expressions. */
(() => {
  'use strict';
  const allowed = new Set(["act", "addBot", "closeDialog", "closeDialogIfBackdrop", "closeGameMenu", "confirmPlayerName", "copyRoom", "create", "editPlayerName", "emitStart", "goToGames", "hideChoices", "join", "leaveRoom", "moveSeat", "nextReady", "openBoerenbridgeRules", "openHoeistRules", "playCard", "quickSoloStart", "removeBot", "replayGame", "runGameMenuAction", "selectGame", "selectHoeist", "shareRoom", "showCreate", "showJoin", "skipPlayers", "toggleGameMenu", "toggleLargeText", "toggleLobbyOptions", "toggleMute", "toggleReady"]);
  function dispatch(expression, event) {
    const match = /^([A-Za-z][A-Za-z0-9_]*)\((.*)\)$/.exec(expression);
    if (!match || !allowed.has(match[1])) return;
    const raw = match[2].trim();
    const args = [];
    if (raw) {
      // The app only uses integer parameters and fixed single-quoted action labels.
      const tokens = raw.match(/(?:'[^']*'|-?\d+)(?:\s*,\s*|$)/g) || [];
      if (tokens.join('').replace(/\s+/g, '') !== raw.replace(/\s+/g, '')) return;
      for (const token of tokens) {
        const item = token.replace(/,\s*$/, '').trim();
        if (/^-?\d+$/.test(item)) args.push(Number(item));
        else if (/^'[A-Za-z][A-Za-z0-9]*'$/.test(item)) args.push(item.slice(1,-1));
        else return;
      }
    }
    if (match[1] === 'closeDialogIfBackdrop') {
      if (event.target === event.currentTarget) closeDialog();
      return;
    }
    const funcs = { act: window.act, addBot: window.addBot, closeDialog: window.closeDialog, closeGameMenu: window.closeGameMenu, confirmPlayerName: window.confirmPlayerName, copyRoom: window.copyRoom, create: window.create, editPlayerName: window.editPlayerName, emitStart: window.emitStart, goToGames: window.goToGames, hideChoices: window.hideChoices, join: window.join, leaveRoom: window.leaveRoom, moveSeat: window.moveSeat, nextReady: window.nextReady, openBoerenbridgeRules: window.openBoerenbridgeRules, openHoeistRules: window.openHoeistRules, playCard: window.playCard, quickSoloStart: window.quickSoloStart, removeBot: window.removeBot, replayGame: window.replayGame, runGameMenuAction: window.runGameMenuAction, selectGame: window.selectGame, selectHoeist: window.selectHoeist, shareRoom: window.shareRoom, showCreate: window.showCreate, showJoin: window.showJoin, skipPlayers: window.skipPlayers, toggleGameMenu: window.toggleGameMenu, toggleLargeText: window.toggleLargeText, toggleLobbyOptions: window.toggleLobbyOptions, toggleMute: window.toggleMute, toggleReady: window.toggleReady };
    const fn = funcs[match[1]];
    if (typeof fn === 'function') fn(...args);
  }
  document.addEventListener('click', event => {
    const target = event.target.closest('[data-roog-click]');
    if (target) {
      // For backdrop handling, delegation changes currentTarget to document.
      if (target.dataset.roogClick === 'closeDialogIfBackdrop()' && event.target !== target) return;
      dispatch(target.dataset.roogClick, { target: event.target, currentTarget: target });
    }
  });
  document.addEventListener('submit', event => {
    const form = event.target.closest('[data-roog-submit]');
    if (!form) return;
    event.preventDefault();
    dispatch(form.dataset.roogSubmit, event);
  });
})();
