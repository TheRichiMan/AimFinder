// Auto-Evaluated Internet Sensitivity Finding Methods
// 1. Auto-PSA (ioStux 7-step & Fast 4-step binary bracket — auto-scored on flick telemetry!)
// 2. TenZ / BardOZ Flick Over/Under Convergence (Micro Pokeball + Wide Snap equilibrium)
// 3. Viscose / Voltaic Biomechanical Range Finder (Wrist vs Hybrid vs Arm zones -> playable range)
// 4. Struth Smoothness-First + Flick-Confirm (Tracking anchor -> Flick verification)
// All methods hide tested cm/360° (blind) and evaluate purely from objective mouse telemetry.

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export const PSA_SCHEDULE_FULL = [
  { round: 1, lowMult: 0.50, highMult: 1.50 },
  { round: 2, lowMult: 0.50, highMult: 1.50 },
  { round: 3, lowMult: 0.60, highMult: 1.40 },
  { round: 4, lowMult: 0.70, highMult: 1.30 },
  { round: 5, lowMult: 0.80, highMult: 1.20 },
  { round: 6, lowMult: 0.90, highMult: 1.10 },
  { round: 7, lowMult: 0.95, highMult: 1.05 },
];

export const PSA_SCHEDULE_FAST = [
  { round: 1, lowMult: 0.55, highMult: 1.45 },
  { round: 2, lowMult: 0.70, highMult: 1.30 },
  { round: 3, lowMult: 0.85, highMult: 1.15 },
  { round: 4, lowMult: 0.94, highMult: 1.06 },
];

export const METHODS_CATALOG = {
  hunt_master: {
    id: 'hunt_master',
    name: 'Hunt: Showdown 1896 Master Finder',
    badge: '★ Primární • Bayou Peek + Hlavy',
    author: 'Hunt 1896 (FPS • FOV 100° • 3D Kryty)',
    featured: true,
    forceGame: 'hunt',
    forcePov: 'fps',
    description:
      'Slepě otestuje 3 typické Hunt zóny (30 / 40 / 52 cm/360°) na vykukování lovců z 3D krytů (Bayou Quick-Peek) a doladí mikro-přesnost hlavy na dálku. Výsledkem je přesné cm/360° i hotový attributes.xml.',
    totalSteps: 4,
  },
  ow2_master: {
    id: 'ow2_master',
    name: 'Overwatch 2 Master Finder',
    badge: '★ Primární • AD-Strafe + Flank + Air',
    author: 'OW2 (FPS • FOV 103° • Hitscan & Dive)',
    featured: true,
    forceGame: 'ow2',
    forcePov: 'fps',
    description:
      'Slepě otestuje 3 OW2 zóny (24 / 33 / 44 cm/360°) proti rychlému bezsetrvačnému AD-strafu s dashem a skoky, a pak ověří 180° flank + létající cíle (Pharah/Echo). Vyplivne OW2 sens + Widow/Ashe zoom %.',
    totalSteps: 4,
  },
  rivals_master: {
    id: 'rivals_master',
    name: 'Marvel Rivals TPS Master Finder',
    badge: '★ Primární • 3rd Person + Paralaxa',
    author: 'Marvel Rivals (TPS přes rameno • FOV 90°)',
    featured: true,
    forceGame: 'rivals',
    forcePov: 'tps',
    description:
      'Přepne na reálný 3rd-Person pohled přes pravé rameno, slepě otestuje 3 Rivals zóny (23 / 31 / 41 cm/360°) v rychlých duelech a potvrdí na 180° dive flanku + létajících hrdinech.',
    totalSteps: 4,
  },
  psa_fast: {
    id: 'psa_fast',
    name: 'Auto-PSA Rychlá (ioStux 4 kroky)',
    badge: '~3 min • Doporučeno pro flicky',
    author: 'ioStux PSA Method (Auto-AI)',
    description:
      'Klasická metoda zúžení „nižší vs. vyšší“ v 4 kolech, ale místo subjektivního hádání aplikace každé kolo slepě otestuje na Center-Reset flicích a automaticky vybere vítěze podle přestřelení, přesnosti a stability.',
    totalSteps: 8,
  },
  psa_full: {
    id: 'psa_full',
    name: 'Auto-PSA Plná (ioStux 7 kroků)',
    badge: '~5 min • Max přesnost',
    author: 'ioStux PSA 7-Step (0.5×–1.5× → 0.95×–1.05×)',
    description:
      'Originální 7-kolový harmonogram PSA metody z internetu převedený do slepého automatického testu (14 krátkých flick bloků) s přesností na 0.1 cm/360°.',
    totalSteps: 14,
  },
  tenz_flick: {
    id: 'tenz_flick',
    name: 'TenZ / BardOZ Flick Konvergence',
    badge: '~2.5 min • Čisté flicky',
    author: 'TenZ / BardOZ Micro + Wide Equilibrium',
    description:
      'Střídá malé přesné micro-flicky (Pokeball) a široké 35–50° flicky. Automaticky řeší rozpor mezi přestřelováním hlavy zblízka a nedotahováním širokých otoček a krok za krokem srovná sens na rovnováhu.',
    totalSteps: 6,
  },
  viscose_range: {
    id: 'viscose_range',
    name: 'Viscose / Voltaic Range Finder',
    badge: '~2 min • Zápěstí vs. Hybrid vs. Paže',
    author: 'Voltaic / Viscose Aim Science',
    description:
      'Moderní biomechanická metoda: slepě otestuje 3 zóny (Zápěstí ~24 cm, Hybrid ~36 cm, Paže ~50 cm), vyhodnotí přímost dráhy a „tension-release“ stabilitu zastavení a určí tvůj ideální rozsah pro Hunt vs. OW2/Rivals.',
    totalSteps: 3,
  },
  struth_smooth: {
    id: 'struth_smooth',
    name: 'Struth Plynulost → Flick Potvrzení',
    badge: '~2.5 min • Hunt + OW2/Rivals',
    author: 'Struth Gaming YouTube Method',
    description:
      'Fáze 1 najde nejrychlejší citlivost, kde tvůj tracking zůstává bez třesu (Smoothness Anchor). Fáze 2 tuto kotvu okamžitě ověří a doladí dvěma slepými koly Center-Reset flicků.',
    totalSteps: 5,
  },
};

