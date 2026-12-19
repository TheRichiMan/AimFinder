// Full UI Controller:
// - 8 Drills + WASD + Randomizer + Custom Crosshair + Fullscreen
// - Oblivity Blind Multi-Sens Sweep + Live Weighted Performance vs cm/360° Curve
// - Aimlabs Long-Term Passive AI Profile with Confidence %
// - 10cm Real DPI Ruler Calibration + Acceleration Check + Live Polling Rate (Hz)
// - FOV Finder, Game Converters (with X/Y ratio & Hunt XML), Antigravity AI Bridge

import {
  GAMES,
  analyzeDpiAndPad,
  cm360ToGameSens,
  computeHuntXml,
  computeMdvMultiplier,
  computeOw2RelativeZoom,
  inferMdvFromMultiplier,
} from './games.js';
import { AimEngine3D } from './engine3d.js';
import {
  analyzeBlindSweep,
  analyzeFovStudy,
  analyzeSession,
  buildChatReport,
  computeLongTermProfile,
} from './adaptive.js';
import { METHODS_CATALOG, MethodRunner } from './methods.js';

const DRILL_INFO = {
  hunt_peek: {
    title: 'Hunt: Showdown 1896 — Bayou Quick-Peek & ADS (18 cílů)',
    desc: 'Skutečné 3D kryty na střelnici — lovci vykukují zpoza barikád (včetně crouch-peeků). Drž pravé tlačítko pro Iron Sights / Deadeye ADS a trefuj zlaté hlavy jedním čistým výstřelem!',
  },
  ow2_duel: {
    title: 'Overwatch 2 / Marvel Rivals — Fast AD-Strafe + Dash (20 cílů)',
    desc: 'Bezsetrvačné přepínání směru (AD-strafe), náhlé úskoky/blinky a skoky přesně jako duely Cassidy / Ashe / Hela proti Tracer, Genjimu nebo Psylocke.',
  },
  flank_flick: {
    title: 'Flank & Air Ambush — 180° / Air (16 cílů)',
    desc: 'Střídá čelní souboj, náhlý flank 95–180° za tvými zády (žlutá šipka) a létajícího hrdinu vysoko nad horizontem (Pharah / Echo / Iron Man).',
  },
  flick_reset: {
    title: 'Center-Reset Flicks – SpiderShot Pro (24 cílů)',
    desc: 'Vlajkový test pro flicky: střídá modrý středový cíl a přesně kalibrované úhly (9° micro, 21° střední, 35° široký, 48° extrémní). Dává nejčistší data přestřelení a přímosti dráhy.',
  },
  gridshot_6: {
    title: 'Sixshot / Gridshot – 3 koule najednou (30 s)',
    desc: 'Na stěně střelnice jsou vždy 3 aktivní 3D koule — znič jednu a okamžitě se objeví další. Měří rychlost řetězení flicků (cíl/s), přesnost a overshoot.',
  },
  pokeball_flick: {
    title: 'Pokeball Micro-Precision Flicks (24 cílů)',
    desc: 'Malé cíle velikosti hlavy na 24–36 m. Zlatý standard pro mikro-korekce a „tension-release“ zastavení ruky (Hunt: Showdown, Valorant, CS2).',
  },
  flicks: {
    title: 'Multi-Angle Free Flicks (24 cílů)',
    desc: 'Střídá krátké micro-flicky, střední i široké úhly. Měří trajektorii myši — přesně pozná přestřelení (overshoot), nedostřelení (undershoot) i chybu osy X vs. Y.',
  },
  strafe_click: {
    title: 'Strafe-Click – Hunt: Showdown Duel (20 cílů)',
    desc: 'Pohybující se silueta nepředvídatelně strafuje ze strany na stranu. Trefuj zlatou hlavu jedním klikem (click-timing jako v Hunt: Showdown).',
  },
  tracking: {
    title: 'Tracking – Pohyblivý cíl (22 s)',
    desc: 'Drž zaměřovač co nejdéle na pohybujícím se cíli. Odhalí roztřesenou ruku (moc rychlá sens) nebo zaostávání (moc pomalá sens).',
  },
  target_switch: {
    title: 'Target Switching – 3 pohyblivé cíle (26 s)',
    desc: 'OW2 / Marvel Rivals styl: najednou létají 3 cíle s HP barem. Najeď na cíl (nebo drž LMB pro rychlejší paprsek), znič ho a bleskově přepni na další!',
  },
  aerial: {
    title: 'Létající / Vertikální cíle (20 cílů)',
    desc: 'Cíle vysoko nad horizontem s vertikálním pohybem (Pharah, Echo, Iron Man, Spider-Man). Ideální pro doladění poměru osy Y.',
  },
  turn180: {
    title: '180° Otočky & Podložka (12 cílů)',
    desc: 'Střídá cíle vpředu a 180° za tvými zády. Ověří, jestli pohodlně zvládneš rychlou 180° otočku na své podložce.',
  },
  ads: {
    title: 'ADS / Zoom Finder (20 cílů)',
    desc: 'Před výstřelem DRŽ PRAVÉ TLAČÍTKO MYŠI (ADS / optika). Změří přestřelení v přiblížení a spočítá ideální ADS násobič i MDV %.',
  },
  fov: {
    title: 'FOV Finder — A/B/C srovnání (18 cílů)',
    desc: 'Standardizovaný mix precizních a periferních cílů pro aktuálně zvolené FOV.',
  },
};

const appState = {
  game: 'hunt',
  pov: 'fps',
  tpsSide: 'right',
  fov: 100,
  dpi: 1600,
  cm360: 38,
  yRatio: 1.0,
  mousepadCm: 45,
  scopeId: 'iron',
  zoomFactor: 1.25,
  adsMultiplier: 0.8,
  mdvPercent: 0,
  targetStyle: 'orb',
  wasdEnabled: false,
  randomizerEnabled: false,
  showLiveFlickHint: true,
  crosshair: {
    style: 'cross_dot',
    color: '#22d3ee',
    thickness: 2,
    length: 9,
    gap: 5,
    outline: true,
  },
  drill: 'hunt_peek',
  lastSession: null,
  history: [],
  fovRuns: [],
  fovCandidates: [85, 95, 103, 110],
  activeAiPreset: null,
  dismissedPresetAt: null,

  // Auto-Evaluated Internet Method Runner state
  method: {
    runner: null,
    activeStep: null,
    lastReport: null,
  },

  // Oblivity Blind Sweep state
  sweep: {
    active: false,
    queue: [],
    currentIdx: 0,
    drillType: 'flick_reset',
    results: [],
    weights: { precision: 70, speed: 55, smoothness: 65, turnComfort: 40 },
    analysis: null,
  },

  // Mouse calibration state
  calibration: {
    mode: null, // 'slow' | 'fast'
    slowCounts: null,
    fastCounts: null,
    distCm: 10,
    measuredDpi: null,
    deviationPct: null,
    accelDiffPct: null,
    pollingHz: null,
  },
};

const $ = (id) => document.getElementById(id);

const canvas = $('arenaCanvas');
const hudCanvas = $('hudCanvas');
const engine = new AimEngine3D(canvas, hudCanvas, {
  onHudUpdate: handleHudUpdate,
  onStateChange: handleEngineStateChange,
  onComplete: handleDrillComplete,
  onCalUpdate: handleCalUpdate,
  onCalFinish: handleCalFinish,
});

function showToast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove('show'), 2900);
}

// ---------- Init ----------
function init() {
  renderGameButtons();
  renderArchetypes();
  populateScopes();
  renderMethodsGrid();
  syncEngineAndUI();
  bindControls();
  bindPollingRatePad();
  loadServerState();
  setInterval(pollAiPreset, 3000);
}

function renderArchetypes() {
  const field = $('archetypeField');
  const list = $('archetypeList');
  if (!field || !list) return;
  const g = GAMES[appState.game];
  if (!g?.archetypes?.length) {
    field.style.display = 'none';
    return;
  }
  field.style.display = 'block';
  list.innerHTML = '';
  for (const a of g.archetypes) {
    const btn = document.createElement('button');
    btn.className = `arch-btn ${appState.drill === a.drill && appState.scopeId === a.scopeId ? 'active' : ''}`;
    btn.textContent = a.name;
    btn.addEventListener('click', () => {
      appState.pov = a.pov;
      appState.fov = a.fov;
      appState.scopeId = a.scopeId;
      const sc = g.scopes.find((s) => s.id === a.scopeId);
      if (sc) {
        appState.zoomFactor = sc.zoom;
        appState.adsMultiplier = Number(computeMdvMultiplier(appState.fov, appState.zoomFactor, appState.mdvPercent).toFixed(3));
      }
      appState.drill = a.drill;
      appState.wasdEnabled = Boolean(a.wasd);
      appState.targetStyle = a.targetStyle || 'humanoid';
      populateScopes();
      renderArchetypes();
      syncEngineAndUI();
      showToast(`Preset: ${a.name}`);
    });
    list.appendChild(btn);
  }
}

function renderGameButtons() {
  const grid = $('gameGrid');
  grid.innerHTML = '';
  for (const g of Object.values(GAMES)) {
    const btn = document.createElement('button');
    btn.className = `game-btn ${g.id === appState.game ? 'active' : ''}`;
    btn.innerHTML = `${g.shortName}<span>${g.defaultPov.toUpperCase()} • ${g.defaultHfov}°</span>`;
    btn.addEventListener('click', () => selectGame(g.id));
    grid.appendChild(btn);
  }
}

function selectGame(gameId) {
  const g = GAMES[gameId];
  if (!g) return;
  appState.game = gameId;
  appState.pov = g.defaultPov;
  appState.fov = Math.round(g.defaultHfov);
  appState.scopeId = g.defaultScopeId;
  const scope = g.scopes.find((s) => s.id === g.defaultScopeId) || g.scopes[0];
  appState.zoomFactor = scope ? scope.zoom : 1.25;
  appState.adsMultiplier = Number(computeMdvMultiplier(appState.fov, appState.zoomFactor, appState.mdvPercent).toFixed(3));

  if (gameId === 'hunt') {
    appState.fovCandidates = [85, 95, 100, 110];
    appState.drill = 'hunt_peek';
  } else if (gameId === 'ow2') {
    appState.fovCandidates = [85, 93, 100, 103];
    appState.drill = 'ow2_duel';
  } else if (gameId === 'rivals') {
    appState.fovCandidates = [82, 90, 98, 105];
    appState.drill = 'ow2_duel';
  } else {
    appState.fovCandidates = [85, 95, 103, 110];
    appState.drill = 'flick_reset';
  }

  renderGameButtons();
  renderArchetypes();
  populateScopes();
  syncEngineAndUI();
  renderFovFinder();
  showToast(`Profil: ${g.name} (${g.defaultPov.toUpperCase()}, FOV ${appState.fov}°)`);
}

function populateScopes() {
  const g = GAMES[appState.game] || GAMES.hunt;
  const sel = $('scopeSelect');
  sel.innerHTML = '';
  for (const s of g.scopes) {
    const opt = document.createElement('option');
    opt.value = s.id;
    opt.textContent = `${s.name} (${s.zoom}×)`;
    if (s.id === appState.scopeId) opt.selected = true;
    sel.appendChild(opt);
  }
}

