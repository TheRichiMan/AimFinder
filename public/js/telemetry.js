// High-precision mouse trajectory & flick biomechanics telemetry recorder
// Measures: overshoot/undershoot, micro-corrections, X vs Y errors,
// Voltaic/Viscose path straightness, stopping stability (tension-release),
// initial flick accuracy, Sixshot/Gridshot chaining, tracking lag vs jitter, and ADS behavior.

function wrapAngleDeg(deg) {
  return (((deg + 180) % 360) + 360) % 360 - 180;
}

export class TelemetrySession {
  constructor(drill, config) {
    this.drill = drill;
    this.config = { ...config };
    this.startedAt = performance.now();
    this.endedAt = null;

    this.attempts = [];
    this.currentAttempt = null;
    this.rawShots = [];

    this.trackingSamples = [];
    this.switchKills = [];
    this.lastKillTime = this.startedAt;
  }

  beginTargetAttempt(meta) {
    const now = performance.now();
    this.currentAttempt = {
      index: this.attempts.length + 1,
      spawnTime: now,
      targetYawDeg: meta.targetYawDeg,
      targetPitchDeg: meta.targetPitchDeg,
      targetRadiusDeg: meta.targetRadiusDeg,
      distanceMeters: meta.distanceMeters,
      startYawDeg: meta.aimYawDeg,
      startPitchDeg: meta.aimPitchDeg,
      requireAds: Boolean(meta.requireAds),
      is180: Boolean(meta.is180),
      bucket: meta.bucket || 'medium',
      path: [],
      clicks: [],
      resolved: false,
      hit: false,
      firstClickMs: null,
      killMs: null,
    };

    const dy = wrapAngleDeg(meta.targetYawDeg - meta.aimYawDeg);
    const dp = meta.targetPitchDeg - meta.aimPitchDeg;
    const initialDist = Math.hypot(dy, dp);
    this.currentAttempt.initialAngleDeg = initialDist;
    this.currentAttempt.unitYaw = initialDist > 0.001 ? dy / initialDist : 1;
    this.currentAttempt.unitPitch = initialDist > 0.001 ? dp / initialDist : 0;

    this.sampleMotion(meta.aimYawDeg, meta.aimPitchDeg, meta.isAds, 0, meta.targetYawDeg, meta.targetPitchDeg);
  }

  updateTargetAngles(targetYawDeg, targetPitchDeg, targetRadiusDeg) {
    const att = this.currentAttempt;
    if (!att || att.resolved) return;
    att.targetYawDeg = targetYawDeg;
    att.targetPitchDeg = targetPitchDeg;
    if (targetRadiusDeg) att.targetRadiusDeg = targetRadiusDeg;
  }

  // Zero-allocation fast path safe for 1000-4000Hz pointerrawupdate
  sampleMotion(aimYawDeg, aimPitchDeg, isAds, speedDegPerSec, targetYawOverride = null, targetPitchOverride = null) {
    const att = this.currentAttempt;
    if (!att || att.resolved) return;

    if (targetYawOverride !== null) att.targetYawDeg = targetYawOverride;
    if (targetPitchOverride !== null) att.targetPitchDeg = targetPitchOverride;

    const t = performance.now() - att.spawnTime;
    const last = att.path[att.path.length - 1];
    if (last && t - last.t < 7) return;

    const moveYaw = wrapAngleDeg(aimYawDeg - att.startYawDeg);
    const movePitch = aimPitchDeg - att.startPitchDeg;

    const progress = moveYaw * att.unitYaw + movePitch * att.unitPitch;
    const signedPast = progress - att.initialAngleDeg;
    const crossErr = -moveYaw * att.unitPitch + movePitch * att.unitYaw;

    const errYaw = wrapAngleDeg(aimYawDeg - att.targetYawDeg);
    const errPitch = aimPitchDeg - att.targetPitchDeg;
    const radialErr = Math.hypot(errYaw, errPitch);

    att.path.push({
      t: Math.round(t),
      signedPast: Math.round(signedPast * 1000) / 1000,
      crossErr: Math.round(crossErr * 1000) / 1000,
      radialErr: Math.round(radialErr * 1000) / 1000,
      errYaw: Math.round(errYaw * 1000) / 1000,
      errPitch: Math.round(errPitch * 1000) / 1000,
      speed: Math.round(speedDegPerSec),
      isAds: Boolean(isAds),
    });
  }