/**
 * Objective Flick Quality Score (0-100) tailored specifically for flick sensitivity comparison.
 * Penalizes overshoot/undershoot imbalance, micro-corrections & curved paths while rewarding crisp accuracy & speed.
 */
export function scoreFlickMetrics(m) {
  if (!m) return 0;
  const acc = m.accuracyPct || 0;
  const stab = m.stoppingStability ?? Math.max(0, 100 - (m.overshootRatePct || 0));
  const straight = m.pathStraightnessPct ?? Math.round((m.avgPathEfficiency || 0.85) * 100);
  const initAcc = m.initialFlickAccPct ?? (m.cleanRatePct || 50);
  const speed = clamp((1300 - (m.avgTtkMs || 750)) / 9.2, 10, 100);
  const microPenalty = Math.min(18, (m.avgMicroCorrections || 0) * 6.5);

  const raw = acc * 0.30 + stab * 0.26 + initAcc * 0.16 + straight * 0.12 + speed * 0.16 - microPenalty;
  return Number(clamp(raw, 5, 100).toFixed(1));
}

export function scoreTrackingMetrics(m) {
  if (!m) return 0;
  const tot = m.timeOnTargetPct || 0;
  const smooth = clamp(100 - (m.jitterIndex || 1.5) * 24, 5, 100);
  const lagPen = Math.min(25, Math.abs(Math.min(0, m.lagBiasDeg || 0)) * 18);
  return Number(clamp(tot * 0.55 + smooth * 0.45 - lagPen, 5, 100).toFixed(1));
}

/**
 * Stateful runner for all 4 guided internet methods (Oblivity Sweep has its own dedicated tab!)
 */
