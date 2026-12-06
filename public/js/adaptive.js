// Local Hybrid AI Engine:
// 1. Adaptive Sensitivity Solver (PSA + overshoot/undershoot/jitter/lag + X/Y axis diagnosis)
// 2. ADS / Zoom Multiplier Solver (maps back to MDV %)
// 3. Oblivity-style Blind Multi-Sens Sweep Analyzer (Gaussian curve fit + custom priority weights)
// 4. Aimlabs-style Long-Term Passive Aggregator (weighted multi-session estimate + Confidence %)
// 5. FOV Finder Comparator & Antigravity Chat Report Formatter

import {
  GAMES,
  cm360ToGameSens,
  computeMdvMultiplier,
  fovPerceivedFactor,
  inferMdvFromMultiplier,
} from './games.js';

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function appendXYNote(notes, m, config) {
  const ex = m.avgAbsErrXDeg || 0;
  const ey = m.avgAbsErrYDeg || 0;
  if (ex > 0.15 && ey > 0.15) {
    const ratio = ey / ex;
    if (ratio > 1.38) {
      notes.push(
        `Osa Y vs. X: Vertikální chyba (${ey.toFixed(2)}°) je výrazně vyšší než horizontální (${ex.toFixed(2)}°). Zkus snížit poměr osy Y (např. na ${Math.max(0.75, (config.yRatio || 1) - 0.1).toFixed(2)}×) — klíčové pro hlavy a létající cíle.`
      );
    } else if (ratio < 0.58 && (config.yRatio || 1) < 0.95) {
      notes.push(
        `Osa Y vs. X: Vertikálně jsi mnohem stabilnější než horizontálně (${ey.toFixed(2)}° vs ${ex.toFixed(2)}°) — poměr osy Y můžeš klidně vrátit blíže k 1.0×.`
      );
    }
  }
}

export function analyzeSession(session, history = []) {
  const { drill, config, metrics } = session;
  const recentSameDrill = history.filter((h) => h.drill === drill).slice(-6);
  const roundNum = recentSameDrill.length + 1;
  const damping = Math.max(0.55, 1 - (roundNum - 1) * 0.1);

  if (drill === 'ads') return analyzeAdsSession(config, metrics, damping);
  if (drill === 'tracking' || drill === 'target_switch') {
    return analyzeTrackingSession(config, metrics, damping, drill);
  }
  if (drill === 'turn180') return analyze180Session(config, metrics, damping);
  return analyzeFlickSession(config, metrics, damping);
}