function syncEngineAndUI() {
  const g = GAMES[appState.game] || GAMES.hunt;

  $('fovSlider').value = appState.fov;
  $('fovVal').textContent = `${appState.fov}°`;
  $('dpiInput').value = appState.dpi;
  $('calNominalDpi').textContent = appState.dpi;
  $('cm360Slider').value = appState.cm360;
  $('cm360Val').textContent = `${Number(appState.cm360).toFixed(1)} cm`;
  $('yRatioSlider').value = appState.yRatio;
  $('yRatioVal').textContent = `${appState.yRatio.toFixed(2)}×${Math.abs(appState.yRatio - 1) < 0.01 ? ' (1:1)' : ''}`;
  $('padInput').value = appState.mousepadCm;
  $('pad180Val').textContent = `180° = ${(appState.cm360 / 2).toFixed(1)} cm`;

  const gameSens = cm360ToGameSens(appState.cm360, appState.dpi, g.id);
  $('inGameSensVal').textContent = `${g.shortName}: ${gameSens.toFixed(3)}`;

  $('zoomVal').textContent = `${appState.zoomFactor}×`;
  $('adsMultSlider').value = appState.adsMultiplier;
  const mdvInfo = inferMdvFromMultiplier(appState.fov, appState.zoomFactor, appState.adsMultiplier);
  $('adsMultVal').textContent = `${appState.adsMultiplier.toFixed(3)}× (${mdvInfo.mdvPercent >= 0 && mdvInfo.mdvPercent < 400 ? mdvInfo.mdvPercent + '% MDV' : 'custom'})`;

  $('povLabel').textContent = appState.pov === 'tps' ? '3rd Person (TPS)' : '1st Person (FPS)';
  $('tpsSideField').style.display = appState.pov === 'tps' ? 'block' : 'none';
  $('wasdToggle').checked = appState.wasdEnabled;
  $('randToggle').checked = appState.randomizerEnabled;
  if ($('liveFlickHintToggle')) $('liveFlickHintToggle').checked = appState.showLiveFlickHint;

  // Crosshair UI sync
  $('chStyle').value = appState.crosshair.style;
  $('chColor').value = appState.crosshair.color;
  $('chLen').value = appState.crosshair.length;
  $('chLenVal').textContent = `${appState.crosshair.length} px`;
  $('chGap').value = appState.crosshair.gap;
  $('chGapVal').textContent = `${appState.crosshair.gap} px`;
  $('chThick').value = appState.crosshair.thickness;
  $('chThickVal').textContent = `${appState.crosshair.thickness} px`;
  $('chOutline').checked = appState.crosshair.outline;

  document.querySelectorAll('[data-pov]').forEach((b) => b.classList.toggle('active', b.dataset.pov === appState.pov));
  document.querySelectorAll('[data-tps-side]').forEach((b) => b.classList.toggle('active', b.dataset.tpsSide === appState.tpsSide));
  document.querySelectorAll('[data-target-style]').forEach((b) => b.classList.toggle('active', b.dataset.targetStyle === appState.targetStyle));
  document.querySelectorAll('[data-drill]').forEach((b) => b.classList.toggle('active', b.dataset.drill === appState.drill));

  // HUD
  if (!appState.sweep.active) {
    $('hudSensBadge').classList.remove('blind');
    $('hudSens').textContent = `${Number(appState.cm360).toFixed(1)} cm/360°`;
  }
  $('hudPov').textContent = appState.pov === 'tps' ? 'TPS' : 'FPS';
  $('hudFov').textContent = `${appState.fov}°`;

  const flags = [];
  if (appState.wasdEnabled) flags.push('WASD');
  if (appState.randomizerEnabled && !appState.sweep.active) flags.push('RAND ±18%');
  if (Math.abs(appState.yRatio - 1) >= 0.02) flags.push(`Y:${appState.yRatio.toFixed(2)}×`);
  const fBadge = $('hudFlagsBadge');
  if (flags.length > 0) {
    fBadge.textContent = flags.join(' • ');
    fBadge.style.display = 'inline-block';
  } else {
    fBadge.style.display = 'none';
  }

  if (engine.state === 'idle' && !appState.sweep.active) {
    const info = DRILL_INFO[appState.drill] || DRILL_INFO.flicks;
    $('overlayTitle').textContent = info.title;
    $('overlayDesc').textContent = info.desc;
  }

  engine.setConfig({
    game: appState.game,
    pov: appState.pov,
    tpsSide: appState.tpsSide,
    fov: appState.fov,
    dpi: appState.dpi,
    cm360: appState.cm360,
    yRatio: appState.yRatio,
    adsMultiplier: appState.adsMultiplier,
    zoomFactor: appState.zoomFactor,
    targetStyle: appState.targetStyle,
    wasdEnabled: appState.wasdEnabled,
    randomizerEnabled: appState.randomizerEnabled,
    showLiveFlickHint: appState.showLiveFlickHint,
    crosshair: appState.crosshair,
  });

  renderConvertersTab();
}

