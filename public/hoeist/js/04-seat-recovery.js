/* Hoeist? 1.5 — bounded, cancellable, CSP-safe online seat recovery.
   A lost ACK is retried while the same socket/session is active. The server's
   seat token is authoritative; this helper never creates a second seat. */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.HoeistSeatRecovery = api;
})(typeof window === 'object' ? window : null, function () {
  'use strict';
  const ACK_TIMEOUT_MS = 6000;
  const MAX_DELAY_MS = 15000;

  function create({ getSession, isConnected, sendJoin, onNotice, onRecovered, onInvalid,
    schedule = setTimeout, unschedule = clearTimeout }) {
    let generation = 0;
    let timer = null;
    let attempt = 0;
    let waiting = false;
    let expected = null;

    function clearTimer() {
      if (timer !== null) unschedule(timer);
      timer = null;
    }
    function stop() {
      generation++;
      clearTimer();
      attempt = 0;
      waiting = false;
      expected = null;
    }
    function sameSession() {
      const s = getSession();
      return Boolean(s && expected && s.code === expected.code && s.token === expected.token);
    }
    function retry(generationId) {
      if (generationId !== generation || !isConnected() || !sameSession() || waiting) return;
      attempt++;
      waiting = true;
      const session = getSession();
      const payload = { code: session.code, token: session.token, name: session.name };
      let finished = false;
      function scheduleRetry(message) {
        if (generation !== generationId || !sameSession() || !isConnected()) return;
        onNotice(message, 'warning');
        const delay = Math.min(MAX_DELAY_MS, 1000 * 2 ** Math.min(attempt - 1, 4));
        timer = schedule(() => { timer = null; retry(generationId); }, delay);
      }
      timer = schedule(() => {
        timer = null;
        if (finished) return;
        finished = true;
        waiting = false;
        scheduleRetry('De spelserver reageert nog niet. Je stoel wordt opnieuw opgehaald…');
      }, ACK_TIMEOUT_MS);
      try {
        sendJoin(payload, response => {
          if (finished || generation !== generationId) return;
          finished = true;
          waiting = false;
          clearTimer();
          if (!sameSession() || !isConnected()) return;
          if (response && !response.error) {
            const hadToRetry = attempt > 1;
            stop();
            onRecovered(response, hadToRetry);
            return;
          }
          const reason = String(response?.error || 'Geen antwoord van de server');
          // Invalid tokens/expired rooms cannot safely become new players.
          if (/^(?:Kamer niet gevonden|Ongeldige kamercode|Ongeldige herstelsessie|Geen toegang tot deze kamer)$/i.test(reason)) {
            stop();
            onInvalid(reason);
            return;
          }
          scheduleRetry('Verbinden lukt nog niet (' + reason + '). We proberen het opnieuw…');
        });
      } catch (error) {
        if (finished) return;
        finished = true;
        waiting = false;
        clearTimer();
        scheduleRetry('De verbinding is tijdelijk niet beschikbaar. Opnieuw proberen…');
      }
    }
    function start() {
      stop();
      const session = getSession();
      if (!session || session.code === 'OFFLINE' || !session.code || !session.token || !isConnected()) return false;
      expected = { code: session.code, token: session.token };
      retry(generation);
      return true;
    }
    return { start, stop };
  }
  return { create, ACK_TIMEOUT_MS, MAX_DELAY_MS };
});