export class MethodRunner {
  constructor(methodId, startConfig) {
    this.methodId = methodId;
    this.meta = METHODS_CATALOG[methodId];
    this.startConfig = { ...startConfig };
    this.stepIndex = 0;
    this.logs = [];
    this.finished = false;
    this.finalReport = null;

    // Method-specific state
    if (methodId === 'hunt_master' || methodId === 'ow2_master' || methodId === 'rivals_master') {
      const presets = {
        hunt_master: {
          zones: [30, 40, 52],
          primaryDrill: 'hunt_peek',
          confirmDrill: 'pokeball_flick',
          primaryQuota: 12,
          confirmQuota: 12,
        },
        ow2_master: {
          zones: [24, 33, 44],
          primaryDrill: 'ow2_duel',
          confirmDrill: 'flank_flick',
          primaryQuota: 12,
          confirmQuota: 12,
        },
        rivals_master: {
          zones: [23, 31, 41],
          primaryDrill: 'ow2_duel',
          confirmDrill: 'flank_flick',
          primaryQuota: 12,
          confirmQuota: 12,
        },
      };
      this.masterSpec = presets[methodId];
      const q = [...this.masterSpec.zones];
      for (let i = q.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [q[i], q[j]] = [q[j], q[i]];
      }
      this.masterQueue = q;
      this.masterResults = [];
      this.masterAnchorCm = null;
    } else if (methodId === 'psa_fast' || methodId === 'psa_full') {
      this.schedule = methodId === 'psa_full' ? PSA_SCHEDULE_FULL : PSA_SCHEDULE_FAST;
      // Classic PSA base = mousepad width (clamped to realistic 26..50 cm) or user current cm360
      this.psaBaseCm = clamp(startConfig.baseCm360 || startConfig.mousepadCm || 38, 22, 54);
      this.psaRoundIdx = 0;
      this.psaPhase = 'A'; // 'A' then 'B'
      this.psaPairOrder = Math.random() < 0.5 ? ['low', 'high'] : ['high', 'low'];
      this.psaRoundResults = {};
      this.psaHistory = [];
    } else if (methodId === 'tenz_flick') {
      this.tenzCm = clamp(startConfig.cm360 || 36, 18, 60);
      this.tenzCycle = 0; // 3 cycles of [pokeball micro -> wide reset] = 6 steps
      this.tenzPhase = 'micro';
      this.tenzPair = {};
      this.tenzHistory = [];
    } else if (methodId === 'viscose_range') {
      // Shuffled 3 biomechanical zones: Wrist (24), Hybrid (36), Arm (50)
      const zones = [
        { id: 'wrist', name: 'Zóna Zápěstí (Fast)', cm360: 24 },
        { id: 'hybrid', name: 'Zóna Hybrid (Medium)', cm360: 36 },
        { id: 'arm', name: 'Zóna Paže (Low)', cm360: 50 },
      ];
      for (let i = zones.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [zones[i], zones[j]] = [zones[j], zones[i]];
      }
      this.viscoseQueue = zones;
      this.viscoseResults = [];
    } else if (methodId === 'struth_smooth') {
      const trackCandidates = [26, 36, 48];
      for (let i = trackCandidates.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [trackCandidates[i], trackCandidates[j]] = [trackCandidates[j], trackCandidates[i]];
      }
      this.struthTrackQueue = trackCandidates;
      this.struthTrackResults = [];
      this.struthAnchorCm = null;
      this.struthFlickQueue = [];
      this.struthFlickResults = [];
    }
  }