function bindControls() {
  // Fullscreen toggle
  $('btnFullscreen').addEventListener('click', () => {
    const wrap = $('arenaWrap');
    if (!document.fullscreenElement) {
      wrap.requestFullscreen?.().catch(() => showToast('Fullscreen nebyl povolen prohlížečem.'));
    } else {
      document.exitFullscreen?.();
    }
  });

  document.addEventListener('fullscreenchange', () => {
    $('btnFullscreen').textContent = document.fullscreenElement ? '✕ Ukončit Fullscreen' : '⛶ Celá obrazovka';
  });

  document.querySelectorAll('[data-pov]').forEach((btn) => btn.addEventListener('click', () => { appState.pov = btn.dataset.pov; syncEngineAndUI(); }));
  document.querySelectorAll('[data-tps-side]').forEach((btn) => btn.addEventListener('click', () => { appState.tpsSide = btn.dataset.tpsSide; syncEngineAndUI(); }));
  document.querySelectorAll('[data-target-style]').forEach((btn) => btn.addEventListener('click', () => { appState.targetStyle = btn.dataset.targetStyle; syncEngineAndUI(); }));

  $('wasdToggle').addEventListener('change', (e) => { appState.wasdEnabled = e.target.checked; syncEngineAndUI(); });
  $('randToggle').addEventListener('change', (e) => { appState.randomizerEnabled = e.target.checked; syncEngineAndUI(); });
  $('liveFlickHintToggle')?.addEventListener('change', (e) => { appState.showLiveFlickHint = e.target.checked; syncEngineAndUI(); });

  // Crosshair editor controls
  $('chStyle').addEventListener('change', (e) => { appState.crosshair.style = e.target.value; syncEngineAndUI(); });
  $('chColor').addEventListener('input', (e) => { appState.crosshair.color = e.target.value; syncEngineAndUI(); });
  document.querySelectorAll('[data-ch-color]').forEach((btn) => btn.addEventListener('click', () => { appState.crosshair.color = btn.dataset.chColor; syncEngineAndUI(); }));
  $('chLen').addEventListener('input', (e) => { appState.crosshair.length = Number(e.target.value); syncEngineAndUI(); });
  $('chGap').addEventListener('input', (e) => { appState.crosshair.gap = Number(e.target.value); syncEngineAndUI(); });
  $('chThick').addEventListener('input', (e) => { appState.crosshair.thickness = Number(e.target.value); syncEngineAndUI(); });
  $('chOutline').addEventListener('change', (e) => { appState.crosshair.outline = e.target.checked; syncEngineAndUI(); });

  $('fovSlider').addEventListener('input', (e) => { appState.fov = Number(e.target.value); syncEngineAndUI(); });
  document.querySelectorAll('[data-fov]').forEach((btn) => btn.addEventListener('click', () => { appState.fov = Number(btn.dataset.fov); syncEngineAndUI(); }));

  $('dpiInput').addEventListener('input', (e) => {
    const v = Number(e.target.value);
    if (v >= 100 && v <= 20000) { appState.dpi = v; syncEngineAndUI(); }
  });
  document.querySelectorAll('[data-dpi]').forEach((btn) => {
    btn.addEventListener('click', () => {
      appState.dpi = Number(btn.dataset.dpi);
      document.querySelectorAll('[data-dpi]').forEach((c) => c.classList.toggle('active', c === btn));
      syncEngineAndUI();
    });
  });

  $('cm360Slider').addEventListener('input', (e) => { appState.cm360 = Number(e.target.value); syncEngineAndUI(); });
  document.querySelectorAll('[data-cm]').forEach((btn) => btn.addEventListener('click', () => { appState.cm360 = Number(btn.dataset.cm); syncEngineAndUI(); }));

  $('yRatioSlider').addEventListener('input', (e) => { appState.yRatio = Number(e.target.value); syncEngineAndUI(); });
  document.querySelectorAll('[data-yratio]').forEach((btn) => {
    btn.addEventListener('click', () => {
      appState.yRatio = Number(btn.dataset.yratio);
      document.querySelectorAll('[data-yratio]').forEach((c) => c.classList.toggle('active', c === btn));
      syncEngineAndUI();
    });
  });

  $('padInput').addEventListener('input', (e) => {
    const v = Number(e.target.value);
    if (v >= 15 && v <= 150) { appState.mousepadCm = v; syncEngineAndUI(); renderSweepChart(); }
  });

  $('scopeSelect').addEventListener('change', (e) => {
    const g = GAMES[appState.game] || GAMES.hunt;
    const sc = g.scopes.find((s) => s.id === e.target.value);
    if (sc) {
      appState.scopeId = sc.id;
      appState.zoomFactor = sc.zoom;
      appState.adsMultiplier = Number(computeMdvMultiplier(appState.fov, appState.zoomFactor, appState.mdvPercent).toFixed(3));
      syncEngineAndUI();
    }
  });

  $('adsMultSlider').addEventListener('input', (e) => {
    appState.adsMultiplier = Number(e.target.value);
    const info = inferMdvFromMultiplier(appState.fov, appState.zoomFactor, appState.adsMultiplier);
    if (info.mdvPercent >= 0 && info.mdvPercent <= 200) appState.mdvPercent = info.mdvPercent;
    syncEngineAndUI();
  });

  document.querySelectorAll('[data-mdv]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const m = btn.dataset.mdv;
      if (m === '1to1') { appState.adsMultiplier = 1.0; appState.mdvPercent = 100; }
      else {
        appState.mdvPercent = Number(m);
        appState.adsMultiplier = Number(computeMdvMultiplier(appState.fov, appState.zoomFactor, appState.mdvPercent).toFixed(3));
      }
      syncEngineAndUI();
    });
  });

  document.querySelectorAll('[data-drill]').forEach((btn) => {
    btn.addEventListener('click', () => {
      appState.drill = btn.dataset.drill;
      syncEngineAndUI();
      if (appState.drill === 'fov') switchTab('fovfinder');
    });
  });

  $('btnStartDrill').addEventListener('click', () => engine.startDrill(appState.drill));
  $('btnResumeDrill').addEventListener('click', () => engine.resumeDrill());
  $('btnRestartDrill').addEventListener('click', () => engine.restartCurrentDrill());
  $('btnAbortDrill').addEventListener('click', () => {
    if (appState.sweep.active) cancelBlindSweep();
    else if (appState.method.runner && !appState.method.runner.finished) cancelMethodRunner();
    else engine.abortDrill();
  });
  $('btnNextSweepStep').addEventListener('click', launchCurrentSweepTier);
  $('btnNextMethodStep').addEventListener('click', launchNextMethodStep);
  $('btnCancelMethod').addEventListener('click', cancelMethodRunner);
  $('btnResetMethod').addEventListener('click', async () => {
    cancelMethodRunner();
    appState.method.lastReport = null;
    $('methodResultBox').style.display = 'none';
    $('methodLogWrap').style.display = 'none';
    await fetch('/api/method-result/clear', { method: 'POST' }).catch(() => {});
    showToast('Výsledky metody resetovány.');
  });

  $('btnResetAll').addEventListener('click', async () => {
    if (!confirm('Opravdu chceš vymazat všechny uložené testy (historii, analýzu, sweep, FOV i kalibraci) a začít od nuly?')) {
      return;
    }
    if (appState.sweep.active) cancelBlindSweep();
    else engine.abortDrill();

    appState.lastSession = null;
    appState.history = [];
    appState.fovRuns = [];
    appState.sweep.results = [];
    appState.sweep.analysis = null;
    appState.calibration = {
      mode: null,
      slowCounts: null,
      fastCounts: null,
      distCm: 10,
      measuredDpi: null,
      deviationPct: null,
      accelDiffPct: null,
      pollingHz: null,
    };

    await fetch('/api/reset-all', { method: 'POST' }).catch(() => {});

    // Reset UI panels cleanly
    $('verdictBox').className = 'verdict-box';
    $('verdictTitle').textContent = 'Zatím nebylo dokončeno žádné kolo';
    $('verdictNotes').innerHTML =
      '<li>Všechna předchozí data byla vymazána — můžeš začít čistý nový test.</li>';
    $('verdictActions').style.display = 'none';
    $('metricsGrid').innerHTML = '';
    for (const cid of ['radarCanvas', 'curveCanvas']) {
      const c = $(cid);
      if (c) {
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#070b14';
        ctx.fillRect(0, 0, c.width, c.height);
      }
    }
    $('calResultBox').innerHTML = `Zatím nekalibrováno. Zadané DPI je <strong id="calNominalDpi">${appState.dpi}</strong>.`;
    $('btnApplyCalDpi').style.display = 'none';
    $('calLiveCounts').textContent = '0 counts';

    renderLongTermCard();
    renderSweepChart();
    renderFovFinder();
    renderHistoryTab();
    renderConvertersTab();
    showToast('Všechna testovací data byla vyčištěna — můžeš zkoušet znovu od nuly!');
  });

  document.querySelectorAll('.tab-btn').forEach((btn) => btn.addEventListener('click', () => switchTab(btn.dataset.tab)));

  // Long-term profile apply
  $('btnApplyLongTerm').addEventListener('click', () => {
    const lt = computeLongTermProfile(appState.history);
    if (!lt) return;
    appState.cm360 = lt.optimalCm360;
    syncEngineAndUI();
    showToast(`Nastaveno dlouhodobé optimum: ${lt.optimalCm360} cm/360°`);
  });

  // Apply local recommendation
  $('btnApplyLocalRec').addEventListener('click', () => {
    const rec = appState.lastSession?.recommendation;
    if (!rec) return;
    if (rec.type === 'ads' && rec.recommendedAdsMultiplier) {
      appState.adsMultiplier = rec.recommendedAdsMultiplier;
      if (rec.inferredMdvPercent >= 0 && rec.inferredMdvPercent <= 200) appState.mdvPercent = rec.inferredMdvPercent;
      showToast(`Nový ADS násobič nastaven: ${appState.adsMultiplier.toFixed(3)}×`);
    } else if (rec.recommendedCm360) {
      appState.cm360 = rec.recommendedCm360;
      showToast(`Nová citlivost nastavena: ${appState.cm360.toFixed(1)} cm/360°`);
    }
    syncEngineAndUI();
  });

  $('btnRetrySameDrill').addEventListener('click', () => {
    engine.startDrill(appState.drill);
  });

  $('btnNextDrill').addEventListener('click', () => {
    const rec = appState.lastSession?.recommendation;
    if (rec?.nextDrillSuggestion && rec.severity === 'good') {
      appState.drill = rec.nextDrillSuggestion;
      syncEngineAndUI();
    }
    engine.startDrill(appState.drill);
  });

  // Oblivity Blind Sweep controls
  $('btnStartSweep').addEventListener('click', startBlindSweep);
  $('btnCancelSweep').addEventListener('click', cancelBlindSweep);
  $('btnResetSweep').addEventListener('click', async () => {
    if (appState.sweep.active) cancelBlindSweep();
    appState.sweep.results = [];
    appState.sweep.analysis = null;
    await fetch('/api/sweep/clear', { method: 'POST' }).catch(() => {});
    renderSweepChart();
    showToast('Slepý Sweep byl resetován — můžeš spustit nový.');
  });

  const weightInputs = [
    ['wPrec', 'precision', 'wPrecVal'],
    ['wSpeed', 'speed', 'wSpeedVal'],
    ['wSmooth', 'smoothness', 'wSmoothVal'],
    ['wTurn', 'turnComfort', 'wTurnVal'],
  ];
  weightInputs.forEach(([id, key, valId]) => {
    $(id).addEventListener('input', (e) => {
      appState.sweep.weights[key] = Number(e.target.value);
      $(valId).textContent = e.target.value;
      renderSweepChart();
    });
  });

  document.querySelectorAll('[data-wpreset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const p = btn.dataset.wpreset;
      const presets = {
        hunt: { precision: 95, speed: 45, smoothness: 75, turnComfort: 20 },
        ow2: { precision: 60, speed: 80, smoothness: 80, turnComfort: 75 },
        balanced: { precision: 70, speed: 55, smoothness: 65, turnComfort: 40 },
      };
      appState.sweep.weights = { ...presets[p] };
      $('wPrec').value = appState.sweep.weights.precision; $('wPrecVal').textContent = appState.sweep.weights.precision;
      $('wSpeed').value = appState.sweep.weights.speed; $('wSpeedVal').textContent = appState.sweep.weights.speed;
      $('wSmooth').value = appState.sweep.weights.smoothness; $('wSmoothVal').textContent = appState.sweep.weights.smoothness;
      $('wTurn').value = appState.sweep.weights.turnComfort; $('wTurnVal').textContent = appState.sweep.weights.turnComfort;
      document.querySelectorAll('[data-wpreset]').forEach((c) => c.classList.toggle('active', c === btn));
      renderSweepChart();
    });
  });

  // Calibration buttons
  $('btnCalSlow').addEventListener('click', () => beginRulerCalibration('slow'));
  $('btnCalFast').addEventListener('click', () => beginRulerCalibration('fast'));
  $('btnResetCalDpi').addEventListener('click', async () => {
    appState.calibration.slowCounts = null;
    appState.calibration.fastCounts = null;
    appState.calibration.measuredDpi = null;
    appState.calibration.deviationPct = null;
    appState.calibration.accelDiffPct = null;
    $('calResultBox').innerHTML = `Zatím nekalibrováno. Zadané DPI je <strong id="calNominalDpi">${appState.dpi}</strong>.`;
    $('btnApplyCalDpi').style.display = 'none';
    $('calLiveCounts').textContent = '0 counts';
    await fetch('/api/calibration/clear', { method: 'POST' }).catch(() => {});
    renderConvertersTab();
    showToast('DPI kalibrace resetována — můžeš měřit znovu.');
  });
  $('btnApplyCalDpi').addEventListener('click', () => {
    if (appState.calibration.measuredDpi) {
      appState.dpi = appState.calibration.measuredDpi;
      syncEngineAndUI();
      showToast(`Aplikováno reálné naměřené DPI: ${appState.dpi}`);
    }
  });

  // Copy chat report
  $('btnCopyReport').addEventListener('click', async () => {
    if (!appState.lastSession) {
      showToast('Nejdřív dokonči alespoň jedno testovací kolo.');
      return;
    }
    const text = buildChatReport(appState.lastSession, appState.history, appState.calibration, appState.sweep.analysis);
    try {
      await navigator.clipboard.writeText(text);
      showToast('Shrnutí zkopírováno do schránky — stačí vložit do chatu!');
    } catch {
      prompt('Zkopíruj shrnutí pro chat:', text);
    }
  });

  $('btnCopyHuntXml').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText($('huntXmlBox').textContent);
      showToast('Hunt: Showdown attributes.xml zkopírováno!');
    } catch { showToast('Zkopíruj XML ručně.'); }
  });

  $('btnCheckAiPreset').addEventListener('click', () => pollAiPreset(true));
  $('btnApplyAiPreset').addEventListener('click', applyIncomingAiPreset);
  $('btnDismissAiPreset').addEventListener('click', () => {
    if (appState.activeAiPreset) appState.dismissedPresetAt = appState.activeAiPreset.updatedAt;
    $('aiBanner').classList.remove('visible');
  });

  $('btnResetFovStudy').addEventListener('click', async () => {
    appState.fovRuns = [];
    await fetch('/api/fov-study', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reset: true }) }).catch(() => {});
    renderFovFinder();
    showToast('FOV studie resetována.');
  });

  $('btnClearHistory').addEventListener('click', async () => {
    appState.history = [];
    await fetch('/api/history/clear', { method: 'POST' }).catch(() => {});
    renderHistoryTab();
    renderLongTermCard();
    showToast('Historie vymazána.');
  });
}

function switchTab(tabName) {
  document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === tabName));
  document.querySelectorAll('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === `tab-${tabName}`));
  if (tabName === 'sweep') renderSweepChart();
}

// ---------- Oblivity Blind Sweep Flow ----------
function startBlindSweep() {
  const minCm = Math.max(14, Number($('sweepMinCm').value) || 22);
  const maxCm = Math.max(minCm + 8, Number($('sweepMaxCm').value) || 52);
  const count = Number($('sweepTiers').value) || 7;
  const drillType = $('sweepDrillType').value || 'flicks';

  const vals = [];
  for (let i = 0; i < count; i++) {
    vals.push(Number((minCm + ((maxCm - minCm) * i) / (count - 1)).toFixed(1)));
  }
  // Fisher-Yates shuffle so warm-up & fatigue bias cancels out!
  for (let i = vals.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [vals[i], vals[j]] = [vals[j], vals[i]];
  }

  appState.sweep.active = true;
  appState.sweep.queue = vals;
  appState.sweep.currentIdx = 0;
  appState.sweep.drillType = drillType;
  appState.sweep.results = [];
  appState.sweep.analysis = null;

  $('btnCancelSweep').style.display = 'inline-flex';
  launchCurrentSweepTier();
}