function analyzeFlickSession(config, m, damping) {
  const curCm = config.cm360;
  const over = m.overshootRatePct || 0;
  const under = m.undershootRatePct || 0;
  const balance = over - under;
  const alongBias = m.avgAlongBiasDeg || 0;

  let pctChange = 0;
  let verdict = 'Vyvážená citlivost (Blízko optima)';
  let severity = 'good';
  const notes = [];

  const combinedSignal =
    balance * 0.75 +
    alongBias * 10 +
    ((m.avgOvershootDeg || 0) - (m.avgUndershootDeg || 0)) * 5;

  if (combinedSignal > 12) {
    pctChange = clamp((combinedSignal / 100) * 0.28 * damping, 0.05, 0.22);
    verdict = 'Citlivost je moc RYCHLÁ (přestřeluješ)';
    severity = 'slow_down';
    notes.push(
      `Přestřelil jsi v ${over.toFixed(0)} % cílů (průměrně o +${(m.avgOvershootDeg || 0).toFixed(1)}°) oproti ${under.toFixed(0)} % nedostřelení.`
    );
    if ((m.avgMicroCorrections || 0) > 1.3) {
      notes.push(`Vyšší mikrokorekce (${m.avgMicroCorrections.toFixed(1)}/cíl) ukazují, že kurzor po rychlém flicku „plave“ za cílem.`);
    }
  } else if (combinedSignal < -12) {
    pctChange = -clamp((Math.abs(combinedSignal) / 100) * 0.26 * damping, 0.05, 0.20);
    verdict = 'Citlivost je moc POMALÁ (nedostřeluješ)';
    severity = 'speed_up';
    notes.push(
      `Zastavuješ před cílem v ${under.toFixed(0)} % pokusů (průměrně o -${(m.avgUndershootDeg || 0).toFixed(1)}°) a musíš cíl dotahovat druhým pohybem.`
    );
    if ((m.avgTtkMs || 0) > 780) {
      notes.push(`Průměrný čas do zásahu (${m.avgTtkMs} ms) půjde zrychlit mírným zrychlením citlivosti.`);
    }
  } else {
    if ((m.avgMicroCorrections || 0) > 1.6 && m.accuracyPct < 78) {
      pctChange = 0.05 * damping;
      verdict = 'Téměř ideální — zkus o chlup stabilnější (pomalejší)';
      severity = 'tune';
      notes.push(`Přestřelení (${over.toFixed(0)} %) a nedostřelení (${under.toFixed(0)} %) jsou vyrovnané, mírné zpomalení sníží mikrokorekce.`);
    } else {
      verdict = 'Skvělá zóna! Citlivost ti sedí';
      severity = 'good';
      notes.push(`Výborná rovnováha: ${m.cleanRatePct.toFixed(0)} % čistých flicků, přesnost ${m.accuracyPct.toFixed(0)} %, TTK ${m.avgTtkMs} ms.`);
    }
  }

  if (m.buckets?.micro && m.buckets?.wide) {
    if (m.buckets.micro.overshootPct >= 50 && m.buckets.wide.undershootPct >= 40) {
      notes.push(
        `Krátké micro-flicky přestřeluješ (${m.buckets.micro.overshootPct}%), ale u širokých nedostřeluješ (${m.buckets.wide.undershootPct}%). Zkus u širokých pohybů víc zapojit předloktí.`
      );
    }
  }

  appendXYNote(notes, m, config);

  const recommendedCm360 = Number(clamp(curCm * (1 + pctChange), 14, 78).toFixed(1));
  return {
    type: 'sensitivity',
    severity,
    verdict,
    currentCm360: curCm,
    recommendedCm360,
    deltaCm: Number((recommendedCm360 - curCm).toFixed(1)),
    pctChange: Math.round(pctChange * 100),
    notes,
    nextDrillSuggestion: severity === 'good' ? 'tracking' : 'flicks',
  };
}

function analyzeTrackingSession(config, m, damping, drill = 'tracking') {
  const curCm = config.cm360;
  const jitter = m.jitterIndex || 0;
  const lag = m.lagBiasDeg || 0;
  const tot = m.timeOnTargetPct || 0;
  const isSwitch = drill === 'target_switch';

  let pctChange = 0;
  let verdict = isSwitch ? 'Plynulý Target Switching' : 'Plynulý tracking';
  let severity = 'good';
  const notes = [];

  if (jitter > 2.4 && lag > -0.6) {
    pctChange = clamp(0.08 + (jitter - 2.4) * 0.05, 0.06, 0.18) * damping;
    verdict = 'Kurzor je roztřesený (citlivost je moc RYCHLÁ)';
    severity = 'slow_down';
    notes.push(`Vysoký index třesu (${jitter}, ${m.zeroCrossingsPerSec}/s překmitů). Mírné zpomalení vyhladí vedení cíle.`);
  } else if (lag < -0.95 && jitter < 2.1) {
    pctChange = -clamp(0.06 + Math.abs(lag + 0.95) * 0.06, 0.06, 0.17) * damping;
    verdict = 'Zaostáváš za cílem (citlivost je moc POMALÁ)';
    severity = 'speed_up';
    notes.push(`Průměrné zpoždění za cílem je ${Math.abs(lag).toFixed(2)}°. Zrychlení zlepší držení strafujících soupeřů v OW2 / Marvel Rivals.`);
  } else if (tot >= 60 || (isSwitch && (m.kills || 0) >= 14)) {
    verdict = isSwitch ? `Výborný Target Switching (${m.kills} killů)!` : 'Výborný plynulý tracking!';
    severity = 'good';
    notes.push(
      isSwitch
        ? `${m.kills} eliminací (prům. ${m.avgSwitchTtkMs} ms/cíl), čas na cíli ${tot.toFixed(1)} %, třes ${jitter}.`
        : `Držel jsi cíl ${tot.toFixed(1)} % času s nízkou chybou (${m.avgErrorDeg.toFixed(2)}°).`
    );
  } else {
    verdict = 'Vyvážený výkon — prostor na doladění';
    severity = 'tune';
    notes.push(`Čas na cíli ${tot.toFixed(1)} %, třes ${jitter}, lag ${lag.toFixed(2)}°.`);
  }

  appendXYNote(notes, m, config);

  const recommendedCm360 = Number(clamp(curCm * (1 + pctChange), 14, 78).toFixed(1));
  return {
    type: 'sensitivity',
    severity,
    verdict,
    currentCm360: curCm,
    recommendedCm360,
    deltaCm: Number((recommendedCm360 - curCm).toFixed(1)),
    pctChange: Math.round(pctChange * 100),
    notes,
    nextDrillSuggestion: severity === 'good' ? 'ads' : drill,
  };
}

