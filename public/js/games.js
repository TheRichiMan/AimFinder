// Game profiles, exact yaw constants, FOV/MDV zoom math, DPI advisor, and converters

export const GAMES = {
  hunt: {
    id: 'hunt',
    name: 'Hunt: Showdown 1896',
    shortName: 'Hunt 1896',
    yaw: 0.03,
    defaultPov: 'fps',
    defaultHfov: 100,
    minFov: 85,
    maxFov: 110,
    defaultCm360: 38,
    notes: 'CryEngine. Doporučeno nastavit přesné hodnoty v attributes.xml (slider ve hře zaokrouhluje na 0.01).',
    scopes: [
      { id: 'shoulder', name: 'Shoulder Aim (Bok)', zoom: 1.15, xmlKey: 'HipMouseSensitivity' },
      { id: 'iron', name: 'Iron Sights (ADS)', zoom: 1.25, xmlKey: 'IronSightsMouseSensitivity' },
      { id: 'deadeye', name: 'Deadeye (Krátká optika)', zoom: 2.5, xmlKey: 'ShortScopeMouseSensitivity' },
      { id: 'marksman', name: 'Marksman (Střední optika)', zoom: 4.0, xmlKey: 'MediumScopeMouseSensitivity' },
      { id: 'sniper', name: 'Sniper (Dlouhá optika)', zoom: 6.5, xmlKey: 'LongScopeMouseSensitivity' },
    ],
    defaultScopeId: 'iron',
    featured: true,
    archetypes: [
      { id: 'hunt_iron', name: 'Rifle Iron Sights (Mosin / Krag)', scopeId: 'iron', pov: 'fps', fov: 100, drill: 'hunt_peek', wasd: true, targetStyle: 'humanoid' },
      { id: 'hunt_deadeye', name: 'Deadeye / Marksman Sniper', scopeId: 'deadeye', pov: 'fps', fov: 95, drill: 'ads', wasd: false, targetStyle: 'humanoid' },
      { id: 'hunt_cqb', name: 'Shotgun / CQB Compound', scopeId: 'shoulder', pov: 'fps', fov: 105, drill: 'flank_flick', wasd: true, targetStyle: 'humanoid' },
    ],
  },
  ow2: {
    id: 'ow2',
    name: 'Overwatch 2',
    shortName: 'OW2',
    yaw: 0.0066,
    defaultPov: 'fps',
    defaultHfov: 103,
    minFov: 80,
    maxFov: 103,
    defaultCm360: 32,
    notes: 'Rychlý pohyb a vertikální souboje. Většina hráčů používá 103° FOV a 26–40 cm/360°.',
    scopes: [
      { id: 'ashe', name: 'Ashe ADS (VFOV 40°)', zoom: 1.81, relativeLabel: 'Relative Aim Sensitivity (Ashe)' },
      { id: 'widow', name: 'Widowmaker / Ana (VFOV 30°)', zoom: 2.47, relativeLabel: 'Relative Aim Sensitivity (Widow/Ana)' },
    ],
    defaultScopeId: 'widow',
    featured: true,
    archetypes: [
      { id: 'ow2_hitscan', name: 'Hitscan Flicks (Cassidy / Ashe / Widow)', scopeId: 'ashe', pov: 'fps', fov: 103, drill: 'ow2_duel', wasd: true, targetStyle: 'humanoid' },
      { id: 'ow2_flank', name: 'Flanker / Dive (Tracer / Genji / Sojourn)', scopeId: 'ashe', pov: 'fps', fov: 103, drill: 'flank_flick', wasd: true, targetStyle: 'humanoid' },
      { id: 'ow2_antiair', name: 'Anti-Air & Track (Soldier vs Pharah/Echo)', scopeId: 'widow', pov: 'fps', fov: 103, drill: 'aerial', wasd: true, targetStyle: 'orb' },
    ],
  },
  rivals: {
    id: 'rivals',
    name: 'Marvel Rivals',
    shortName: 'Marvel Rivals',
    yaw: 0.0175,
    defaultPov: 'tps',
    defaultHfov: 90,
    minFov: 80,
    maxFov: 105,
    defaultCm360: 30,
    notes: '3rd Person přes pravé rameno (paralaxa zblízka!). Yaw 0.0175°/count (OW2 × 0.377).',
    scopes: [
      { id: 'hawkeye', name: 'Hawkeye / Přiblížení (1.5×)', zoom: 1.5, relativeLabel: 'Scoped Sensitivity' },
      { id: 'widow_mr', name: 'Black Widow Scope (2.5×)', zoom: 2.5, relativeLabel: 'Black Widow Zoom Sens' },
    ],
    defaultScopeId: 'widow_mr',
    featured: true,
    archetypes: [
      { id: 'mr_hitscan', name: 'TPS Hitscan (Hela / Hawkeye / Widow)', scopeId: 'hawkeye', pov: 'tps', fov: 90, drill: 'ow2_duel', wasd: true, targetStyle: 'humanoid' },
      { id: 'mr_dive', name: 'Dive / Flank TPS (Star-Lord / Psylocke)', scopeId: 'hawkeye', pov: 'tps', fov: 90, drill: 'flank_flick', wasd: true, targetStyle: 'humanoid' },
      { id: 'mr_switch', name: 'Teamfight Switch (Punisher / Bucky)', scopeId: 'widow_mr', pov: 'tps', fov: 90, drill: 'target_switch', wasd: true, targetStyle: 'orb' },
    ],
  },
  apex: {
    id: 'apex',
    name: 'Apex Legends',
    shortName: 'Apex',
    yaw: 0.022,
    defaultPov: 'fps',
    defaultHfov: 110,
    minFov: 70,
    maxFov: 110,
    defaultCm360: 34,
    notes: 'Silný důraz na plynulý tracking a blízké přestřelky. FOV obvykle 104–110°.',
    scopes: [
      { id: 'hcog1x', name: '1× HCOG / Iron', zoom: 1.28, relativeLabel: 'ADS 1× Multiplier' },
      { id: 'bruiser2x', name: '2× Bruiser', zoom: 2.0, relativeLabel: 'ADS 2× Multiplier' },
      { id: 'ranger3x', name: '3× HCOG Ranger', zoom: 3.0, relativeLabel: 'ADS 3× Multiplier' },
    ],
    defaultScopeId: 'hcog1x',
  },
  cs2: {
    id: 'cs2',
    name: 'Counter-Strike 2',
    shortName: 'CS2',
    yaw: 0.022,
    defaultPov: 'fps',
    defaultHfov: 106.26,
    minFov: 90,
    maxFov: 106.26,
    defaultCm360: 44,
    notes: 'Taktická přesnost a mikro-korekce hlavy. Obvykle pomalejší sens (38–55 cm/360°).',
    scopes: [
      { id: 'awp1', name: 'AWP / Scout 1. zoom (40°)', zoom: 2.25, relativeLabel: 'zoom_sensitivity_ratio' },
    ],
    defaultScopeId: 'awp1',
  },
  valorant: {
    id: 'valorant',
    name: 'Valorant',
    shortName: 'Valorant',
    yaw: 0.07,
    defaultPov: 'fps',
    defaultHfov: 103,
    minFov: 103,
    maxFov: 103,
    defaultCm360: 45,
    notes: 'Fixní HFOV 103°. Precizní držení úhlů a micro-flicky (obvykle 38–58 cm/360°).',
    scopes: [
      { id: 'rifle_ads', name: 'Vandal / Phantom ADS (1.25×)', zoom: 1.25, relativeLabel: 'Scoped Sensitivity Multiplier' },
      { id: 'op1', name: 'Operator 2.5×', zoom: 2.5, relativeLabel: 'Scoped Sensitivity Multiplier' },
    ],
    defaultScopeId: 'rifle_ads',
  },
};