  recordClick(aimYawDeg, aimPitchDeg, isAds, isHit, isHeadshot = false) {
    const att = this.currentAttempt;
    if (!att) return null;

    const t = performance.now() - att.spawnTime;
    const errYaw = wrapAngleDeg(aimYawDeg - att.targetYawDeg);
    const errPitch = aimPitchDeg - att.targetPitchDeg;
    const radialErr = Math.hypot(errYaw, errPitch);

    const clickAlong = errYaw * att.unitYaw + errPitch * att.unitPitch;
    const clickCross = -errYaw * att.unitPitch + errPitch * att.unitYaw;

    const shot = {
      attemptIndex: att.index,
      t: Math.round(t),
      isHit: Boolean(isHit),
      isHeadshot: Boolean(isHeadshot),
      isAds: Boolean(isAds),
      requireAds: att.requireAds,
      errYawDeg: Math.round(errYaw * 1000) / 1000,
      errPitchDeg: Math.round(errPitch * 1000) / 1000,
      radialErrDeg: Math.round(radialErr * 1000) / 1000,
      clickAlongDeg: Math.round(clickAlong * 1000) / 1000,
      clickCrossDeg: Math.round(clickCross * 1000) / 1000,
      targetRadiusDeg: Math.round(att.targetRadiusDeg * 1000) / 1000,
    };

    att.clicks.push(shot);
    this.rawShots.push(shot);

    if (att.firstClickMs === null) att.firstClickMs = Math.round(t);

    if (isHit) {
      att.hit = true;
      att.killMs = Math.round(t);
      return this.finalizeCurrentAttempt();
    }
    return null;
  }

  recordSwitchKill(overshootDeg = 0, undershootDeg = 0, classification = 'clean') {
    const now = performance.now();
    const ttk = Math.round(now - this.lastKillTime);
    this.lastKillTime = now;
    this.switchKills.push({
      index: this.switchKills.length + 1,
      ttkMs: ttk,
      overshootDeg: Math.round(overshootDeg * 100) / 100,
      undershootDeg: Math.round(undershootDeg * 100) / 100,
      classification,
    });
  }

  finalizeCurrentAttempt() {
    const att = this.currentAttempt;
    if (!att || att.resolved) return null;
    att.resolved = true;

    const analyzed = this._analyzeFlickPath(att);
    const entry = {
      index: att.index,
      bucket: att.bucket,
      is180: att.is180,
      requireAds: att.requireAds,
      wasAdsOnKill: att.clicks.length > 0 ? att.clicks[att.clicks.length - 1].isAds : false,
      initialAngleDeg: Number(att.initialAngleDeg.toFixed(2)),
      targetRadiusDeg: Number(att.targetRadiusDeg.toFixed(2)),
      distanceMeters: Number(att.distanceMeters.toFixed(1)),
      hit: att.hit,
      shotsTaken: att.clicks.length,
      firstClickMs: att.firstClickMs,
      killMs: att.killMs,
      ...analyzed,
      clicks: att.clicks,
      pathPreview: this._decimatePath(att.path, 28),
    };
    this.attempts.push(entry);
    this.currentAttempt = null;
    return entry;
  }

  _decimatePath(path, maxPts) {
    if (path.length <= maxPts) return path;
    const out = [];
    const step = (path.length - 1) / (maxPts - 1);
    for (let i = 0; i < maxPts; i++) out.push(path[Math.round(i * step)]);
    return out;
  }