  getNextStep() {
    if (this.finished) return null;

    if (this.methodId === 'hunt_master' || this.methodId === 'ow2_master' || this.methodId === 'rivals_master') {
      if (this.stepIndex < 3) {
        const cm = this.masterQueue[this.stepIndex];
        const descMap = {
          hunt_master: '12 lovců vykukujících z 3D krytů — klidně používej pravé tlačítko (ADS) na hlavy!',
          ow2_master: '12 rychlých AD-strafe + dash/jump cílů (Cassidy / Ashe / Hela duel).',
          rivals_master: '12 rychlých TPS duelů přes pravé rameno (paralaxa zblízka jako Marvel Rivals).',
        };
        return {
          stepNum: this.stepIndex + 1,
          totalSteps: 4,
          label: `${this.meta.name.split(' ')[0]} — Slepá zóna ${this.stepIndex + 1}/3`,
          instruction: descMap[this.methodId],
          drill: this.masterSpec.primaryDrill,
          quota: this.masterSpec.primaryQuota,
          durationSec: 20,
          blindCm360: cm,
          tag: 'zone',
        };
      }
      const confirmDesc =
        this.methodId === 'hunt_master'
          ? 'Finální doladění: 12 malých přesných hlav na dálku (Pokeball Micro-Precision) pro potvrzení zastavení ruky.'
          : 'Finální potvrzení: 12 cílů Flank & Air Ambush (95–180° flank + létající cíle nad hlavou).';
      return {
        stepNum: 4,
        totalSteps: 4,
        label: `${this.meta.name.split(' ')[0]} — Finální ověření (4/4)`,
        instruction: confirmDesc,
        drill: this.masterSpec.confirmDrill,
        quota: this.masterSpec.confirmQuota,
        durationSec: 20,
        blindCm360: this.masterAnchorCm,
        tag: 'confirm',
      };
    }

    if (this.methodId === 'psa_fast' || this.methodId === 'psa_full') {
      const sched = this.schedule[this.psaRoundIdx];
      const baseSpeed = 1 / this.psaBaseCm;
      const which = this.psaPhase === 'A' ? this.psaPairOrder[0] : this.psaPairOrder[1];
      const mult = which === 'low' ? sched.lowMult : sched.highMult;
      const testCm = Number(clamp(1 / (baseSpeed * mult), 14, 76).toFixed(1));
      return {
        stepNum: this.stepIndex + 1,
        totalSteps: this.meta.totalSteps,
        label: `PSA Kolo ${sched.round}/${this.schedule.length} — Možnost ${this.psaPhase}`,
        instruction: `Slepý Center-Reset flick test (10 cílů) pro Možnost ${this.psaPhase}. Aplikace automaticky porovná A vs. B.`,
        drill: 'flick_reset',
        quota: 10,
        durationSec: 14,
        blindCm360: testCm,
        tag: which,
      };
    }

    if (this.methodId === 'tenz_flick') {
      const isMicro = this.tenzPhase === 'micro';
      return {
        stepNum: this.stepIndex + 1,
        totalSteps: this.meta.totalSteps,
        label: `TenZ Cyklus ${this.tenzCycle + 1}/3 — ${isMicro ? 'Micro-Precision (Pokeball)' : 'Široké Flicky (Center-Reset)'}`,
        instruction: isMicro
          ? 'Malé přesné cíle (10 cílů) — měří třes a přestřelení při mikro-korekcích hlavy.'
          : 'Široké 30–50° flicky (10 cílů) — měří rychlost a dotahování velkých úhlů.',
        drill: isMicro ? 'pokeball_flick' : 'flick_reset',
        quota: 10,
        durationSec: 15,
        blindCm360: this.tenzCm,
        tag: this.tenzPhase,
      };
    }

    if (this.methodId === 'viscose_range') {
      const z = this.viscoseQueue[this.stepIndex];
      return {
        stepNum: this.stepIndex + 1,
        totalSteps: 3,
        label: `Viscose / Voltaic — Slepá zóna ${this.stepIndex + 1}/3`,
        instruction: '14 cílů Center-Reset flicků. Měří přímost dráhy, prvotní zásah a stabilitu zastavení ruky (tension-release).',
        drill: 'flick_reset',
        quota: 14,
        durationSec: 18,
        blindCm360: z.cm360,
        tag: z.id,
      };
    }

    if (this.methodId === 'struth_smooth') {
      if (this.stepIndex < 3) {
        const cm = this.struthTrackQueue[this.stepIndex];
        return {
          stepNum: this.stepIndex + 1,
          totalSteps: 5,
          label: `Struth Fáze 1 (Plynulost) — Slepý tracking ${this.stepIndex + 1}/3`,
          instruction: '12 s plynulého trackingu. Hledáme nejrychlejší citlivost, kde tvůj kurzor netřese.',
          drill: 'tracking',
          quota: 12,
          durationSec: 12,
          blindCm360: cm,
          tag: 'track',
        };
      }
      const fIdx = this.stepIndex - 3;
      const cm = this.struthFlickQueue[fIdx];
      return {
        stepNum: this.stepIndex + 1,
        totalSteps: 5,
        label: `Struth Fáze 2 (Flick Potvrzení) — Slepý flick ${fIdx + 1}/2`,
        instruction: '12 cílů Center-Reset flicků kolem tvé nejplynulejší kotvy pro potvrzení nulového přestřelení.',
        drill: 'flick_reset',
        quota: 12,
        durationSec: 16,
        blindCm360: cm,
        tag: 'flick_confirm',
      };
    }

    return null;
  }