export function degToRad(deg) {
  return (deg * Math.PI) / 180;
}

export function radToDeg(rad) {
  return (rad * 180) / Math.PI;
}

export function hfovToVfov(hfovDeg, aspect = 16 / 9) {
  const halfH = degToRad(hfovDeg / 2);
  return radToDeg(2 * Math.atan(Math.tan(halfH) / aspect));
}

export function vfovToHfov(vfovDeg, aspect = 16 / 9) {
  const halfV = degToRad(vfovDeg / 2);
  return radToDeg(2 * Math.atan(Math.tan(halfV) * aspect));
}

export function degPerCount(cm360, dpi) {
  const inches360 = cm360 / 2.54;
  const counts360 = inches360 * dpi;
  return 360 / Math.max(1, counts360);
}

export function cm360ToGameSens(cm360, dpi, gameId) {
  const game = GAMES[gameId];
  if (!game) return 0;
  return 914.4 / (cm360 * dpi * game.yaw);
}

export function gameSensToCm360(sens, dpi, gameId) {
  const game = GAMES[gameId];
  if (!game || sens <= 0 || dpi <= 0) return 35;
  return 914.4 / (sens * dpi * game.yaw);
}

export function zoomedHfov(baseHfovDeg, zoomFactor) {
  const halfBase = degToRad(baseHfovDeg / 2);
  return radToDeg(2 * Math.atan(Math.tan(halfBase) / Math.max(1, zoomFactor)));
}