function launchCurrentSweepTier() {
  const sw = appState.sweep;
  if (!sw.active || sw.currentIdx >= sw.queue.length) return;
  const hiddenCm = sw.queue[sw.currentIdx];
  const label = `Slepý test ${sw.currentIdx + 1}/${sw.queue.length}`;

  $('hudSensBadge').classList.add('blind');
  $('hudSens').textContent = `??? (${label})`;
  $('btnNextSweepStep').style.display = 'none';

  const quota = sw.drillType === 'strafe_click' ? 12 : 14;
  const dur = sw.drillType === 'target_switch' ? 15 : 14;

  engine.startDrill(sw.drillType, {
    blindMode: true,
    blindCm360: hiddenCm,
    blindLabel: label,
    targetQuota: quota,
    durationSec: dur,
  });
}

function cancelBlindSweep() {
  appState.sweep.active = false;
  $('btnCancelSweep').style.display = 'none';
  $('btnNextSweepStep').style.display = 'none';
  $('hudSensBadge').classList.remove('blind');
  engine.abortDrill();
  syncEngineAndUI();
  showToast('Slepý Sweep zrušen.');
}

async function handleBlindTierFinished(summary) {
  const sw = appState.sweep;
  const testedCm = summary.blindCm360 || sw.queue[sw.currentIdx];

  sw.results.push({
    tierIndex: sw.currentIdx + 1,
    cm360: testedCm,
    drill: summary.drill,
    metrics: summary.metrics,
  });

  sw.currentIdx++;
  renderSweepChart();

  if (sw.currentIdx < sw.queue.length) {
    // Pause cleanly between blind tiers
    $('arenaOverlay').classList.remove('hidden');
    $('overlayTitle').textContent = `Slepé kolo ${sw.currentIdx}/${sw.queue.length} hotovo!`;
    $('overlayDesc').textContent = `Skóre tohoto kola: ${summary.metrics.score}/100 (citlivost zůstává skrytá, aby neovlivnila další kolo). Uvolni na vteřinu ruku a spusť další úroveň.`;
    $('btnStartDrill').style.display = 'none';
    $('btnNextSweepStep').style.display = 'inline-flex';
    $('btnNextSweepStep').textContent = `Spustit slepé kolo ${sw.currentIdx + 1}/${sw.queue.length}`;
    $('btnAbortDrill').style.display = 'inline-flex';
  } else {
    // Entire Blind Sweep Completed!
    sw.active = false;
    $('btnCancelSweep').style.display = 'none';
    $('btnNextSweepStep').style.display = 'none';
    $('hudSensBadge').classList.remove('blind');
    syncEngineAndUI();
    switchTab('sweep');
    renderSweepChart();

    const payload = {
      game: appState.game,
      pov: appState.pov,
      fov: appState.fov,
      dpi: appState.dpi,
      drillType: sw.drillType,
      weights: sw.weights,
      results: sw.results,
      analysis: sw.analysis,
    };
    await fetch('/api/sweep', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }).catch(() => {});

    showToast(`Slepý Sweep dokončen! Optimum: ${sw.analysis?.optimalCm360} cm/360°`);
  }
}