function analyze180Session(config, m, damping) {
  const curCm = config.cm360;
  const turnStats = m.buckets?.turn180 || {
    overshootPct: m.overshootRatePct,
    undershootPct: m.undershootRatePct,
    avgTtkMs: m.avgTtkMs,
  };
  const balance = turnStats.overshootPct - turnStats.undershootPct;
  let pctChange = 0;
  let verdict = '180° otočky máš pevně v ruce';
  let severity = 'good';
  const notes = [];

  if (balance > 22) {
    pctChange = clamp(0.09 * damping, 0.05, 0.14);
    verdict = 'Při 180° otočkách přetáčíš za cíl';
    severity = 'slow_down';
    notes.push(`V ${turnStats.overshootPct.toFixed(0)} % otoček o 180° jsi přestřelil. Lehké zpomalení zvýší kontrolu.`);
  } else if (balance < -22 || (turnStats.avgTtkMs > 1250 && curCm > 42)) {
    pctChange = -clamp(0.11 * damping, 0.06, 0.16);
    verdict = '180° otočky jsou krátké / pomalé';
    severity = 'speed_up';
    notes.push(`Nedotahuješ otočku (${turnStats.undershootPct.toFixed(0)} % undershoot, TTK ${turnStats.avgTtkMs} ms).`);
  } else {
    notes.push(`Čisté a rychlé 180° otočky (${turnStats.avgTtkMs} ms). Podložka a citlivost spolu dobře fungují.`);
  }

  const recommendedCm360 = Number(clamp(curCm * (1 + pctChange), 14, 78).toFixed(1));
  return {
    type: 'sensitivity',
    severity,
    verdict,
    currentCm360: curCm,
    recommendedCm360,
    deltaCm: Number((recommendedCm360 - curCm).toFixed(1)),
    pctChange: Math.round(pctChange * 100),
    notes,
    nextDrillSuggestion: 'ads',
  };
}