/**
 * Monitor Distance Vertical (MDV) ADS sensitivity multiplier relative to Hipfire angular speed.
 * mdvPercent = 0 => Focal Length Scaling (0% MDV, best for tracking / micro-adjustments: 1 / zoomFactor)
 * mdvPercent = 100 => 100% Vertical edge match
 * mdvPercent = 133 => 133% (CS / CoD classic)
 */
export function computeMdvMultiplier(baseHfovDeg, zoomFactor, mdvPercent = 0, aspect = 16 / 9) {
  if (zoomFactor <= 1.001) return 1.0;
  const vBase = degToRad(hfovToVfov(baseHfovDeg, aspect));
  const hZoom = zoomedHfov(baseHfovDeg, zoomFactor);
  const vZoom = degToRad(hfovToVfov(hZoom, aspect));

  const tanBase = Math.tan(vBase / 2);
  const tanZoom = Math.tan(vZoom / 2);

  if (mdvPercent <= 0.5) {
    // Limit as c -> 0 is tanZoom / tanBase == 1 / zoomFactor
    return tanZoom / tanBase;
  }
  const c = mdvPercent / 100;
  return Math.atan(c * tanZoom) / Math.atan(c * tanBase);
}

/**
 * Inverse-solve approximate MDV % from a tested ADS multiplier.
 */
export function inferMdvFromMultiplier(baseHfovDeg, zoomFactor, adsMultiplier, aspect = 16 / 9) {
  if (zoomFactor <= 1.001) return { mdvPercent: 0, label: '1:1 (bez zoomu)' };
  const m0 = computeMdvMultiplier(baseHfovDeg, zoomFactor, 0, aspect);
  const m100 = computeMdvMultiplier(baseHfovDeg, zoomFactor, 100, aspect);
  const m177 = computeMdvMultiplier(baseHfovDeg, zoomFactor, 177.8, aspect);

  if (adsMultiplier <= m0 * 0.96) {
    return { mdvPercent: -1, label: 'Pomalejší než 0% MDV (extra stabilní / sniper)' };
  }
  if (adsMultiplier >= 0.97) {
    return { mdvPercent: 999, label: '1:1 cm/360° (bez zpomalení při zoomu)' };
  }

  // Binary search MDV % in [0, 300]
  let lo = 0;
  let hi = 300;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    const val = computeMdvMultiplier(baseHfovDeg, zoomFactor, mid, aspect);
    if (val < adsMultiplier) lo = mid;
    else hi = mid;
  }
  const mdv = Math.round((lo + hi) / 2);
  let label = `~${mdv}% MDV`;
  if (mdv <= 10) label = '0% MDV (Focal Length – perfektní pro mikro-tracking)';
  else if (mdv <= 65) label = `~${mdv}% MDV (vyvážené pro flicky i tracking)`;
  else if (mdv <= 115) label = `~${mdv}% MDV (klasické 100% match pro střední flicky)`;
  else if (mdv <= 150) label = `~${mdv}% MDV (133% CoD/CS styl pro svižné zoom flicky)`;
  else label = `~${mdv}% MDV (rychlé ADS pro agresivní přestřelky)`;

  return { mdvPercent: mdv, label, m0, m100, m177 };
}

/**
 * Compute Hunt: Showdown attributes.xml values from base cm/360 and chosen MDV %
 */
export function computeHuntXml(cm360, dpi, baseHfov, mdvPercent = 0) {
  const baseSens = cm360ToGameSens(cm360, dpi, 'hunt');
  const scopeEntries = GAMES.hunt.scopes.map((s) => {
    const mult = computeMdvMultiplier(baseHfov, s.zoom, mdvPercent);
    const val = baseSens * mult;
    return {
      ...s,
      multiplier: mult,
      value: val,
    };
  });

  const xmlLines = [
    `<Attr name="MouseSensitivity" value="${baseSens.toFixed(6)}" />`,
    ...scopeEntries.map(
      (s) => `<Attr name="${s.xmlKey}" value="${s.value.toFixed(6)}" />`
    ),
  ];

  return {
    baseSens,
    scopeEntries,
    xmlText: xmlLines.join('\n'),
  };
}

/**
 * Compute OW2 relative zoom percentage (0-100 scale) for Widow/Ana or Ashe
 */
export function computeOw2RelativeZoom(baseHfov, zoomFactor, mdvPercent = 0) {
  const mult = computeMdvMultiplier(baseHfov, zoomFactor, mdvPercent);
  return Math.min(100, Math.max(1, mult * 100));
}

/**
 * Compute how changing FOV alters perceived focal-length sensitivity.
 */
export function fovPerceivedFactor(fromHfov, toHfov) {
  return Math.tan(degToRad(fromHfov / 2)) / Math.tan(degToRad(toHfov / 2));
}