function renderSweepChart() {
  const c = $('sweepCanvas');
  if (!c) return;
  const ctx = c.getContext('2d');
  const w = c.width;
  const h = c.height;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#070b14';
  ctx.fillRect(0, 0, w, h);

  const sw = appState.sweep;
  const results = sw.results || [];
  if (results.length === 0) {
    ctx.fillStyle = '#64748b';
    ctx.font = '14px Segoe UI';
    ctx.textAlign = 'center';
    ctx.fillText('Spusť Slepý Sweep (tlačítko nahoře) — zde se vykreslí tvá křivka Výkon vs. cm/360°.', w / 2, h / 2);
    $('sweepWinnerBox').style.display = 'none';
    return;
  }

  const analysis = analyzeBlindSweep(results, sw.weights, appState.mousepadCm);
  sw.analysis = analysis;

  const padL = 46, padR = 24, padT = 24, padB = 34;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const minCm = Math.min(...results.map((r) => r.cm360)) - 2;
  const maxCm = Math.max(...results.map((r) => r.cm360)) + 2;
  const spanX = Math.max(6, maxCm - minCm);

  const mapX = (cm) => padL + ((cm - minCm) / spanX) * plotW;
  const mapY = (sc) => padT + (1 - Math.max(0, Math.min(100, sc)) / 100) * plotH;

  // Grid lines
  ctx.strokeStyle = 'rgba(148,163,184,0.14)';
  ctx.lineWidth = 1;
  ctx.font = '11px Segoe UI';
  ctx.fillStyle = '#94a3b8';
  for (const sc of [25, 50, 75, 100]) {
    const y = mapY(sc);
    ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(w - padR, y); ctx.stroke();
    ctx.textAlign = 'right';
    ctx.fillText(`${sc}`, padL - 8, y + 4);
  }

  // Sweet-spot highlight band
  if (analysis && results.length >= 2) {
    const sx1 = mapX(analysis.sweetMin);
    const sx2 = mapX(analysis.sweetMax);
    ctx.fillStyle = 'rgba(52, 211, 153, 0.13)';
    ctx.fillRect(sx1, padT, Math.max(6, sx2 - sx1), plotH);
  }

  // Smooth Gaussian curve
  if (analysis?.curve?.length > 1) {
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    analysis.curve.forEach((pt, idx) => {
      const x = mapX(pt.cm360);
      const y = mapY(pt.score);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
  }

  // Peak marker
  if (analysis && results.length >= 2) {
    const px = mapX(analysis.optimalCm360);
    const py = mapY(analysis.peakScore);
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.75)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.moveTo(px, padT); ctx.lineTo(px, h - padB); ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#fbbf24';
    ctx.beginPath(); ctx.arc(px, py, 6, 0, Math.PI * 2); ctx.fill();
    ctx.textAlign = 'center';
    ctx.font = '700 12px Segoe UI';
    ctx.fillText(`OPTIMUM: ${analysis.optimalCm360} cm/360°`, px, padT - 6);
  }

  // Tested points
  for (const pt of analysis.points) {
    const x = mapX(pt.cm360);
    const y = mapY(pt.composite);
    ctx.fillStyle = '#22d3ee';
    ctx.beginPath(); ctx.arc(x, y, 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '10px Segoe UI';
    ctx.textAlign = 'center';
    ctx.fillText(`${pt.cm360}`, x, h - 12);
  }

  // Winner summary box
  const winBox = $('sweepWinnerBox');
  if (analysis && results.length >= 2) {
    const g = GAMES[appState.game] || GAMES.hunt;
    const sens = cm360ToGameSens(analysis.optimalCm360, appState.dpi, g.id);
    winBox.style.display = 'block';
    winBox.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
        <div>
          <strong>Vítězné slepé optimum: ${analysis.optimalCm360} cm/360°</strong>
          <span style="color:#94a3b8; font-size:12px;"> (Sweet-spot zóna: ${analysis.sweetMin}–${analysis.sweetMax} cm/360°)</span>
          <p style="margin:4px 0 0; font-size:13px;">
            Pro <strong>${g.name}</strong> při ${appState.dpi} DPI odpovídá hodnotě <strong style="color:#22d3ee;">${sens.toFixed(3)}</strong>.
            Zkus hýbat posuvníky priorit výše a sleduj, jak se mění optimum pro Hunt vs. OW2/Rivals!
          </p>
        </div>
        <button class="btn btn-emerald btn-sm" id="btnApplySweepOpt">Nastavit ${analysis.optimalCm360} cm/360°</button>
      </div>
    `;
    $('btnApplySweepOpt').addEventListener('click', () => {
      appState.cm360 = analysis.optimalCm360;
      syncEngineAndUI();
      showToast(`Aplikováno slepé optimum: ${analysis.optimalCm360} cm/360°`);
    });
  }
}

// ---------- 10cm DPI Calibration & Live Polling Rate (Hz) ----------
function beginRulerCalibration(mode) {
  appState.calibration.mode = mode;
  appState.calibration.distCm = Math.max(5, Number($('calDistCm').value) || 10);
  $('arenaOverlay').classList.remove('hidden');
  $('overlayTitle').textContent =
    mode === 'slow'
      ? `Kalibrace DPI: Přejeď POMALU přesně ${appState.calibration.distCm} cm doprava`
      : `Test akcelerace: Přejeď RYCHLE přesně ${appState.calibration.distCm} cm zpět doleva`;
  $('overlayDesc').textContent = 'Až bude myš přesně na značce pravítka, klikni LEVÝM TLAČÍTKEM myši pro záznam (nebo ESC pro zrušení).';
  $('btnStartDrill').style.display = 'none';
  $('btnResumeDrill').style.display = 'none';
  $('btnAbortDrill').style.display = 'none';
  engine.startRulerCalibration();
}

function handleCalUpdate(data) {
  $('calLiveCounts').textContent = `${Math.abs(Math.round(data.countsX))} counts`;
  $('overlayTitle').textContent = `Měření: ${Math.abs(Math.round(data.countsX))} counts (${appState.calibration.distCm} cm) — klikni LMB na cíli`;
}

async function handleCalFinish(data) {
  handleEngineStateChange('idle');
  if (!data.committed || Math.abs(data.countsX) < 50) {
    showToast('Kalibrace zrušena nebo příliš krátký pohyb.');
    return;
  }

  const cal = appState.calibration;
  const absCounts = Math.abs(data.countsX);
  const inches = cal.distCm / 2.54;

  if (cal.mode === 'slow') {
    cal.slowCounts = absCounts;
    cal.measuredDpi = Math.round(absCounts / inches);
    cal.deviationPct = Number((((cal.measuredDpi - appState.dpi) / Math.max(1, appState.dpi)) * 100).toFixed(1));
  } else if (cal.mode === 'fast') {
    cal.fastCounts = absCounts;
    if (cal.slowCounts) {
      cal.accelDiffPct = Number((((cal.fastCounts - cal.slowCounts) / cal.slowCounts) * 100).toFixed(1));
    }
  }

  renderCalibrationBox();
  await fetch('/api/calibration', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(cal),
  }).catch(() => {});
}

function renderCalibrationBox() {
  const cal = appState.calibration;
  const box = $('calResultBox');
  if (!cal.measuredDpi) return;

  const devSign = cal.deviationPct > 0 ? '+' : '';
  let accelHtml = '<div style="font-size:12px; color:#94a3b8; margin-top:4px;">Tip: Spusť Krok 2 (rychlý přejezd zpět) pro ověření, že Windows nemá zapnutou akceleraci myši.</div>';
  if (cal.accelDiffPct !== null) {
    const hasAccel = Math.abs(cal.accelDiffPct) > 7;
    accelHtml = hasAccel
      ? `<div style="font-size:12px; color:#fb7185; margin-top:6px;"><strong>Pozor – detekována akcelerace myši!</strong> Rozdíl rychlý vs. pomalý přejezd je ${cal.accelDiffPct > 0 ? '+' : ''}${cal.accelDiffPct} %. Vypni ve Windows <em>„Zvýšit přesnost ukazatele“</em>.</div>`
      : `<div style="font-size:12px; color:#34d399; margin-top:6px;"><strong>Bez akcelerace (Raw 1:1 OK)!</strong> Odchylka rychlý vs. pomalý přejezd jen ${cal.accelDiffPct > 0 ? '+' : ''}${cal.accelDiffPct} %.</div>`;
  }

  box.innerHTML = `
    <div>Naměřené reálné DPI: <strong style="font-size:18px; color:#22d3ee;">${cal.measuredDpi} DPI</strong> (odchylka <strong>${devSign}${cal.deviationPct}%</strong> oproti ${appState.dpi} DPI)</div>
    <div style="font-size:12px; color:#cbd5e1; margin-top:2px;">Zaznamenáno ${Math.round(cal.slowCounts)} counts na ${cal.distCm} cm.</div>
    ${accelHtml}
  `;
  $('btnApplyCalDpi').style.display = 'inline-flex';
}

function bindPollingRatePad() {
  const pad = $('pollPad');
  let timestamps = [];
  let peakHz = 0;

  const reset = () => {
    timestamps = [];
    peakHz = 0;
    $('pollHzVal').textContent = '0 Hz';
    $('pollAvgHz').textContent = '-';
    $('pollPeakHz').textContent = '-';
    $('pollIntervalMs').textContent = '-';
    $('pollSubVal').textContent = 'Kruž myší uvnitř tohoto pole…';
  };

  $('btnResetPoll').addEventListener('click', reset);

  pad.addEventListener('pointermove', (e) => {
    const events = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [e];
    const now = performance.now();
    for (const ev of events) {
      timestamps.push(ev.timeStamp || now);
    }
    // Keep last 1000ms of timestamps
    const cutoff = (timestamps[timestamps.length - 1] || now) - 1000;
    while (timestamps.length > 0 && timestamps[0] < cutoff) timestamps.shift();

    if (timestamps.length >= 12) {
      const spanMs = timestamps[timestamps.length - 1] - timestamps[0];
      if (spanMs > 80) {
        const hz = Math.round(((timestamps.length - 1) / spanMs) * 1000);
        if (hz > peakHz && hz <= 8500) peakHz = hz;
        const avgMs = spanMs / (timestamps.length - 1);

        $('pollHzVal').textContent = `${hz} Hz`;
        $('pollAvgHz').textContent = `${hz} Hz`;
        $('pollPeakHz').textContent = `${peakHz} Hz`;
        $('pollIntervalMs').textContent = `${avgMs.toFixed(2)} ms`;
        appState.calibration.pollingHz = peakHz;

        let status = 'Výborný herní polling rate (1000+ Hz)';
        if (peakHz < 200) status = 'Pozor: jen ~125 Hz (kancelářský režim – přepni v SW myši na 1000 Hz!)';
        else if (peakHz < 650) status = 'Solidních ~500 Hz (pro FPS lepší 1000 Hz)';
        $('pollSubVal').textContent = status;
      }
    }
  });
}

// ---------- Engine Callbacks ----------
const _hudCache = {};
function setHudText(id, val) {
  if (_hudCache[id] === val) return;
  _hudCache[id] = val;
  $(id).textContent = val;
}

function handleHudUpdate(hud) {
  if (hud.drill === 'tracking' || hud.drill === 'target_switch' || hud.drill === 'gridshot_6') {
    setHudText(
      'hudProgress',
      hud.drill === 'target_switch' || hud.drill === 'gridshot_6'
        ? `Zásahy: ${hud.targetsCleared} • Zbývá ${hud.remainingSec.toFixed(1)} s`
        : `Zbývá: ${hud.remainingSec.toFixed(1)} s`
    );
  } else {
    setHudText('hudProgress', `Cíle: ${hud.targetsCleared} / ${hud.targetQuota}`);
  }
  setHudText('hudFov', `${hud.currentHfov.toFixed(0)}°`);
  setHudText('hudYaw', `${Math.round(hud.yawDeg)}°`);
  if (hud.fps > 0) {
    setHudText('hudFpsBadge', `${hud.fps} FPS (${hud.renderMs.toFixed(1)} ms)`);
  }

  if (hud.blindMode) {
    $('hudSensBadge').classList.add('blind');
    setHudText('hudSens', `??? (${hud.blindLabel})`);
  } else {
    $('hudSensBadge').classList.remove('blind');
    setHudText('hudSens', `${hud.effectiveCm360.toFixed(1)} cm/360°`);
  }

  const adsText = hud.isADS
    ? `ADS ${appState.zoomFactor}× (${appState.adsMultiplier.toFixed(2)}×)`
    : 'Hipfire';
  if (_hudCache.ads !== adsText) {
    _hudCache.ads = adsText;
    const adsBadge = $('hudAdsBadge');
    adsBadge.textContent = adsText;
    adsBadge.classList.toggle('ads-active', hud.isADS);
  }
}

function handleEngineStateChange(state) {
  const overlay = $('arenaOverlay');
  if (state === 'running') {
    overlay.classList.add('hidden');
  } else if (state === 'paused') {
    overlay.classList.remove('hidden');
    $('overlayTitle').textContent = 'Test pozastaven';
    $('overlayDesc').textContent = 'Můžeš pokračovat, restartovat kolo od začátku (klávesa R), nebo ukončit.';
    $('btnStartDrill').style.display = 'none';
    $('btnNextSweepStep').style.display = 'none';
    $('btnNextMethodStep').style.display = 'none';
    $('btnResumeDrill').style.display = 'inline-flex';
    $('btnRestartDrill').style.display = 'inline-flex';
    $('btnAbortDrill').style.display = 'inline-flex';
  } else if (!appState.sweep.active && !(appState.method.runner && !appState.method.runner.finished)) {
    overlay.classList.remove('hidden');
    const info = DRILL_INFO[appState.drill] || DRILL_INFO.flick_reset;
    $('overlayTitle').textContent = info.title;
    $('overlayDesc').textContent = info.desc;
    $('btnStartDrill').style.display = 'inline-flex';
    $('btnNextSweepStep').style.display = 'none';
    $('btnNextMethodStep').style.display = 'none';
    $('btnResumeDrill').style.display = 'none';
    $('btnRestartDrill').style.display = 'none';
    $('btnAbortDrill').style.display = 'none';
  }
}

async function handleDrillComplete(summary) {
  if (summary.blindMode && appState.method.runner && !appState.method.runner.finished) {
    await handleMethodStepFinished(summary);
    return;
  }
  if (summary.blindMode && appState.sweep.active) {
    await handleBlindTierFinished(summary);
    return;
  }

  const fullSession = {
    ...summary,
    config: {
      game: appState.game,
      pov: appState.pov,
      tpsSide: appState.tpsSide,
      fov: appState.fov,
      dpi: appState.dpi,
      cm360: appState.cm360,
      yRatio: appState.yRatio,
      mousepadCm: appState.mousepadCm,
      scopeId: appState.scopeId,
      zoomFactor: appState.zoomFactor,
      adsMultiplier: appState.adsMultiplier,
      wasdEnabled: appState.wasdEnabled,
      randomizerEnabled: appState.randomizerEnabled,
    },
  };

  fullSession.recommendation = analyzeSession(fullSession, appState.history);
  appState.lastSession = fullSession;

  try {
    const res = await fetch('/api/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(fullSession),
    });
    if (res.ok) showToast('Kolo dokončeno a uloženo pro AI analýzu!');
  } catch {
    showToast('Kolo dokončeno (offline režim).');
  }

  if (summary.drill === 'fov') {
    const run = {
      fov: appState.fov,
      game: appState.game,
      pov: appState.pov,
      cm360: appState.cm360,
      metrics: summary.metrics,
      comfortRating: 3,
    };
    appState.fovRuns = appState.fovRuns.filter((r) => r.fov !== run.fov);
    appState.fovRuns.push(run);
    appState.fovRuns.sort((a, b) => a.fov - b.fov);
    await fetch('/api/fov-study', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ run }) }).catch(() => {});
    renderFovFinder();
    switchTab('fovfinder');
  } else {
    switchTab('analysis');
  }

  await loadHistory();
  renderLongTermCard();
  renderAnalysisTab(fullSession);
}

// ---------- Server Sync & AI Bridge ----------
async function loadServerState() {
  try {
    const hRes = await fetch('/api/health');
    if (hRes.ok) {
      $('bridgeDot').classList.remove('warn');
      $('bridgeText').textContent = 'Antigravity AI Most: Aktivní';
    }
  } catch {
    $('bridgeDot').classList.add('warn');
    $('bridgeText').textContent = 'Antigravity AI Most: Offline';
  }

  await loadHistory();
  renderLongTermCard();

  try {
    const lRes = await fetch('/api/latest');
    const data = await lRes.json();
    if (data.latest) {
      appState.lastSession = data.latest;
      renderAnalysisTab(data.latest);
    }
  } catch {}

  try {
    const sRes = await fetch('/api/sweep');
    const sData = await sRes.json();
    if (sData.sweep?.results?.length) {
      appState.sweep.results = sData.sweep.results;
      if (sData.sweep.weights) appState.sweep.weights = sData.sweep.weights;
      renderSweepChart();
    }
  } catch {}

  try {
    const cRes = await fetch('/api/calibration');
    const cData = await cRes.json();
    if (cData.calibration?.measuredDpi) {
      appState.calibration = { ...appState.calibration, ...cData.calibration };
      renderCalibrationBox();
    }
  } catch {}

  try {
    const fRes = await fetch('/api/fov-study');
    const fData = await fRes.json();
    if (fData.runs) appState.fovRuns = fData.runs;
  } catch {}
  renderFovFinder();

  try {
    const mRes = await fetch('/api/method-result');
    const mData = await mRes.json();
    if (mData.methodResult) {
      appState.method.lastReport = mData.methodResult;
      renderMethodReport(mData.methodResult);
    }
  } catch {}

  await pollAiPreset(false);
}

async function loadHistory() {
  try {
    const res = await fetch('/api/history');
    const data = await res.json();
    appState.history = data.history || [];
    renderHistoryTab();
  } catch {}
}

async function pollAiPreset(manual = false) {
  if (!manual && engine.state === 'running') return; // Never interrupt active aiming loop!
  try {
    const res = await fetch('/api/ai-preset');
    const data = await res.json();
    const preset = data.preset;
    if (!preset) {
      if (manual) showToast('Zatím není připravený žádný nový AI preset. Napiš mi v chatu „vyhodnoť to“!');
      return;
    }
    appState.activeAiPreset = preset;
    const isFresh = !preset.applied && preset.updatedAt !== appState.dismissedPresetAt;
    if (isFresh || manual) {
      $('aiBannerTitle').textContent = preset.title || 'Nové nastavení připravené od AI (Antigravity)!';
      $('aiBannerMsg').textContent = preset.message || 'AI analyzovalo tvou telemetrii a připravilo další kolo.';
      const parts = [];
      if (preset.game && GAMES[preset.game]) parts.push(`Hra: ${GAMES[preset.game].shortName}`);
      if (preset.pov) parts.push(`POV: ${preset.pov.toUpperCase()}`);
      if (preset.cm360) parts.push(`Sens: ${preset.cm360} cm/360°`);
      if (preset.yRatio) parts.push(`Osa Y: ${preset.yRatio}×`);
      if (preset.dpi) parts.push(`DPI: ${preset.dpi}`);
      if (preset.fov) parts.push(`FOV: ${preset.fov}°`);
      if (preset.adsMultiplier) parts.push(`ADS×: ${preset.adsMultiplier}`);
      if (preset.drill) parts.push(`Test: ${preset.drill}`);
      $('aiBannerSpecs').textContent = parts.join('  •  ');
      $('aiBanner').classList.add('visible');
      if (manual) showToast('Načten aktuální AI návrh!');
    }
  } catch {
    if (manual) showToast('Nelze kontaktovat lokální server.');
  }
}

async function applyIncomingAiPreset() {
  const p = appState.activeAiPreset;
  if (!p) return;
  if (p.game && GAMES[p.game]) { appState.game = p.game; renderGameButtons(); populateScopes(); }
  if (p.pov) appState.pov = p.pov;
  if (p.fov) appState.fov = Number(p.fov);
  if (p.dpi) appState.dpi = Number(p.dpi);
  if (p.cm360) appState.cm360 = Number(p.cm360);
  if (p.yRatio) appState.yRatio = Number(p.yRatio);
  if (p.zoomFactor) appState.zoomFactor = Number(p.zoomFactor);
  if (p.adsMultiplier) appState.adsMultiplier = Number(p.adsMultiplier);
  if (p.wasdEnabled !== undefined) appState.wasdEnabled = Boolean(p.wasdEnabled);
  if (p.drill && DRILL_INFO[p.drill]) appState.drill = p.drill;

  syncEngineAndUI();
  $('aiBanner').classList.remove('visible');
  await fetch('/api/ai-preset/ack', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).catch(() => {});
  showToast('AI nastavení aplikováno! Můžeš spustit další kolo.');
}

// ---------- Render Tabs ----------
function renderLongTermCard() {
  const lt = computeLongTermProfile(appState.history);
  const card = $('longTermCard');
  if (!lt) { card.style.display = 'none'; return; }
  card.style.display = 'flex';
  $('ltOptimalCm').textContent = lt.optimalCm360.toFixed(1);
  $('ltMeta').textContent = ` (${lt.sessionsCount} kol • ${lt.drillsCount} typů drillů • prům. skóre ${lt.avgScore})`;
  $('ltConfPct').textContent = `${lt.confidencePct}%`;
  $('ltConfBar').style.width = `${lt.confidencePct}%`;
}

function renderAnalysisTab(session) {
  const { metrics: m, recommendation: rec, drill } = session;
  const box = $('verdictBox');
  box.className = `verdict-box ${rec?.severity || ''}`;
  $('verdictTitle').textContent = rec?.verdict || 'Výsledky kola';
  $('verdictNotes').innerHTML = (rec?.notes || []).map((n) => `<li>${n}</li>`).join('');

  const actions = $('verdictActions');
  actions.style.display = 'flex';
  const applyBtn = $('btnApplyLocalRec');
  if (rec?.type === 'ads') {
    applyBtn.textContent = `Nastavit ADS ${rec.recommendedAdsMultiplier.toFixed(3)}×`;
    applyBtn.style.display = Math.abs(rec.recommendedAdsMultiplier - rec.currentAdsMultiplier) >= 0.005 ? 'inline-flex' : 'none';
  } else if (rec?.recommendedCm360) {
    applyBtn.textContent = `Nastavit ${rec.recommendedCm360.toFixed(1)} cm/360° (${rec.deltaCm > 0 ? '+' : ''}${rec.deltaCm} cm)`;
    applyBtn.style.display = Math.abs(rec.deltaCm) >= 0.2 ? 'inline-flex' : 'none';
  } else {
    applyBtn.style.display = 'none';
  }

  const grid = $('metricsGrid');
  if (drill === 'tracking' || drill === 'target_switch') {
    const tiles = [
      tile('Čas na cíli', `${m.timeOnTargetPct}%`, `Skóre ${m.score}/100`, '#34d399'),
      tile('Chyba X / Y', `${m.avgAbsErrXDeg || 0}° / ${m.avgAbsErrYDeg || 0}°`, `celkem ${m.avgErrorDeg}°`, '#38bdf8'),
      tile('Třes (Jitter)', `${m.jitterIndex}`, `${m.zeroCrossingsPerSec}/s překmitů`, m.jitterIndex > 2.4 ? '#fb7185' : '#34d399'),
      tile('Lag / Lead', `${m.lagBiasDeg > 0 ? '+' : ''}${m.lagBiasDeg}°`, m.lagBiasDeg < -0.7 ? 'zaostáváš' : 'držíš tempo', m.lagBiasDeg < -0.8 ? '#fbbf24' : '#34d399'),
    ];
    if (drill === 'target_switch') {
      tiles.unshift(tile('Eliminace', `${m.kills || 0}`, `prům. ${m.avgSwitchTtkMs || 0} ms/cíl`, '#fbbf24'));
    }
    grid.innerHTML = tiles.join('');
  } else {
    const tiles = [
      tile('Přesnost', `${m.accuracyPct}%`, `${m.hitShots}/${m.totalShots} ran`, '#34d399'),
      tile('Přestřelení', `${m.overshootRatePct}%`, `prům. +${m.avgOvershootDeg}°`, m.overshootRatePct > 40 ? '#fb7185' : '#e2e8f0'),
      tile('Nedostřelení', `${m.undershootRatePct}%`, `prům. -${m.avgUndershootDeg}°`, m.undershootRatePct > 40 ? '#fbbf24' : '#e2e8f0'),
      tile('Stabilita stopu', `${m.stoppingStability ?? '-'}`, `přímost dráhy ${m.pathStraightnessPct ?? '-'}%`, '#22d3ee'),
      tile('Prvotní flick', `${m.initialFlickAccPct ?? '-'}%`, `mikrokorekce ${m.avgMicroCorrections}`, '#38bdf8'),
      tile('Chyba X / Y', `${m.avgAbsErrXDeg || 0}° / ${m.avgAbsErrYDeg || 0}°`, `TTK ${m.avgTtkMs} ms`, '#c084fc'),
      tile('Skóre kola', `${m.score}/100`, `${session.config.cm360} cm/360°`, '#fbbf24'),
    ];
    if (drill === 'gridshot_6') {
      tiles.unshift(tile('Rychlost', `${m.targetsPerSec || 0}/s`, `${m.targetsHit} zásahů`, '#fbbf24'));
    }
    grid.innerHTML = tiles.join('');
  }

  drawRadarChart(session);
  drawCurveChart(session);
}

function tile(label, number, sub, color) {
  return `<div class="metric-tile"><div class="label">${label}</div><div class="number" style="color:${color}">${number}</div><div class="sub">${sub}</div></div>`;
}

function drawRadarChart(session) {
  const c = $('radarCanvas');
  const ctx = c.getContext('2d');
  const w = c.width, h = c.height, cx = w / 2, cy = h / 2, maxR = Math.min(cx, cy) - 18, maxDeg = 6;

  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#070b14';
  ctx.fillRect(0, 0, w, h);

  for (const deg of [1.5, 3, 6]) {
    const r = (deg / maxDeg) * maxR;
    ctx.strokeStyle = deg === 1.5 ? 'rgba(52, 211, 153, 0.35)' : 'rgba(148, 163, 184, 0.2)';
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
  ctx.beginPath();
  ctx.moveTo(cx - maxR, cy); ctx.lineTo(cx + maxR, cy);
  ctx.moveTo(cx, cy - maxR); ctx.lineTo(cx, cy + maxR);
  ctx.stroke();

  ctx.fillStyle = '#94a3b8';
  ctx.font = '10px Segoe UI';
  ctx.textAlign = 'center';
  ctx.fillText('← Nedostřelení | Přestřelení →', cx, h - 5);

  if (session.drill === 'tracking' || session.drill === 'target_switch') {
    for (const p of (session.samplesPreview || [])) {
      const px = cx + Math.max(-1, Math.min(1, p.errYawDeg / maxDeg)) * maxR;
      const py = cy - Math.max(-1, Math.min(1, p.errPitchDeg / maxDeg)) * maxR;
      ctx.fillStyle = p.onTarget ? 'rgba(52, 211, 153, 0.7)' : 'rgba(251, 113, 133, 0.7)';
      ctx.beginPath(); ctx.arc(px, py, 3, 0, Math.PI * 2); ctx.fill();
    }
    return;
  }

  for (const s of (session.shots || [])) {
    const px = cx + Math.max(-1, Math.min(1, (s.clickAlongDeg || 0) / maxDeg)) * maxR;
    const py = cy - Math.max(-1, Math.min(1, (s.clickCrossDeg || 0) / maxDeg)) * maxR;
    ctx.fillStyle = s.isHit ? (s.isHeadshot ? '#fbbf24' : '#34d399') : '#fb7185';
    ctx.beginPath(); ctx.arc(px, py, s.isHit ? 3.5 : 4, 0, Math.PI * 2); ctx.fill();
  }
}

function drawCurveChart(session) {
  const c = $('curveCanvas');
  const ctx = c.getContext('2d');
  const w = c.width, h = c.height;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#070b14';
  ctx.fillRect(0, 0, w, h);

  const padL = 36, padR = 14, padT = 16, padB = 22;
  const plotW = w - padL - padR, plotH = h - padT - padB;

  if (session.drill === 'tracking' || session.drill === 'target_switch') {
    $('curveChartTitle').textContent = 'Průběh trackingu (0° = přesně na cíli, výkyvy = třes / lag)';
    const pts = session.samplesPreview || [];
    const zeroY = padT + plotH * 0.5;
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.45)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.moveTo(padL, zeroY); ctx.lineTo(w - padR, zeroY); ctx.stroke();
    ctx.setLineDash([]);

    if (pts.length > 1) {
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      pts.forEach((p, idx) => {
        const x = padL + (idx / (pts.length - 1)) * plotW;
        const y = zeroY - Math.max(-1, Math.min(1, p.signedLeadLagDeg / 8)) * (plotH * 0.45);
        if (idx === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      });
      ctx.stroke();
    }
    return;
  }

  $('curveChartTitle').textContent = 'Trajektorie posledních 8 flicků (čára nad 0° = přestřelení)';
  const zeroY = padT + plotH * 0.32;
  ctx.strokeStyle = 'rgba(52, 211, 153, 0.55)';
  ctx.setLineDash([4, 4]);
  ctx.beginPath(); ctx.moveTo(padL, zeroY); ctx.lineTo(w - padR, zeroY); ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = '#94a3b8'; ctx.font = '10px Segoe UI';
  ctx.fillText('+5°', 6, padT + 8);
  ctx.fillText('0°', 12, zeroY + 3);
  ctx.fillText('-25°', 4, h - padB);

  const mapY = (sp) => (sp >= 0 ? zeroY - Math.min(1, sp / 8) * (plotH * 0.28) : zeroY + Math.min(1, Math.abs(sp) / 30) * (plotH * 0.64));
  (session.attempts || []).slice(-8).forEach((att) => {
    const path = att.pathPreview || [];
    if (path.length < 2) return;
    ctx.strokeStyle = att.classification === 'overshoot' ? 'rgba(251, 113, 133, 0.85)' : att.classification === 'undershoot' ? 'rgba(251, 191, 36, 0.85)' : 'rgba(52, 211, 153, 0.85)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    path.forEach((p, idx) => {
      const x = padL + (idx / (path.length - 1)) * plotW;
      const y = mapY(p.signedPast);
      if (idx === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();
  });
}

function renderConvertersTab() {
  const adv = analyzeDpiAndPad(appState.cm360, appState.dpi, appState.fov, appState.mousepadCm, window.screen?.width || 1920);
  const calNote = appState.calibration.measuredDpi
    ? ` • <strong>Kalibrované reálné DPI:</strong> ${appState.calibration.measuredDpi} DPI (${appState.calibration.pollingHz || '-'} Hz)`
    : '';
  $('dpiAdvisorBox').innerHTML = `
    <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:10px; margin-bottom:6px;">
      <div><strong>Styl míření:</strong> ${adv.aimStyle}${calNote}</div>
      <div><strong>Doporučené DPI:</strong> <span style="color:#22d3ee; font-weight:800;">${adv.recommendedDpi} DPI</span> (${adv.degPerCount.toFixed(4)}°/count)</div>
    </div>
    <p style="margin:4px 0; font-size:13px;">${adv.dpiReason}</p>
    <p style="margin:4px 0 0; font-size:13px; color:${adv.padStatus === 'warn' ? '#fbbf24' : '#cbd5e1'};">${adv.padNote}</p>
  `;

  $('tblCurDpi').textContent = appState.dpi;
  $('tblRecDpi').textContent = adv.recommendedDpi;

  const tbody = $('converterTableBody');
  tbody.innerHTML = '';
  const hasCustomY = Math.abs(appState.yRatio - 1) >= 0.02;

  for (const g of Object.values(GAMES)) {
    const curSens = cm360ToGameSens(appState.cm360, appState.dpi, g.id);
    const curSensY = curSens * appState.yRatio;
    const recSens = cm360ToGameSens(appState.cm360, adv.recommendedDpi, g.id);
    let adsNote = '';
    if (g.id === 'ow2') {
      const wPct = computeOw2RelativeZoom(103, 2.47, appState.mdvPercent);
      const aPct = computeOw2RelativeZoom(103, 1.81, appState.mdvPercent);
      adsNote = `Widow/Ana: ${wPct.toFixed(2)}% • Ashe: ${aPct.toFixed(2)}%`;
    } else if (g.id === 'hunt') {
      const iron = curSens * computeMdvMultiplier(appState.fov, 1.25, appState.mdvPercent);
      const deadeye = curSens * computeMdvMultiplier(appState.fov, 2.5, appState.mdvPercent);
      adsNote = `ADS: ${iron.toFixed(3)} • Deadeye: ${deadeye.toFixed(3)}`;
    } else if (g.id === 'rivals') {
      const bw = computeMdvMultiplier(90, 2.5, appState.mdvPercent);
      adsNote = `TPS přes rameno • Scope: ${bw.toFixed(2)}×`;
    } else {
      const sc = g.scopes[0];
      const m = sc ? computeMdvMultiplier(g.defaultHfov, sc.zoom, appState.mdvPercent) : 1;
      adsNote = sc ? `${sc.relativeLabel || sc.name}: ${m.toFixed(2)}×` : '-';
    }

    const sensDisplay = hasCustomY
      ? `H: ${curSens.toFixed(3)} / V: ${curSensY.toFixed(3)}`
      : curSens.toFixed(3);

    const tr = document.createElement('tr');
    if (g.id === appState.game) tr.style.background = 'rgba(56, 189, 248, 0.08)';
    tr.innerHTML = `
      <td><strong>${g.name}</strong></td>
      <td>${g.defaultPov.toUpperCase()} • ${g.defaultHfov}°</td>
      <td class="num">${sensDisplay}</td>
      <td class="num" style="color:#34d399;">${recSens.toFixed(3)}</td>
      <td style="font-size:12px; color:#cbd5e1;">${adsNote}</td>
    `;
    tbody.appendChild(tr);
  }

  const huntXml = computeHuntXml(appState.cm360, appState.dpi, appState.fov, appState.mdvPercent);
  $('huntMdvSpan').textContent = `${appState.mdvPercent}% MDV`;
  $('huntXmlBox').textContent = huntXml.xmlText;
}

function renderFovFinder() {
  const grid = $('fovStepsGrid');
  grid.innerHTML = '';
  const analysis = analyzeFovStudy(appState.fovRuns, appState.cm360);
  const winnerFov = analysis?.winner?.fov;

  for (const fov of appState.fovCandidates) {
    const run = appState.fovRuns.find((r) => r.fov === fov);
    const card = document.createElement('div');
    card.className = `fov-card ${run ? 'done' : ''} ${winnerFov === fov && appState.fovRuns.length >= 2 ? 'winner' : ''}`;
    const starsHtml = run
      ? `<div class="stars">${[1, 2, 3, 4, 5].map((n) => `<button class="star-btn ${n <= (run.comfortRating || 3) ? 'lit' : ''}" data-fov-star="${fov}" data-rating="${n}">★</button>`).join('')}</div>`
      : '';
    card.innerHTML = `
      <div style="font-size:20px; font-weight:800; color:${winnerFov === fov && appState.fovRuns.length >= 2 ? '#fbbf24' : '#22d3ee'};">${fov}° FOV</div>
      ${
        run
          ? `<div style="font-size:12px; margin-top:4px;">Skóre: <strong>${run.metrics.score}</strong> • Přesnost: <strong>${run.metrics.accuracyPct}%</strong></div>
             <div style="font-size:11px; color:#94a3b8;">TTK ${run.metrics.avgTtkMs} ms • Over ${run.metrics.overshootRatePct}%</div>${starsHtml}`
          : `<div style="font-size:12px; color:#94a3b8; margin:8px 0;">Zatím neotestováno</div>`
      }
      <button class="btn btn-ghost btn-sm" style="margin-top:8px; width:100%;" data-run-fov="${fov}">
        ${run ? 'Otestovat znovu' : `Otestovat ${fov}°`}
      </button>
    `;
    grid.appendChild(card);
  }

  grid.querySelectorAll('[data-run-fov]').forEach((btn) => {
    btn.addEventListener('click', () => {
      appState.fov = Number(btn.dataset.runFov);
      appState.drill = 'fov';
      syncEngineAndUI();
      engine.startDrill('fov', { targetQuota: 18 });
    });
  });

  grid.querySelectorAll('[data-fov-star]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const fov = Number(btn.dataset.fovStar);
      const run = appState.fovRuns.find((r) => r.fov === fov);
      if (run) {
        run.comfortRating = Number(btn.dataset.rating);
        await fetch('/api/fov-study', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ run }) }).catch(() => {});
        renderFovFinder();
      }
    });
  });

  const winBox = $('fovWinnerBox');
  if (analysis && appState.fovRuns.length >= 2) {
    winBox.style.display = 'block';
    winBox.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
        <div>
          <strong>Vítězné FOV: ${analysis.winner.fov}° (kompozitní skóre ${analysis.winner.composite})</strong>
          <p style="margin:4px 0 0; font-size:13px;">${analysis.feelNote}</p>
        </div>
        <button class="btn btn-emerald btn-sm" id="btnApplyWinnerFov">Použít ${analysis.winner.fov}° FOV</button>
      </div>
    `;
    $('btnApplyWinnerFov').addEventListener('click', () => {
      appState.fov = analysis.winner.fov;
      syncEngineAndUI();
      showToast(`Nastaveno vítězné FOV: ${appState.fov}°`);
    });
  } else {
    winBox.style.display = 'none';
  }
}

function renderHistoryTab() {
  $('historyCount').textContent = appState.history.length;
  const tbody = $('historyTableBody');
  tbody.innerHTML = '';

  const list = [...appState.history].reverse();
  if (list.length === 0) {
    tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; color:#94a3b8; padding:18px;">Zatím žádná uložená kola.</td></tr>';
    return;
  }

  list.forEach((item, idx) => {
    const m = item.metrics || {};
    const metricText =
      item.drill === 'tracking' || item.drill === 'target_switch'
        ? `Na cíli ${m.timeOnTargetPct ?? 0}% • Jitter ${m.jitterIndex ?? 0}${m.kills ? ` • ${m.kills} killů` : ''}`
        : `Přesnost ${m.accuracyPct ?? 0}% • Over ${m.overshootRatePct ?? 0}% • Under ${m.undershootRatePct ?? 0}% • ${m.avgTtkMs ?? 0} ms`;

    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${list.length - idx}</td>
      <td><strong>${item.drill}</strong></td>
      <td>${GAMES[item.game]?.shortName || item.game} • ${(item.pov || 'fps').toUpperCase()} • ${item.fov}°</td>
      <td class="num">${Number(item.cm360).toFixed(1)} cm</td>
      <td>${Number(item.adsMultiplier || 1).toFixed(2)}×</td>
      <td style="font-size:12px;">${metricText}</td>
      <td class="num" style="color:#fbbf24;">${m.score ?? '-'}</td>
      <td><button class="btn btn-ghost btn-sm" data-restore-idx="${idx}">Načíst</button></td>
    `;
    tr.querySelector('[data-restore-idx]').addEventListener('click', () => {
      if (item.game && GAMES[item.game]) appState.game = item.game;
      if (item.pov) appState.pov = item.pov;
      if (item.fov) appState.fov = item.fov;
      if (item.cm360) appState.cm360 = item.cm360;
      if (item.dpi) appState.dpi = item.dpi;
      if (item.adsMultiplier) appState.adsMultiplier = item.adsMultiplier;
      renderGameButtons();
      populateScopes();
      syncEngineAndUI();
      showToast(`Obnoveno nastavení z kola #${list.length - idx}`);
    });
    tbody.appendChild(tr);
  });
}