  recordStepResult(stepMeta, metrics) {
    this.stepIndex++;

    if (this.methodId === 'hunt_master' || this.methodId === 'ow2_master' || this.methodId === 'rivals_master') {
      const fScore = scoreFlickMetrics(metrics);
      const row = {
        phase: stepMeta.tag === 'zone' ? `Zóna ${this.stepIndex}/3` : 'Finální ověření',
        drill: stepMeta.drill,
        cm360: stepMeta.blindCm360,
        score: fScore,
        accuracyPct: metrics.accuracyPct,
        overshootPct: metrics.overshootRatePct,
        undershootPct: metrics.undershootRatePct,
        straightnessPct: metrics.pathStraightnessPct,
        ttkMs: metrics.avgTtkMs,
      };
      this.masterResults.push(row);

      if (this.stepIndex < 3) {
        return {
          roundSummary: `Slepá zóna ${this.stepIndex}/3 dokončena (skóre ${fScore}, přesnost ${metrics.accuracyPct} %, over ${metrics.overshootRatePct} %).`,
        };
      }

      if (this.stepIndex === 3) {
        const sorted = [...this.masterResults].sort((a, b) => b.score - a.score);
        const top1 = sorted[0];
        const top2 = sorted[1];
        const w1 = top1.score;
        const w2 = top2.score * 0.5;
        this.masterAnchorCm = Number(((top1.cm360 * w1 + top2.cm360 * w2) / (w1 + w2)).toFixed(1));
        return {
          roundSummary: `Všechny 3 herní zóny otestovány! Nejlepší základ je ${this.masterAnchorCm} cm/360° (vítěz zóny: ${top1.cm360} cm, skóre ${top1.score}). Teď jej potvrdíme ve finálním testu.`,
        };
      }

      // Final confirmation tweak based on overshoot/undershoot in step 4
      const bias = (metrics.overshootRatePct || 0) - (metrics.undershootRatePct || 0);
      let adjustPct = 0;
      let confirmNote = 'Finální ověření potvrdilo vyváženou citlivost bez nutnosti úpravy.';
      if (bias > 18) {
        adjustPct = 0.06;
        confirmNote = `V závěrečném testu jsi lehce přestřeloval (${metrics.overshootRatePct} %) → finální číslo jemně zpomaleno o +6 %.`;
      } else if (bias < -18) {
        adjustPct = -0.06;
        confirmNote = `V závěrečném testu jsi lehce nedotahoval (${metrics.undershootRatePct} %) → finální číslo jemně zrychleno o -6 %.`;
      }

      const finalCm = Number(clamp(this.masterAnchorCm * (1 + adjustPct), 16, 68).toFixed(1));
      this.finished = true;
      this.finalReport = {
        methodId: this.methodId,
        methodName: this.meta.name,
        optimalCm360: finalCm,
        rangeMinCm: Number(Math.max(16, finalCm - 4).toFixed(1)),
        rangeMaxCm: Number(Math.min(68, finalCm + 4).toFixed(1)),
        headline: `${this.meta.name}: tvé optimum je ${finalCm} cm/360°`,
        summary: `${confirmNote} Výsledek zohledňuje přesnost, čistotu zastavení i reálný pohyb cílů pro tuto hru.`,
        tableRows: this.masterResults,
      };
      return { roundSummary: `Hotovo! ${this.finalReport.headline}` };
    }

    if (this.methodId === 'psa_fast' || this.methodId === 'psa_full') {
      const flickScore = scoreFlickMetrics(metrics);
      const sched = this.schedule[this.psaRoundIdx];
      this.psaRoundResults[stepMeta.tag] = { cm360: stepMeta.blindCm360, score: flickScore, metrics };

      if (this.psaPhase === 'A') {
        this.psaPhase = 'B';
        return { roundSummary: `Možnost A dokončena (flick skóre ${flickScore}). Připravena Možnost B.` };
      }

      // Both low & high tested -> auto-pick winner!
      const low = this.psaRoundResults.low;
      const high = this.psaRoundResults.high;
      const winnerSide = high.score >= low.score ? 'high' : 'low';
      const winner = winnerSide === 'high' ? high : low;
      const loser = winnerSide === 'high' ? low : high;

      const oldBase = this.psaBaseCm;
      const newSpeed = (1 / oldBase + 1 / winner.cm360) / 2;
      this.psaBaseCm = Number(clamp(1 / newSpeed, 14, 76).toFixed(1));

      const row = {
        round: sched.round,
        oldBaseCm: oldBase,
        lowCm: low.cm360,
        lowScore: low.score,
        highCm: high.cm360,
        highScore: high.score,
        winnerSide,
        winnerCm: winner.cm360,
        newBaseCm: this.psaBaseCm,
        reason: `Vítěz ${winner.cm360} cm (skóre ${winner.score} vs ${loser.score}, over ${winner.metrics.overshootRatePct}% vs ${loser.metrics.overshootRatePct}%)`,
      };
      this.psaHistory.push(row);
      this.psaRoundIdx++;
      this.psaPhase = 'A';
      this.psaRoundResults = {};
      this.psaPairOrder = Math.random() < 0.5 ? ['low', 'high'] : ['high', 'low'];

      if (this.psaRoundIdx >= this.schedule.length) {
        this.finished = true;
        this.finalReport = {
          methodId: this.methodId,
          methodName: this.meta.name,
          optimalCm360: this.psaBaseCm,
          rangeMinCm: Number((this.psaBaseCm * 0.94).toFixed(1)),
          rangeMaxCm: Number((this.psaBaseCm * 1.06).toFixed(1)),
          headline: `Auto-PSA dokončeno! Tvá zúžená citlivost je ${this.psaBaseCm} cm/360°`,
          summary: `Během ${this.schedule.length} automaticky vyhodnocených kol PSA se rozptyl zúžil z ±50 % až na ±5 %. Výsledná hodnota maximalizuje stabilitu zastavení a čistotu flicků.`,
          tableRows: this.psaHistory,
        };
      }
      return { roundSummary: `Kolo ${sched.round} vyhodnoceno! ${row.reason} → Nový základ: ${this.psaBaseCm} cm/360°` };
    }

    if (this.methodId === 'tenz_flick') {
      const fScore = scoreFlickMetrics(metrics);
      this.tenzPair[this.tenzPhase] = { cm360: this.tenzCm, score: fScore, metrics };

      if (this.tenzPhase === 'micro') {
        this.tenzPhase = 'wide';
        return { roundSummary: `Micro-Precision hotovo (over ${metrics.overshootRatePct}%, přesnost ${metrics.accuracyPct}%). Následují široké flicky.` };
      }

      const micro = this.tenzPair.micro.metrics;
      const wide = this.tenzPair.wide.metrics;
      const microBias = (micro.overshootRatePct || 0) - (micro.undershootRatePct || 0);
      const wideBias = (wide.overshootRatePct || 0) - (wide.undershootRatePct || 0);
      const avgBias = microBias * 0.55 + wideBias * 0.45;

      const damping = Math.max(0.45, 1 - this.tenzCycle * 0.25);
      let pctShift = 0;
      let diag = 'Rovnováha mezi micro a wide flicky!';
      if (microBias > 15 && wideBias < -15) {
        pctShift = 0.05 * damping;
        diag = 'Micro přestřeluje, ale Wide nedotahuje → zkus uvolnit stisk na konci flicku (tension-release) a zapojit předloktí.';
      } else if (avgBias > 10) {
        pctShift = clamp((avgBias / 100) * 0.24 * damping, 0.05, 0.16);
        diag = `Přestřeluješ (micro ${micro.overshootRatePct}%, wide ${wide.overshootRatePct}%) → zpomalujeme pro pevnější stop.`;
      } else if (avgBias < -10) {
        pctShift = -clamp((Math.abs(avgBias) / 100) * 0.22 * damping, 0.05, 0.15);
        diag = `Nedostřeluješ (micro under ${micro.undershootRatePct}%, wide under ${wide.undershootRatePct}%) → zrychlujeme.`;
      }

      const oldCm = this.tenzCm;
      const nextCm = Number(clamp(oldCm * (1 + pctShift), 16, 72).toFixed(1));
      this.tenzHistory.push({
        cycle: this.tenzCycle + 1,
        cm360: oldCm,
        microOver: micro.overshootRatePct,
        microUnder: micro.undershootRatePct,
        wideOver: wide.overshootRatePct,
        wideUnder: wide.undershootRatePct,
        pairScore: Number(((this.tenzPair.micro.score + this.tenzPair.wide.score) / 2).toFixed(1)),
        nextCm,
        diag,
      });

      this.tenzCm = nextCm;
      this.tenzCycle++;
      this.tenzPhase = 'micro';
      this.tenzPair = {};

      if (this.tenzCycle >= 3) {
        // Pick best-scoring or final converged cm360
        const bestCycle = [...this.tenzHistory].sort((a, b) => b.pairScore - a.pairScore)[0];
        const finalCm = Number(((this.tenzCm * 0.65 + bestCycle.cm360 * 0.35)).toFixed(1));
        this.finished = true;
        this.finalReport = {
          methodId: this.methodId,
          methodName: this.meta.name,
          optimalCm360: finalCm,
          rangeMinCm: Number((finalCm * 0.93).toFixed(1)),
          rangeMaxCm: Number((finalCm * 1.07).toFixed(1)),
          headline: `TenZ / BardOZ Flick Rovnováha: ${finalCm} cm/360°`,
          summary: `Vyváženo napříč malými Pokeball micro-flicky i širokými 35–50° úhly. Poslední diagnóza: ${diag}`,
          tableRows: this.tenzHistory,
        };
      }
      return { roundSummary: `Cyklus ${this.tenzCycle}/3: ${diag} → další test na ${nextCm} cm/360°` };
    }

    if (this.methodId === 'viscose_range') {
      const z = this.viscoseQueue[this.stepIndex - 1];
      const fScore = scoreFlickMetrics(metrics);
      this.viscoseResults.push({
        zoneId: z.id,
        zoneName: z.name,
        cm360: z.cm360,
        score: fScore,
        accuracyPct: metrics.accuracyPct,
        overshootPct: metrics.overshootRatePct,
        straightnessPct: metrics.pathStraightnessPct,
        stoppingStability: metrics.stoppingStability,
        ttkMs: metrics.avgTtkMs,
      });

      if (this.stepIndex >= 3) {
        const sorted = [...this.viscoseResults].sort((a, b) => b.score - a.score);
        const best = sorted[0];
        const second = sorted[1];
        // Weighted optimal center + playable Voltaic range!
        const w1 = best.score;
        const w2 = second.score * 0.55;
        const optCm = Number(((best.cm360 * w1 + second.cm360 * w2) / (w1 + w2)).toFixed(1));
        const rMin = Number(Math.max(18, optCm - 5).toFixed(1));
        const rMax = Number(Math.min(65, optCm + 5).toFixed(1));

        this.finished = true;
        this.finalReport = {
          methodId: this.methodId,
          methodName: this.meta.name,
          optimalCm360: optCm,
          rangeMinCm: rMin,
          rangeMaxCm: rMax,
          headline: `Tvá dominantní biomechanika: ${best.zoneName} → Rozsah ${rMin}–${rMax} cm/360°`,
          summary: `Nejlépe jsi zastavoval a držel přímou dráhu v zóně ${best.zoneName} (skóre ${best.score}, přímost ${best.straightnessPct} %, stabilita ${best.stoppingStability}/100). Pro Overwatch 2 / Marvel Rivals použij rychlejší konec (${rMin} cm/360°), pro Hunt: Showdown přesnější konec (${rMax} cm/360°).`,
          tableRows: sorted,
        };
      }
      return { roundSummary: `Zóna ${this.stepIndex}/3 dokončena (flick skóre ${fScore}, přímost ${metrics.pathStraightnessPct} %).` };
    }

    if (this.methodId === 'struth_smooth') {
      if (this.stepIndex <= 3) {
        const tScore = scoreTrackingMetrics(metrics);
        this.struthTrackResults.push({
          phase: 'Tracking',
          cm360: stepMeta.blindCm360,
          score: tScore,
          timeOnTargetPct: metrics.timeOnTargetPct,
          jitterIndex: metrics.jitterIndex,
          lagBiasDeg: metrics.lagBiasDeg,
        });

        if (this.stepIndex === 3) {
          const bestTrack = [...this.struthTrackResults].sort((a, b) => b.score - a.score)[0];
          this.struthAnchorCm = bestTrack.cm360;
          this.struthFlickQueue = [
            Number(clamp(this.struthAnchorCm * 0.89, 16, 70).toFixed(1)),
            Number(clamp(this.struthAnchorCm * 1.11, 16, 70).toFixed(1)),
          ];
          return {
            roundSummary: `Fáze 1 hotová! Nejplynulejší tracking kotva je ${this.struthAnchorCm} cm/360° (jitter ${bestTrack.jitterIndex}). Následují 2 slepá flick kola pro finální potvrzení.`,
          };
        }
        return { roundSummary: `Tracking ${this.stepIndex}/3 dokončen (na cíli ${metrics.timeOnTargetPct} %, třes ${metrics.jitterIndex}).` };
      }

      const fScore = scoreFlickMetrics(metrics);
      this.struthFlickResults.push({
        phase: 'Flick Confirm',
        cm360: stepMeta.blindCm360,
        score: fScore,
        accuracyPct: metrics.accuracyPct,
        overshootPct: metrics.overshootRatePct,
        ttkMs: metrics.avgTtkMs,
      });

      if (this.stepIndex >= 5) {
        const bestFlick = [...this.struthFlickResults].sort((a, b) => b.score - a.score)[0];
        const finalCm = Number(((this.struthAnchorCm * 0.45 + bestFlick.cm360 * 0.55)).toFixed(1));
        this.finished = true;
        this.finalReport = {
          methodId: this.methodId,
          methodName: this.meta.name,
          optimalCm360: finalCm,
          rangeMinCm: Number((finalCm * 0.92).toFixed(1)),
          rangeMaxCm: Number((finalCm * 1.08).toFixed(1)),
          headline: `Struth Plynulost + Flick Optimum: ${finalCm} cm/360°`,
          summary: `Tracking kotva (${this.struthAnchorCm} cm/360°) byla ověřena a doladěna Center-Reset flicky (vítěz ${bestFlick.cm360} cm, skóre ${bestFlick.score}). Výsledek kombinuje hladký tracking bez třesu a jisté flicky.`,
          tableRows: [...this.struthTrackResults, ...this.struthFlickResults],
        };
      }
      return { roundSummary: `Flick potvrzení dokončeno (skóre ${fScore}, přesnost ${metrics.accuracyPct} %).` };
    }

    return { roundSummary: 'Krok dokončen.' };
  }
}
