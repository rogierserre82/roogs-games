/* Local-only developer laboratory. No script or handler is loaded on the live site. */
(() => {
  const panel = document.createElement('aside');
  panel.id = 'devLab';
  panel.setAttribute('aria-label', 'Ontwikkel- en testmodus');
  panel.innerHTML = `
    <header class="devHead"><h2>🧪 Testmodus</h2><button id="devToggle" type="button">Inklappen</button></header>
    <div class="devBody">
      <div class="devFields">
        <label for="devGame">Spel</label>
        <select id="devGame"><option value="boerenbridge">Boerenbridge</option><option value="hoeist">Hoeist?</option></select>
      </div>
      <div class="devGrid" aria-label="Direct naar spelsituatie">
        <button data-scenario="lobby">Lobby</button>
        <button data-scenario="dice">🎲 Dobbelsteen</button>
        <button data-scenario="diceResult">🎲 Dobbelsteen gegooid</button>
        <button data-scenario="trump">Troef kiezen</button>
        <button data-scenario="bid">Bieden (max.)</button>
        <button data-scenario="play">13 kaarten spelen</button>
        <button data-scenario="trick">Complete slag</button>
        <button data-scenario="roundEnd">Ronde-einde</button>
        <button data-scenario="finished">Einduitslag</button>
      </div>
      <details><summary>🔥 FIRE!-effecten bekijken</summary>
        <div class="devEffects">
          <button data-effect="blast">Explosie</button>
          <button data-effect="glitch">Glitch</button>
          <button data-effect="bullets">Schietgaten</button>
          <button data-effect="chaos">Kaarten</button>
          <button data-effect="random">Willekeurig</button>
          <button data-effect="laugh">Lach</button>
        </div>
      </details>
      <p class="devExplain">Alleen lokaal · scenario's gebruiken dezelfde interface en spelregels. Bij Hoeist? is maximaal 10 kaarten mogelijk.</p>
      <div class="devStatus" role="status" id="devStatus">Kies een testscenario.</div>
    </div>`;
  document.body.appendChild(panel);
  const status = panel.querySelector('#devStatus');
  const toggle = panel.querySelector('#devToggle');
  const gameSelector = panel.querySelector('#devGame');
  gameSelector.addEventListener('change', () => {
    for (const name of ['dice','diceResult']) {
      const button=panel.querySelector(`[data-scenario="${name}"]`);
      button.disabled=gameSelector.value!=='hoeist';
    }
    panel.querySelector('[data-scenario="trump"]').title=
      gameSelector.value==='hoeist'?'Hoeist?: bij een 6 kies je troef met zichtbare kaarten':'';
  });
  gameSelector.dispatchEvent(new Event('change'));
  toggle.addEventListener('click', () => {
    panel.classList.toggle('devCollapsed');
    toggle.textContent = panel.classList.contains('devCollapsed') ? '🧪 Open testmodus' : 'Inklappen';
  });
  function handleAck(result, description) {
    if (result?.error) { status.textContent = `Fout: ${result.error}`; return; }
    status.textContent = description;
  }
  panel.addEventListener('click', event => {
    const scenario = event.target.closest('[data-scenario]')?.dataset.scenario;
    const effect = event.target.closest('[data-effect]')?.dataset.effect;
    if (scenario) {
      status.textContent = `Laden: ${scenario}…`;
      socket.emit('devScenario', { scenario, gameType: panel.querySelector('#devGame').value }, result => {
        if (!result || result.error) return handleAck(result, '');
        // The regular game client receives the real, server-generated public state.
        // Do not replace the player's stored online session with a dev fixture.
        $('name').value = 'Tester';
        session = { ...result, name: 'Tester' };
        setActiveGame(result.gameType);
        handleAck(result, `${result.gameType} · ${scenario}`);
        // Send after the acknowledgement to guarantee the client knows its seat.
        socket.emit('devRefresh', { code: result.code, token: result.token });
      });
    }
    if (effect) {
      socket.emit('devEffect', { effect }, result => handleAck(result, `Effect: ${effect}`));
    }
  });
})();