// ---------- Auto-Evaluated Internet Sensitivity Methods UI & Runner ----------
function renderMethodsGrid() {
  const grid = $('methodsGrid');
  if (!grid) return;
  grid.innerHTML = '';

  const activeId = appState.method.runner && !appState.method.runner.finished ? appState.method.runner.methodId : null;

  for (const m of Object.values(METHODS_CATALOG)) {
    const card = document.createElement('div');
    card.className = `method-card ${m.featured ? 'featured' : ''} ${activeId === m.id ? 'active' : ''}`;
    card.innerHTML = `
      <div>
        <h4>${m.name}</h4>
        <span class="m-badge">${m.badge}</span>
        <p style="margin-top:7px;">${m.description}</p>
      </div>
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-top:4px;">
        <span style="font-size:11px; color:#94a3b8;">${m.author}</span>
        <button class="btn ${m.featured ? 'btn-emerald' : 'btn-purple'} btn-sm" data-start-method="${m.id}">Spustit</button>
      </div>
    `;
    grid.appendChild(card);
  }

  // Shortcut card for Method 5: Oblivity Blind Sweep
  const obCard = document.createElement('div');
  obCard.className = 'method-card';
  obCard.innerHTML = `
    <div>
      <h4>Oblivity Slepý Sweep (Spektrum + Křivka)</h4>
      <span class="m-badge">~3.5 min • Nulové placebo</span>
      <p style="margin-top:7px;">Náhodně promíchá 5–9 skrytých citlivostí v celém spektru, proloží Gaussovu křivku Výkon vs. cm/360° a umožní živě měnit váhy priorit (Hunt vs. OW2/Rivals).</p>
    </div>
    <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-top:4px;">
      <span style="font-size:11px; color:#64748b;">Oblivity Steam Methodology</span>
      <button class="btn btn-amber btn-sm" id="btnJumpToSweep">Otevřít Sweep</button>
    </div>
  `;
  grid.appendChild(obCard);

  grid.querySelectorAll('[data-start-method]').forEach((btn) => {
    btn.addEventListener('click', () => startInternetMethod(btn.dataset.startMethod));
  });
  $('btnJumpToSweep')?.addEventListener('click', () => switchTab('sweep'));
}