  _analyzeFlickPath(att) {
    const path = att.path;
    const r = Math.max(0.55, att.targetRadiusDeg);
    if (path.length < 3) {
      return {
        classification: 'clean',
        maxOvershootDeg: 0,
        undershootStopDeg: 0,
        microCorrections: 0,
        peakSpeedDegPerSec: 0,
        pathEfficiency: 1,
        initialFlickLanded: true,
        stoppingStability: 100,
        firstClickAlongDeg: att.clicks[0]?.clickAlongDeg ?? 0,
      };
    }

    let maxOvershoot = 0;
    let peakSpeed = 0;
    let peakSpeedIdx = 0;

    for (let i = 0; i < path.length; i++) {
      const p = path[i];
      if (p.signedPast > maxOvershoot) maxOvershoot = p.signedPast;
      if (p.speed > peakSpeed) {
        peakSpeed = p.speed;
        peakSpeedIdx = i;
      }
    }

    let firstStopSignedPast = null;
    let firstStopRadialErr = null;
    const stopThreshold = Math.max(18, peakSpeed * 0.22);
    for (let i = Math.max(peakSpeedIdx + 1, 2); i < path.length; i++) {
      const prev = path[i - 1];
      const cur = path[i];
      const dPast = cur.signedPast - prev.signedPast;
      const traveled = att.initialAngleDeg + cur.signedPast;
      if (traveled < att.initialAngleDeg * 0.4) continue;

      if (cur.speed <= stopThreshold || dPast < -0.05) {
        firstStopSignedPast = cur.signedPast;
        firstStopRadialErr = cur.radialErr;
        break;
      }
    }

    const nearZone = Math.max(7, att.initialAngleDeg * 0.38);
    let microCorrections = 0;
    let prevSign = 0;
    for (let i = 1; i < path.length; i++) {
      const cur = path[i];
      const prev = path[i - 1];
      if (Math.abs(cur.signedPast) > nearZone) continue;
      const delta = cur.signedPast - prev.signedPast;
      if (Math.abs(delta) < 0.12) continue;
      const s = delta > 0 ? 1 : -1;
      if (prevSign !== 0 && s !== prevSign) microCorrections++;
      prevSign = s;
    }

    const firstClickAlong = att.clicks.length > 0 ? att.clicks[0].clickAlongDeg : 0;
    let classification = 'clean';
    let undershootStopDeg = 0;

    const overshootMargin = Math.max(0.5, r * 0.52);
    const undershootMargin = Math.max(0.6, r * 0.62);

    if (maxOvershoot > overshootMargin || firstClickAlong > r * 0.85) {
      classification = 'overshoot';
    } else if (
      (firstStopSignedPast !== null && firstStopSignedPast < -undershootMargin) ||
      firstClickAlong < -r * 0.85
    ) {
      classification = 'undershoot';
      undershootStopDeg = Math.abs(
        firstStopSignedPast !== null && firstStopSignedPast < 0
          ? firstStopSignedPast
          : Math.min(0, firstClickAlong)
      );
    }

    let actualTravel = 0;
    for (let i = 1; i < path.length; i++) {
      const ds = path[i].signedPast - path[i - 1].signedPast;
      const dc = path[i].crossErr - path[i - 1].crossErr;
      actualTravel += Math.hypot(ds, dc);
    }
    const efficiency = actualTravel > 0.1 ? Math.min(1, att.initialAngleDeg / actualTravel) : 1;

    // Voltaic / Viscose flick quality metrics
    const initialFlickLanded =
      firstStopRadialErr !== null ? firstStopRadialErr <= r * 1.55 : maxOvershoot <= overshootMargin;
    const stoppingStability = Math.round(
      Math.max(0, Math.min(100, 100 - microCorrections * 22 - Math.max(0, maxOvershoot - r * 0.3) * 14))
    );

    return {
      classification,
      maxOvershootDeg: Number(maxOvershoot.toFixed(2)),
      undershootStopDeg: Number(undershootStopDeg.toFixed(2)),
      microCorrections,
      peakSpeedDegPerSec: Math.round(peakSpeed),
      pathEfficiency: Number(efficiency.toFixed(3)),
      initialFlickLanded,
      stoppingStability,
      firstClickAlongDeg: Number(firstClickAlong.toFixed(2)),
    };
  }