function analyzeAdsSession(config, m, damping) {
  const curMult = config.adsMultiplier;
  const ads = m.adsSummary || {
    overshootPct: m.overshootRatePct,
    undershootPct: m.undershootRatePct,
    avgOvershootDeg: m.avgOvershootDeg,
    avgUndershootDeg: m.avgUndershootDeg,
    avgTtkMs: m.avgTtkMs,
  };

  const balance = ads.overshootPct - ads.undershootPct;
  let factor = 1.0;
  let verdict = 'ADS / Zoom citlivost sedí výborně';
  let severity = 'good';
  const notes = [];

  if (balance > 15) {
    factor = 1 - clamp((balance / 100) * 0.22 * damping, 0.05, 0.18);
    verdict = 'ADS / Zoom je moc RYCHLÝ (přestřeluješ v zaměřovači)';
    severity = 'slow_down';
    notes.push(`V zaměřovači (${config.zoomFactor}×) přestřeluješ v ${ads.overshootPct.toFixed(0)} % cílů.`);
  } else if (balance < -15) {
    factor = 1 + clamp((Math.abs(balance) / 100) * 0.22 * damping, 0.05, 0.18);
    verdict = 'ADS / Zoom je moc POMALÝ (těžký zaměřovač)';
    severity = 'speed_up';
    notes.push(`V zaměřovači (${config.zoomFactor}×) nedotahuješ cíle v ${ads.undershootPct.toFixed(0)} % pokusů.`);
  } else {
    notes.push(`Výborný poměr mezi hipfire a zoomem (${config.zoomFactor}×): přesnost ${m.accuracyPct.toFixed(0)} %, TTK ${ads.avgTtkMs} ms.`);
  }

  const recommendedAdsMult = Number(clamp(curMult * factor, 0.12, 1.25).toFixed(3));
  const mdvInfo = inferMdvFromMultiplier(config.fov, config.zoomFactor, recommendedAdsMult);
  notes.push(`Odpovídá přibližně: ${mdvInfo.label}.`);
  const focalMult = computeMdvMultiplier(config.fov, config.zoomFactor, 0);
  notes.push(`Pro porovnání: přesný 0% MDV (Focal Length) pro ${config.zoomFactor}× zoom je ${focalMult.toFixed(3)}×.`);

  return {
    type: 'ads',
    severity,
    verdict,
    currentAdsMultiplier: curMult,
    recommendedAdsMultiplier: recommendedAdsMult,
    inferredMdvPercent: mdvInfo.mdvPercent,
    inferredMdvLabel: mdvInfo.label,
    notes,
    nextDrillSuggestion: severity === 'good' ? 'fov' : 'ads',
  };
}

/**
 * Aimlabs-style Passive Long-Term Profile Aggregator across up to 40 sessions
 */
export function computeLongTermProfile(history = []) {
  const valid = history
    .filter((h) => h.drill !== 'ads' && h.drill !== 'fov' && h.cm360 && h.metrics?.score > 0)
    .slice(-40);

  if (valid.length === 0) return null;

  let weightSum = 0;
  let cmWeighted = 0;
  let topScore = 0;
  let bestRun = valid[0];
  const drillsCovered = new Set();

  valid.forEach((h, idx) => {
    drillsCovered.add(h.drill);
    const recencyWeight = 0.55 + (idx / Math.max(1, valid.length - 1)) * 0.45;
    const scoreWeight = Math.pow((h.metrics.score || 50) / 100, 2);
    // Use the session's recommended cm360 slightly blended with its tested cm360 if high score
    const targetCm =
      h.recommendation?.recommendedCm360 && h.metrics.score < 78
        ? h.cm360 * 0.55 + h.recommendation.recommendedCm360 * 0.45
        : h.cm360;

    const w = recencyWeight * (0.25 + scoreWeight);
    weightSum += w;
    cmWeighted += targetCm * w;

    if (h.metrics.score >= topScore) {
      topScore = h.metrics.score;
      bestRun = h;
    }
  });

  const optimalCm360 = Number((cmWeighted / Math.max(0.001, weightSum)).toFixed(1));
  const avgScore = Math.round(valid.reduce((a, h) => a + (h.metrics.score || 0), 0) / valid.length);

  // Confidence scales with number of rounds + diversity of drills (flicks + tracking + 180 + switching)
  const countConf = Math.min(72, valid.length * 9);
  const diversityConf = Math.min(26, drillsCovered.size * 8);
  const confidencePct = Math.min(98, countConf + diversityConf);

  return {
    sessionsCount: valid.length,
    drillsCount: drillsCovered.size,
    drillsCovered: [...drillsCovered],
    optimalCm360,
    bestRunCm360: bestRun.cm360,
    bestScore: topScore,
    avgScore,
    confidencePct,
  };
}

/**
 * Oblivity-style Blind Multi-Sens Sweep Analyzer with Priority Weights & Gaussian Curve Fit
 * weights: { precision: 0..100, speed: 0..100, smoothness: 0..100, turnComfort: 0..100 }
 */