function startInternetMethod(methodId) {
  if (appState.sweep.active) cancelBlindSweep();
  const meta = METHODS_CATALOG[methodId];
  // Automatically switch to the target game's authentic POV / FOV / Scope for Game Master Finders!
  if (meta?.forceGame && GAMES[meta.forceGame]) {
    selectGame(meta.forceGame);
  }
  if (meta?.forcePov) {
    appState.pov = meta.forcePov;
    syncEngineAndUI();
  }

  const runner = new MethodRunner(methodId, {
    cm360: appState.cm360,
    baseCm360: appState.cm360,
    mousepadCm: appState.mousepadCm,
    dpi: appState.dpi,
  });
  appState.method.runner = runner;
  appState.method.activeStep = null;
  $('btnCancelMethod').style.display = 'inline-flex';
  renderMethodsGrid();
  launchNextMethodStep();
}

function launchNextMethodStep() {
  const runner = appState.method.runner;
  if (!runner || runner.finished) return;
  const step = runner.getNextStep();
  if (!step) return;
  appState.method.activeStep = step;

  $('hudSensBadge').classList.add('blind');
  $('hudSens').textContent = `??? (${step.label})`;
  $('btnNextMethodStep').style.display = 'none';

  engine.startDrill(step.drill, {
    blindMode: true,
    blindCm360: step.blindCm360,
    blindLabel: `${step.stepNum}/${step.totalSteps}`,
    targetQuota: step.quota,
    durationSec: step.durationSec,
  });
}