  sampleTracking(sample) {
    this.trackingSamples.push({
      t: Math.round(sample.t),
      onTarget: Boolean(sample.onTarget),
      errYawDeg: Math.round(sample.errYawDeg * 1000) / 1000,
      errPitchDeg: Math.round(sample.errPitchDeg * 1000) / 1000,
      radialErrDeg: Math.round(sample.radialErrDeg * 1000) / 1000,
      signedLeadLagDeg: Math.round(sample.signedLeadLagDeg * 1000) / 1000,
      speed: Math.round(sample.speedDegPerSec),
      isAds: Boolean(sample.isAds),
    });
  }

  finish() {
    if (this.currentAttempt && !this.currentAttempt.resolved) {
      this.finalizeCurrentAttempt();
    }
    this.endedAt = performance.now();
    const durationSec = (this.endedAt - this.startedAt) / 1000;

    if (this.drill === 'tracking' || this.drill === 'target_switch') {
      return this._summarizeTracking(durationSec);
    }
    return this._summarizeFlicks(durationSec);
  }

  _summarizeTracking(durationSec) {
    const s = this.trackingSamples;
    if (s.length === 0) {
      return {
        drill: this.drill,
        durationSec: Number(durationSec.toFixed(1)),
        metrics: {
          sampleCount: 0, timeOnTargetPct: 0, avgErrorDeg: 0,
          avgAbsErrXDeg: 0, avgAbsErrYDeg: 0, lagBiasDeg: 0,
          jitterIndex: 0, zeroCrossingsPerSec: 0, kills: this.switchKills.length,
          avgSwitchTtkMs: 0, score: 0,
        },
        samplesPreview: [],
      };
    }

    let onCount = 0, sumErr = 0, sumAbsX = 0, sumAbsY = 0, sumLeadLag = 0, zeroCrossings = 0, sumAbsDiffErr = 0;
    for (let i = 0; i < s.length; i++) {
      if (s[i].onTarget) onCount++;
      sumErr += s[i].radialErrDeg;
      sumAbsX += Math.abs(s[i].errYawDeg);
      sumAbsY += Math.abs(s[i].errPitchDeg);
      sumLeadLag += s[i].signedLeadLagDeg;
      if (i > 0) {
        const prev = s[i - 1].errYawDeg;
        const cur = s[i].errYawDeg;
        if ((prev < -0.2 && cur > 0.2) || (prev > 0.2 && cur < -0.2)) zeroCrossings++;
        sumAbsDiffErr += Math.abs(cur - prev);
      }
    }

    const timeOnTargetPct = (onCount / s.length) * 100;
    const avgErrorDeg = sumErr / s.length;
    const avgAbsErrXDeg = sumAbsX / s.length;
    const avgAbsErrYDeg = sumAbsY / s.length;
    const lagBiasDeg = sumLeadLag / s.length;
    const zeroCrossingsPerSec = zeroCrossings / Math.max(1, durationSec);
    const avgDeltaErr = sumAbsDiffErr / Math.max(1, s.length - 1);
    const jitterIndex = Number((avgDeltaErr * 4.5 + zeroCrossingsPerSec * 0.45).toFixed(2));

    const kills = this.switchKills.length;
    const avgSwitchTtkMs =
      kills > 0 ? Math.round(this.switchKills.reduce((a, k) => a + k.ttkMs, 0) / kills) : 0;

    let score = Math.round(
      Math.max(0, Math.min(100, timeOnTargetPct * 0.8 + Math.max(0, 20 - avgErrorDeg * 4)))
    );
    if (this.drill === 'target_switch') {
      score = Math.round(Math.max(0, Math.min(100, timeOnTargetPct * 0.55 + Math.min(45, kills * 2.6))));
    }

    const preview = [];
    const step = Math.max(1, Math.floor(s.length / 90));
    for (let i = 0; i < s.length; i += step) preview.push(s[i]);

    return {
      drill: this.drill,
      durationSec: Number(durationSec.toFixed(1)),
      metrics: {
        sampleCount: s.length,
        timeOnTargetPct: Number(timeOnTargetPct.toFixed(1)),
        avgErrorDeg: Number(avgErrorDeg.toFixed(2)),
        avgAbsErrXDeg: Number(avgAbsErrXDeg.toFixed(2)),
        avgAbsErrYDeg: Number(avgAbsErrYDeg.toFixed(2)),
        lagBiasDeg: Number(lagBiasDeg.toFixed(2)),
        jitterIndex,
        zeroCrossingsPerSec: Number(zeroCrossingsPerSec.toFixed(2)),
        kills,
        avgSwitchTtkMs,
        score,
      },
      switchKills: this.switchKills,
      samplesPreview: preview,
    };
  }