export function analyzeBlindSweep(tiers = [], weights = { precision: 70, speed: 55, smoothness: 65, turnComfort: 40 }, mousepadCm = 45) {
  if (!tiers || tiers.length === 0) return null;

  const wP = Math.max(1, weights.precision ?? 70);
  const wSp = Math.max(1, weights.speed ?? 55);
  const wSm = Math.max(1, weights.smoothness ?? 65);
  const wT = Math.max(0, weights.turnComfort ?? 40);
  const wTotal = wP + wSp + wSm + wT;

  const scored = tiers.map((t) => {
    const m = t.metrics || {};
    const isTrack = t.drill === 'tracking' || t.drill === 'target_switch';

    // Normalize 4 sub-metrics onto 0..100
    const precisionScore = isTrack
      ? clamp((m.timeOnTargetPct || 0) * 1.05, 0, 100)
      : clamp((m.accuracyPct || 0) * 0.72 + (m.cleanRatePct || 0) * 0.28, 0, 100);

    const speedScore = isTrack
      ? clamp(100 - Math.abs(Math.min(0, m.lagBiasDeg || 0)) * 28, 15, 100)
      : clamp((1350 - (m.avgTtkMs || 850)) / 9.5, 10, 100);

    const smoothnessScore = isTrack
      ? clamp(100 - (m.jitterIndex || 1.5) * 22, 10, 100)
      : clamp(100 - (m.overshootRatePct || 0) * 0.75 - (m.avgMicroCorrections || 0) * 12, 10, 100);

    // 180° mousepad comfort penalty if cm180 exceeds 78% of mousepad width
    const cm180 = t.cm360 / 2;
    const padRatio = cm180 / Math.max(18, mousepadCm);
    const turnComfortScore =
      padRatio <= 0.65 ? 100 : clamp(100 - (padRatio - 0.65) * 170, 15, 100);

    const composite =
      (precisionScore * wP +
        speedScore * wSp +
        smoothnessScore * wSm +
        turnComfortScore * wT) /
      wTotal;

    return {
      ...t,
      precisionScore: Math.round(precisionScore),
      speedScore: Math.round(speedScore),
      smoothnessScore: Math.round(smoothnessScore),
      turnComfortScore: Math.round(turnComfortScore),
      composite: Number(composite.toFixed(1)),
    };
  });

  scored.sort((a, b) => a.cm360 - b.cm360);

  // Gaussian kernel regression curve across [minCm, maxCm] for smooth peak detection
  const minCm = scored[0].cm360;
  const maxCm = scored[scored.length - 1].cm360;
  const span = Math.max(6, maxCm - minCm);
  const sigma = Math.max(3.5, span / 4.2);

  const curve = [];
  let peakPt = { cm360: scored[0].cm360, score: -1 };
  const steps = 40;
  for (let i = 0; i <= steps; i++) {
    const x = minCm + (span * i) / steps;
    let num = 0;
    let den = 0;
    for (const pt of scored) {
      const d = (x - pt.cm360) / sigma;
      const k = Math.exp(-0.5 * d * d);
      num += k * pt.composite;
      den += k;
    }
    const y = den > 0 ? num / den : 0;
    const item = { cm360: Number(x.toFixed(1)), score: Number(y.toFixed(1)) };
    curve.push(item);
    if (y > peakPt.score) peakPt = item;
  }

  // Sweet spot zone: within 3.5 pts of peak
  const sweetPts = curve.filter((c) => c.score >= peakPt.score - 3.5);
  const sweetMin = sweetPts.length ? sweetPts[0].cm360 : peakPt.cm360;
  const sweetMax = sweetPts.length ? sweetPts[sweetPts.length - 1].cm360 : peakPt.cm360;

  return {
    points: scored,
    curve,
    optimalCm360: peakPt.cm360,
    peakScore: peakPt.score,
    sweetMin,
    sweetMax,
  };
}