/**
 * DPI & Mousepad Advisor
 */
export function analyzeDpiAndPad(cm360, currentDpi, hfovDeg, mousepadWidthCm = 45, screenWidthPx = 1920) {
  const dpc = degPerCount(cm360, currentDpi);
  const degPerPx = hfovDeg / Math.max(1280, screenWidthPx);
  const pixelSkipRatio = dpc / degPerPx; // > 1.0 means jumping more than 1 pixel per mouse count!
  const cm180 = cm360 / 2;
  const padUsagePct = (cm180 / Math.max(15, mousepadWidthCm)) * 100;

  let recommendedDpi = 1600;
  let dpiReason = '';

  if (currentDpi < 800) {
    recommendedDpi = 1600;
    dpiReason = `Tvé současné ${currentDpi} DPI má vyšší latenci pohybu myši a při nižším FOV hrozí „pixel skipping“ (${dpc.toFixed(3)}°/count). Přechod na 1600 DPI sníží zpoždění snímače a vyhladí mikropohyby (citlivost ve hře se jen úměrně sníží, cm/360° zůstane stejné).`;
  } else if (currentDpi === 800) {
    if (pixelSkipRatio > 0.7) {
      recommendedDpi = 1600;
      dpiReason = `800 DPI je solidní klasika, ale u tvé citlivosti (${cm360.toFixed(1)} cm/360°) už se blížíš prahu pixel-skippingu. 1600 DPI ti dá o ~2 ms rychlejší odezvu senzoru a hladší mikro-korekce.`;
    } else {
      recommendedDpi = 1600;
      dpiReason = `800 DPI funguje bez pixel-skippingu (dobrý standard). Pokud chceš maximální hladkost pro tracking v OW2 / Marvel Rivals, moderní optické myši fungují nejlépe na 1600 DPI.`;
    }
  } else if (currentDpi <= 1600) {
    recommendedDpi = 1600;
    dpiReason = `${currentDpi} DPI je ideální sweet-spot — nízká latence senzoru, nulový pixel skipping (${dpc.toFixed(4)}°/count) a stále pohodlné ovládání ve Windows.`;
  } else if (currentDpi <= 3200) {
    recommendedDpi = 1600;
    dpiReason = `${currentDpi} DPI je velmi přesné a bez pixel-skippingu. Dej si jen pozor v Hunt: Showdown a OW2, aby tvá in-game hodnota neklesla pod rozlišení slideru (pro jednodušší nastavování doporučuji 1600 DPI).`;
  } else {
    recommendedDpi = 1600;
    dpiReason = `${currentDpi} DPI je zbytečně vysoké — některé hry (včetně Hunt/OW2) pak vyžadují extrémně nízké desetinné hodnoty a může růst šum senzoru. Sniž na 1600 DPI.`;
  }

  let padStatus = 'ok';
  let padNote = `180° otočka zabere ${cm180.toFixed(1)} cm (${Math.round(padUsagePct)} % šířky tvé ${mousepadWidthCm}cm podložky) — ideální rezerva bez nutnosti přenášet myš.`;
  if (padUsagePct > 85) {
    padStatus = 'warn';
    padNote = `Pozor: 180° otočka vyžaduje ${cm180.toFixed(1)} cm (${Math.round(padUsagePct)} % tvé ${mousepadWidthCm}cm podložky). V rychlých hrách (OW2, Marvel Rivals) budeš muset myš zvedat — zvaž rychlejší sens pod ${(mousepadWidthCm * 1.45).toFixed(0)} cm/360° nebo větší podložku.`;
  } else if (padUsagePct < 25) {
    padStatus = 'fast';
    padNote = `Velmi rychlá sens (${cm180.toFixed(1)} cm na 180° = jen ${Math.round(padUsagePct)} % podložky). Využíváš hlavně zápěstí; pro Hunt: Showdown a přesné hlavy bývá stabilnější pomalejší sens.`;
  }

  let aimStyle = 'Hybrid (zápěstí + předloktí)';
  if (cm360 < 24) aimStyle = 'Čisté zápěstí (High Sens)';
  else if (cm360 < 34) aimStyle = 'Zápěstí + lehké předloktí (Medium-Fast)';
  else if (cm360 < 48) aimStyle = 'Vyvážený Hybrid (předloktí na flicky, zápěstí na mikro)';
  else aimStyle = 'Celá paže / Arm Aim (Low Sens – max přesnost)';

  return {
    currentDpi,
    recommendedDpi,
    degPerCount: dpc,
    pixelSkipRatio,
    hasPixelSkipRisk: pixelSkipRatio > 0.85,
    cm180,
    padUsagePct,
    padStatus,
    padNote,
    dpiReason,
    aimStyle,
  };
}