  _summarizeFlicks(durationSec) {
    const atts = this.attempts;
    const shots = this.rawShots;

    const totalTargets = atts.length;
    const targetsHit = atts.filter((a) => a.hit).length;
    const totalShots = shots.length;
    const hitShots = shots.filter((s) => s.isHit).length;
    const headshots = shots.filter((s) => s.isHeadshot).length;
    const accuracyPct = totalShots > 0 ? (hitShots / totalShots) * 100 : 0;

    const overshoots = atts.filter((a) => a.classification === 'overshoot');
    const undershoots = atts.filter((a) => a.classification === 'undershoot');
    const cleans = atts.filter((a) => a.classification === 'clean');

    const overshootRatePct = totalTargets > 0 ? (overshoots.length / totalTargets) * 100 : 0;
    const undershootRatePct = totalTargets > 0 ? (undershoots.length / totalTargets) * 100 : 0;
    const cleanRatePct = totalTargets > 0 ? (cleans.length / totalTargets) * 100 : 0;

    const avgOvershootDeg =
      overshoots.length > 0 ? overshoots.reduce((a, x) => a + x.maxOvershootDeg, 0) / overshoots.length : 0;
    const avgUndershootDeg =
      undershoots.length > 0 ? undershoots.reduce((a, x) => a + x.undershootStopDeg, 0) / undershoots.length : 0;

    const avgMicroCorrections =
      totalTargets > 0 ? atts.reduce((a, x) => a + x.microCorrections, 0) / totalTargets : 0;

    const killed = atts.filter((a) => a.killMs !== null);
    const avgTtkMs = killed.length > 0 ? killed.reduce((a, x) => a + x.killMs, 0) / killed.length : 0;
    const firstClicks = atts.filter((a) => a.firstClickMs !== null);
    const avgFirstClickMs = firstClicks.length > 0 ? firstClicks.reduce((a, x) => a + x.firstClickMs, 0) / firstClicks.length : 0;

    const avgRadialErrorDeg = totalShots > 0 ? shots.reduce((a, s) => a + s.radialErrDeg, 0) / totalShots : 0;
    const avgAbsErrXDeg = totalShots > 0 ? shots.reduce((a, s) => a + Math.abs(s.errYawDeg), 0) / totalShots : 0;
    const avgAbsErrYDeg = totalShots > 0 ? shots.reduce((a, s) => a + Math.abs(s.errPitchDeg), 0) / totalShots : 0;
    const avgAlongBiasDeg = totalShots > 0 ? shots.reduce((a, s) => a + s.clickAlongDeg, 0) / totalShots : 0;
    const avgPathEfficiency = totalTargets > 0 ? atts.reduce((a, x) => a + x.pathEfficiency, 0) / totalTargets : 1;

    const initialFlickAccPct =
      totalTargets > 0 ? (atts.filter((a) => a.initialFlickLanded).length / totalTargets) * 100 : 0;
    const stoppingStabilityAvg =
      totalTargets > 0 ? atts.reduce((a, x) => a + (x.stoppingStability ?? 80), 0) / totalTargets : 0;
    const targetsPerSec = durationSec > 0.5 ? targetsHit / durationSec : 0;

    const buckets = {};
    for (const b of ['micro', 'medium', 'wide', 'extreme', 'turn180', 'aerial', 'strafe', 'pokeball', 'sixshot']) {
      const sub = atts.filter((a) => a.bucket === b);
      if (sub.length === 0) continue;
      buckets[b] = {
        count: sub.length,
        overshootPct: Number(((sub.filter((x) => x.classification === 'overshoot').length / sub.length) * 100).toFixed(1)),
        undershootPct: Number(((sub.filter((x) => x.classification === 'undershoot').length / sub.length) * 100).toFixed(1)),
        avgTtkMs: Math.round(
          sub.filter((x) => x.killMs).reduce((a, x) => a + x.killMs, 0) / Math.max(1, sub.filter((x) => x.killMs).length)
        ),
        avgMicro: Number((sub.reduce((a, x) => a + x.microCorrections, 0) / sub.length).toFixed(2)),
      };
    }

    const adsAttempts = atts.filter((a) => a.requireAds || a.wasAdsOnKill);
    const adsSummary =
      adsAttempts.length > 0
        ? {
            count: adsAttempts.length,
            overshootPct: Number(((adsAttempts.filter((x) => x.classification === 'overshoot').length / adsAttempts.length) * 100).toFixed(1)),
            undershootPct: Number(((adsAttempts.filter((x) => x.classification === 'undershoot').length / adsAttempts.length) * 100).toFixed(1)),
            avgOvershootDeg: Number((adsAttempts.reduce((a, x) => a + x.maxOvershootDeg, 0) / adsAttempts.length).toFixed(2)),
            avgUndershootDeg: Number((adsAttempts.reduce((a, x) => a + x.undershootStopDeg, 0) / adsAttempts.length).toFixed(2)),
            avgTtkMs: Math.round(adsAttempts.filter((x) => x.killMs).reduce((a, x) => a + x.killMs, 0) / Math.max(1, adsAttempts.filter((x) => x.killMs).length)),
          }
        : null;

    const speedBonus = avgTtkMs > 0 ? Math.max(0, Math.min(30, (1250 - avgTtkMs) / 30)) : 0;
    const score = Math.round(
      Math.max(0, Math.min(100, accuracyPct * 0.44 + cleanRatePct * 0.20 + stoppingStabilityAvg * 0.14 + speedBonus * 0.74))
    );

    return {
      drill: this.drill,
      durationSec: Number(durationSec.toFixed(1)),
      metrics: {
        totalTargets,
        targetsHit,
        totalShots,
        hitShots,
        headshots,
        accuracyPct: Number(accuracyPct.toFixed(1)),
        overshootRatePct: Number(overshootRatePct.toFixed(1)),
        undershootRatePct: Number(undershootRatePct.toFixed(1)),
        cleanRatePct: Number(cleanRatePct.toFixed(1)),
        avgOvershootDeg: Number(avgOvershootDeg.toFixed(2)),
        avgUndershootDeg: Number(avgUndershootDeg.toFixed(2)),
        avgMicroCorrections: Number(avgMicroCorrections.toFixed(2)),
        avgTtkMs: Math.round(avgTtkMs),
        avgFirstClickMs: Math.round(avgFirstClickMs),
        avgRadialErrorDeg: Number(avgRadialErrorDeg.toFixed(2)),
        avgAbsErrXDeg: Number(avgAbsErrXDeg.toFixed(2)),
        avgAbsErrYDeg: Number(avgAbsErrYDeg.toFixed(2)),
        avgAlongBiasDeg: Number(avgAlongBiasDeg.toFixed(2)),
        avgPathEfficiency: Number(avgPathEfficiency.toFixed(3)),
        pathStraightnessPct: Math.round(avgPathEfficiency * 100),
        initialFlickAccPct: Number(initialFlickAccPct.toFixed(1)),
        stoppingStability: Math.round(stoppingStabilityAvg),
        targetsPerSec: Number(targetsPerSec.toFixed(2)),
        score,
        buckets,
        adsSummary,
      },
      attempts: atts,
      shots: shots.slice(-140),
    };
  }
}