export function analyzeFovStudy(runs, baseCm360) {
  if (!runs || runs.length === 0) return null;

  const scored = runs.map((r) => {
    const comfort = r.comfortRating || 3;
    const objScore = r.metrics?.score || 0;
    const acc = r.metrics?.accuracyPct || 0;
    const ttk = r.metrics?.avgTtkMs || 700;
    const over = r.metrics?.overshootRatePct || 0;
    const composite = objScore * 0.55 + (comfort / 5) * 100 * 0.30 + Math.max(0, 100 - over) * 0.15;
    return { ...r, composite: Number(composite.toFixed(1)), acc, ttk, over };
  });

  scored.sort((a, b) => b.composite - a.composite);
  const winner = scored[0];
  let feelNote = `FOV ${winner.fov}° vyhrálo s celkovým skóre ${winner.composite} (přesnost ${winner.acc.toFixed(0)} %, TTK ${winner.ttk} ms, pohodlí ${winner.comfortRating || 3}/5).`;
  if (winner.fov <= 92) {
    feelNote += ' Nižší FOV zvětšuje cíle na dálku (skvělé pro Hunt: Showdown hlavy).';
  } else if (winner.fov >= 103) {
    feelNote += ' Širší FOV dává lepší periferní přehled pro rychlé souboje (OW2 / Marvel Rivals).';
  } else {
    feelNote += ' Zlatá střední cesta mezi velikostí cílů a periferním přehledem.';
  }

  return {
    winner,
    ranked: scored,
    feelNote,
    suggestedCm360AtWinner: Number((baseCm360 * fovPerceivedFactor(winner.fov, 100)).toFixed(1)),
  };
}

export function buildChatReport(session, history = [], calibration = null, sweepResult = null) {
  const { config, metrics, recommendation, drill } = session;
  const game = GAMES[config.game] || GAMES.hunt;
  const gameSens = cm360ToGameSens(config.cm360, config.dpi, game.id);

  const lines = [
    `Vyhodnoť prosím můj test ze Sensitivity Finderu (detailní data jsou v data/latest_session.json, data/sweep_latest.json a data/calibration.json):`,
    `- **Hra & POV:** ${game.name} | ${config.pov === 'tps' ? '3rd Person (TPS)' : '1st Person (FPS)'} | FOV ${config.fov}° | WASD: ${config.wasdEnabled ? 'ANO' : 'NE'}`,
    `- **Test:** ${drill} | **DPI:** ${config.dpi} | **cm/360°:** ${config.cm360} cm (ve hře: ${gameSens.toFixed(3)}) | **Y-ratio:** ${(config.yRatio || 1).toFixed(2)}×`,
    `- **ADS / Zoom:** ${config.zoomFactor}× s násobičem ${config.adsMultiplier}×`,
  ];

  if (drill === 'tracking' || drill === 'target_switch') {
    lines.push(
      `- **Výsledek:** Čas na cíli ${metrics.timeOnTargetPct} %, Chyba X/Y: ${metrics.avgAbsErrXDeg}° / ${metrics.avgAbsErrYDeg}°, Lag ${metrics.lagBiasDeg}°, Třes ${metrics.jitterIndex}${metrics.kills ? `, Killů: ${metrics.kills}` : ''}, Skóre ${metrics.score}/100`
    );
  } else {
    lines.push(
      `- **Výsledek:** Přesnost ${metrics.accuracyPct} %, Přestřelení ${metrics.overshootRatePct} % (+${metrics.avgOvershootDeg}°), Nedostřelení ${metrics.undershootRatePct} % (-${metrics.avgUndershootDeg}°), Chyba X/Y: ${metrics.avgAbsErrXDeg}° / ${metrics.avgAbsErrYDeg}°, TTK ${metrics.avgTtkMs} ms, Skóre ${metrics.score}/100`
    );
  }

  if (calibration?.measuredDpi) {
    lines.push(`- **Kalibrace myši:** Naměřené reálné DPI ${calibration.measuredDpi} (odchylka ${calibration.deviationPct}%), Polling Rate ${calibration.pollingHz || '-'} Hz`);
  }
  if (sweepResult?.optimalCm360) {
    lines.push(`- **Slepý Oblivity Sweep:** Optimum ${sweepResult.optimalCm360} cm/360° (sweet-spot ${sweepResult.sweetMin}–${sweepResult.sweetMax} cm)`);
  }
  if (recommendation) lines.push(`- **Lokální doporučení:** ${recommendation.verdict}`);
  lines.push(`- **Celkem kol v historii:** ${history.length}`);
  lines.push(`Navrhni mi prosím přesnou analýzu a pošli do aplikace (ai_preset.json) nové nastavení na další kolo!`);

  return lines.join('\n');
}