function cancelMethodRunner() {
  if (appState.method.runner) {
    appState.method.runner = null;
    appState.method.activeStep = null;
  }
  $('btnCancelMethod').style.display = 'none';
  $('btnNextMethodStep').style.display = 'none';
  $('hudSensBadge').classList.remove('blind');
  engine.abortDrill();
  renderMethodsGrid();
  syncEngineAndUI();
}

async function handleMethodStepFinished(summary) {
  const runner = appState.method.runner;
  const step = appState.method.activeStep;
  if (!runner || !step) return;

  const { roundSummary } = runner.recordStepResult(step, summary.metrics);
  renderMethodProgressTable(runner);

  if (!runner.finished) {
    const nextStep = runner.getNextStep();
    $('arenaOverlay').classList.remove('hidden');
    $('overlayTitle').textContent = `${step.label} — hotovo!`;
    $('overlayDesc').textContent = `${roundSummary} Další krok (${nextStep.stepNum}/${nextStep.totalSteps}): ${nextStep.instruction}`;
    $('btnStartDrill').style.display = 'none';
    $('btnNextSweepStep').style.display = 'none';
    $('btnResumeDrill').style.display = 'none';
    $('btnRestartDrill').style.display = 'none';
    $('btnNextMethodStep').style.display = 'inline-flex';
    $('btnNextMethodStep').textContent = `Spustit krok ${nextStep.stepNum}/${nextStep.totalSteps}: ${nextStep.label}`;
    $('btnAbortDrill').style.display = 'inline-flex';
    return;
  }

  // Entire internet method completed!
  const report = runner.finalReport;
  appState.method.lastReport = report;
  $('btnCancelMethod').style.display = 'none';
  $('btnNextMethodStep').style.display = 'none';
  $('hudSensBadge').classList.remove('blind');
  renderMethodsGrid();
  syncEngineAndUI();
  renderMethodReport(report);
  switchTab('methods');

  await fetch('/api/method-result', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...report,
      game: appState.game,
      pov: appState.pov,
      fov: appState.fov,
      dpi: appState.dpi,
    }),
  }).catch(() => {});

  showToast(`Metoda dokončena! Nalezené optimum: ${report.optimalCm360} cm/360°`);
}

function renderMethodProgressTable(runner) {
  const wrap = $('methodLogWrap');
  const thead = $('methodTableHead');
  const tbody = $('methodTableBody');
  if (!wrap || !thead || !tbody) return;

  if (runner.methodId === 'hunt_master' || runner.methodId === 'ow2_master' || runner.methodId === 'rivals_master') {
    if (!runner.masterResults?.length) return;
    wrap.style.display = 'block';
    thead.innerHTML = '<tr><th>Fáze</th><th>Drill</th><th>cm/360°</th><th>Přesnost</th><th>Over / Under</th><th>Přímost</th><th>TTK</th><th>Skóre</th></tr>';
    tbody.innerHTML = runner.masterResults
      .map(
        (r) =>
          `<tr><td><strong>${r.phase}</strong></td><td>${r.drill}</td><td class="num">${r.cm360} cm</td><td>${r.accuracyPct}%</td><td>${r.overshootPct}% / ${r.undershootPct}%</td><td>${r.straightnessPct}%</td><td>${r.ttkMs} ms</td><td class="num" style="color:#fbbf24;">${r.score}</td></tr>`
      )
      .join('');
    return;
  }

  if (runner.methodId === 'psa_fast' || runner.methodId === 'psa_full') {
    if (!runner.psaHistory.length) return;
    wrap.style.display = 'block';
    thead.innerHTML = '<tr><th>Kolo</th><th>Základ</th><th>Nižší (A/B)</th><th>Vyšší (A/B)</th><th>Vítěz → Nový základ</th></tr>';
    tbody.innerHTML = runner.psaHistory
      .map(
        (r) =>
          `<tr><td>#${r.round}</td><td>${r.oldBaseCm} cm</td><td>${r.lowCm} cm (${r.lowScore})</td><td>${r.highCm} cm (${r.highScore})</td><td class="num">${r.newBaseCm} cm</td></tr>`
      )
      .join('');
  } else if (runner.methodId === 'tenz_flick') {
    if (!runner.tenzHistory.length) return;
    wrap.style.display = 'block';
    thead.innerHTML = '<tr><th>Cyklus</th><th>Test cm/360°</th><th>Micro Over/Under</th><th>Wide Over/Under</th><th>Skóre</th><th>Další cm/360°</th></tr>';
    tbody.innerHTML = runner.tenzHistory
      .map(
        (r) =>
          `<tr><td>#${r.cycle}</td><td class="num">${r.cm360} cm</td><td>${r.microOver}% / ${r.microUnder}%</td><td>${r.wideOver}% / ${r.wideUnder}%</td><td>${r.pairScore}</td><td class="num">${r.nextCm} cm</td></tr>`
      )
      .join('');
  } else if (runner.methodId === 'viscose_range') {
    if (!runner.viscoseResults.length) return;
    wrap.style.display = 'block';
    thead.innerHTML = '<tr><th>Zóna</th><th>cm/360°</th><th>Přesnost</th><th>Přímost dráhy</th><th>Stabilita stopu</th><th>TTK</th><th>Skóre</th></tr>';
    tbody.innerHTML = runner.viscoseResults
      .map(
        (r) =>
          `<tr><td><strong>${r.zoneName}</strong></td><td class="num">${r.cm360} cm</td><td>${r.accuracyPct}%</td><td>${r.straightnessPct}%</td><td>${r.stoppingStability}/100</td><td>${r.ttkMs} ms</td><td class="num" style="color:#fbbf24;">${r.score}</td></tr>`
      )
      .join('');
  } else if (runner.methodId === 'struth_smooth') {
    const rows = [...runner.struthTrackResults, ...runner.struthFlickResults];
    if (!rows.length) return;
    wrap.style.display = 'block';
    thead.innerHTML = '<tr><th>Fáze</th><th>cm/360°</th><th>Metrika</th><th>Skóre</th></tr>';
    tbody.innerHTML = rows
      .map(
        (r) =>
          `<tr><td>${r.phase}</td><td class="num">${r.cm360} cm</td><td>${
            r.phase === 'Tracking'
              ? `Na cíli ${r.timeOnTargetPct}% • Třes ${r.jitterIndex}`
              : `Přesnost ${r.accuracyPct}% • Over ${r.overshootPct}% • ${r.ttkMs} ms`
          }</td><td class="num" style="color:#fbbf24;">${r.score}</td></tr>`
      )
      .join('');
  }
}

function renderMethodReport(report) {
  const box = $('methodResultBox');
  if (!box || !report) return;
  const huntS = cm360ToGameSens(report.optimalCm360, appState.dpi, 'hunt');
  const ow2S = cm360ToGameSens(report.optimalCm360, appState.dpi, 'ow2');
  const mrS = cm360ToGameSens(report.optimalCm360, appState.dpi, 'rivals');

  box.style.display = 'block';
  box.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
      <div style="max-width:740px;">
        <div style="font-size:11px; text-transform:uppercase; color:#c084fc; font-weight:700;">${report.methodName} — Auto-AI Výsledek</div>
        <strong style="font-size:17px; color:#34d399;">${report.headline}</strong>
        <p style="margin:5px 0; font-size:13px;">${report.summary}</p>
        <div style="font-size:12px; color:#7dd3fc; font-weight:700; margin-top:4px;">
          Při ${appState.dpi} DPI → Hunt 1896: ${huntS.toFixed(3)} • Overwatch 2: ${ow2S.toFixed(3)} • Marvel Rivals: ${mrS.toFixed(3)}
        </div>
      </div>
      <div style="display:flex; flex-direction:column; gap:6px;">
        <button class="btn btn-emerald btn-sm" id="btnApplyMethodOpt">Nastavit ${report.optimalCm360} cm/360°</button>
        <button class="btn btn-ghost btn-sm" id="btnApplyMethodFast">Rychlejší konec (${report.rangeMinCm} cm – OW2/MR)</button>
        <button class="btn btn-ghost btn-sm" id="btnApplyMethodSlow">Přesnější konec (${report.rangeMaxCm} cm – Hunt)</button>
      </div>
    </div>
  `;
  $('btnApplyMethodOpt').addEventListener('click', () => {
    appState.cm360 = report.optimalCm360;
    syncEngineAndUI();
    showToast(`Aplikováno optimum metody: ${report.optimalCm360} cm/360°`);
  });
  $('btnApplyMethodFast').addEventListener('click', () => {
    appState.cm360 = report.rangeMinCm;
    syncEngineAndUI();
    showToast(`Nastaven rychlejší konec rozsahu: ${report.rangeMinCm} cm/360°`);
  });
  $('btnApplyMethodSlow').addEventListener('click', () => {
    appState.cm360 = report.rangeMaxCm;
    syncEngineAndUI();
    showToast(`Nastaven přesnější konec rozsahu: ${report.rangeMaxCm} cm/360°`);
  });
}

init();
