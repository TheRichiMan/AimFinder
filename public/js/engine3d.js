// Upgraded 3D FPS & TPS Aim Engine
// Supports: Pointer Lock 1:1 cm/360°, Y-Axis Ratio, WASD+Jump Movement,
// Custom Crosshair, Sensitivity Randomizer, Fullscreen, Blind Sweep,
// Strafe-Click, Target Switching (3 concurrent HP targets), Aerial Vertical Targets,
// and Raw DPI Ruler Calibration.

import { degPerCount, degToRad, radToDeg, zoomedHfov } from './games.js';
import { TelemetrySession } from './telemetry.js';

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function wrapDeg(deg) {
  return (((deg + 180) % 360) + 360) % 360 - 180;
}

class SoundFX {
  constructor() {
    this.ctx = null;
    this.enabled = true;
  }

  _ensure() {
    if (!this.enabled) return null;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  playTone(freq, dur = 0.06, type = 'sine', gainVal = 0.12, freqEnd = null) {
    const ctx = this._ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (freqEnd) osc.frequency.exponentialRampToValueAtTime(freqEnd, now + dur);
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur);
  }

  hit(isHeadshot = false) {
    if (isHeadshot) this.playTone(1240, 0.085, 'triangle', 0.16, 1820);
    else this.playTone(760, 0.055, 'triangle', 0.13, 980);
  }

  kill() {
    this.playTone(620, 0.08, 'triangle', 0.15, 1180);
  }

  miss() {
    this.playTone(210, 0.065, 'sawtooth', 0.06, 130);
  }

  trackTick() {
    this.playTone(940, 0.022, 'sine', 0.042);
  }

  turnCue() {
    this.playTone(440, 0.09, 'sine', 0.12, 660);
  }

  complete() {
    this.playTone(523.25, 0.12, 'triangle', 0.12);
    setTimeout(() => this.playTone(659.25, 0.12, 'triangle', 0.12), 90);
    setTimeout(() => this.playTone(783.99, 0.22, 'triangle', 0.14), 180);
  }
}

export class AimEngine3D {
  constructor(canvas, callbacks = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.cb = callbacks;
    this.sfx = new SoundFX();

    // Camera & Player state
    this.yawDeg = 0;
    this.pitchDeg = 0;
    this.playerPos = { x: 0, y: 0, z: 0 };
    this.playerVel = { x: 0, y: 0, z: 0 };
    this.keys = { w: false, a: false, s: false, d: false, space: false };
    this.lmbHeld = false;

    // Runtime configuration
    this.config = {
      game: 'hunt',
      pov: 'fps',
      tpsSide: 'right',
      fov: 100,
      dpi: 1600,
      cm360: 38,
      yRatio: 1.0, // Vertical sensitivity ratio relative to horizontal
      adsMultiplier: 0.8,
      zoomFactor: 1.25,
      adsMode: 'hold',
      targetStyle: 'orb',
      wasdEnabled: false,
      randomizerEnabled: false,
      randomizerPct: 18,
      invertY: false,
      crosshair: {
        style: 'cross_dot', // 'cross' | 'cross_dot' | 'dot' | 'circle_dot'
        color: '#22d3ee',
        thickness: 2,
        length: 9,
        gap: 5,
        outline: true,
      },
    };

    // Blind Sweep override
    this.blindMode = false;
    this.blindCm360 = null;
    this.blindLabel = '';

    // Ruler calibration mode
    this.calibrating = false;
    this.calCountsX = 0;
    this.calCountsY = 0;
    this.calPeakSpeed = 0;

    // ADS state
    this.isADS = false;
    this.adsBlend = 0;

    // Drill state
    this.state = 'idle'; // 'idle' | 'running' | 'paused'
    this.drill = 'flicks';
    this.targetQuota = 24;
    this.targetsCleared = 0;
    this.drillDurationSec = 22;
    this.drillStartTime = 0;
    this.lastFrameTime = performance.now();
    this.lastTrackTickTime = 0;
    this.lastMouseSpeed = 0;
    this.recentHitMarker = { active: false, time: 0, hit: false, headshot: false, text: '' };
    this.impactRings = [];

    // Active targets (single `target` OR multi `targets` for Target Switching)
    this.target = null;
    this.targets = [];
    this.turnPhase = 'front';
    this.flickSequenceIndex = 0;

    this.telemetry = null;
    this._rafId = null;

    this._bindEvents();
    this.resize();
    this._startLoop();
  }

  setConfig(partial) {
    if (partial.crosshair) {
      this.config.crosshair = { ...this.config.crosshair, ...partial.crosshair };
      const { crosshair, ...rest } = partial;
      this.config = { ...this.config, ...rest };
    } else {
      this.config = { ...this.config, ...partial };
    }
  }

  getEffectiveCm360() {
    let base = this.blindMode && this.blindCm360 ? this.blindCm360 : this.config.cm360;
    if (!this.blindMode && this.config.randomizerEnabled && this.state === 'running') {
      const t = (performance.now() - this.drillStartTime) / 1000;
      const pct = clamp(this.config.randomizerPct || 15, 5, 35) / 100;
      const wave = Math.sin(t * 0.72) * 0.65 + Math.sin(t * 1.43) * 0.35;
      base = base * (1 + wave * pct);
    }
    return base;
  }

  resize() {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = Math.max(320, Math.floor(rect.width));
    this.height = Math.max(240, Math.floor(rect.height));
    this.canvas.width = Math.floor(this.width * dpr);
    this.canvas.height = Math.floor(this.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  _bindEvents() {
    window.addEventListener('resize', () => this.resize());
    document.addEventListener('fullscreenchange', () => {
      setTimeout(() => this.resize(), 60);
    });

    document.addEventListener('pointerlockchange', () => {
      const locked = document.pointerLockElement === this.canvas;
      if (this.cb.onLockChange) this.cb.onLockChange(locked);
      if (!locked && this.state === 'running') {
        this.pauseDrill();
      }
      if (!locked && this.calibrating) {
        this.stopRulerCalibration(false);
      }
    });

    document.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement !== this.canvas) return;

      const mx = e.movementX || 0;
      const my = e.movementY || 0;
      if (Math.abs(mx) > 700 || Math.abs(my) > 700) return;

      if (this.calibrating) {
        this.calCountsX += mx;
        this.calCountsY += my;
        const now = performance.now();
        const dt = Math.max(0.001, (now - (this._lastCalTs || now - 8)) / 1000);
        this._lastCalTs = now;
        const spd = Math.abs(mx) / dt;
        if (spd > this.calPeakSpeed) this.calPeakSpeed = spd;
        if (this.cb.onCalUpdate) {
          this.cb.onCalUpdate({
            countsX: this.calCountsX,
            countsY: this.calCountsY,
            peakCountsPerSec: Math.round(this.calPeakSpeed),
          });
        }
        return;
      }

      if (this.state !== 'running') return;

      const effCm = this.getEffectiveCm360();
      const dpc = degPerCount(effCm, this.config.dpi);
      const mult = this.isADS ? this.config.adsMultiplier : 1.0;
      const yRatio = clamp(this.config.yRatio || 1.0, 0.4, 1.8);

      const dYaw = mx * dpc * mult;
      const dPitch = -my * dpc * mult * yRatio * (this.config.invertY ? -1 : 1);

      this.yawDeg = wrapDeg(this.yawDeg + dYaw);
      this.pitchDeg = clamp(this.pitchDeg + dPitch, -82, 82);

      const now = performance.now();
      const dt = Math.max(0.002, (now - (this._lastMoveTs || now - 8)) / 1000);
      this._lastMoveTs = now;
      this.lastMouseSpeed = Math.hypot(dYaw, dPitch) / dt;

      if (this.telemetry && this.drill !== 'tracking' && this.drill !== 'target_switch') {
        this.telemetry.sampleMotion(this.yawDeg, this.pitchDeg, this.isADS, this.lastMouseSpeed);
      }
    });

    this.canvas.addEventListener('mousedown', (e) => {
      if (this.calibrating && e.button === 0) {
        this.stopRulerCalibration(true);
        return;
      }
      if (this.state !== 'running') return;
      if (document.pointerLockElement !== this.canvas) {
        this.requestLock();
        return;
      }
      if (e.button === 0) {
        this.lmbHeld = true;
        this._handlePrimaryClick();
      } else if (e.button === 2) {
        if (this.config.adsMode === 'toggle') this.isADS = !this.isADS;
        else this.isADS = true;
      }
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.lmbHeld = false;
      if (e.button === 2 && this.config.adsMode === 'hold') this.isADS = false;
    });

    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyW') this.keys.w = true;
      if (e.code === 'KeyA') this.keys.a = true;
      if (e.code === 'KeyS') this.keys.s = true;
      if (e.code === 'KeyD') this.keys.d = true;
      if (e.code === 'Space') {
        this.keys.space = true;
        if (this.state === 'running' && this.config.wasdEnabled) e.preventDefault();
      }
      if (e.code === 'KeyR' && this.state === 'running' && !this.blindMode) {
        this.startDrill(this.drill, {
          targetQuota: this.targetQuota,
          durationSec: this.drillDurationSec,
        });
      }
    });

    window.addEventListener('keyup', (e) => {
      if (e.code === 'KeyW') this.keys.w = false;
      if (e.code === 'KeyA') this.keys.a = false;
      if (e.code === 'KeyS') this.keys.s = false;
      if (e.code === 'KeyD') this.keys.d = false;
      if (e.code === 'Space') this.keys.space = false;
    });
  }

  requestLock() {
    if (this.canvas.requestPointerLock) {
      try {
        const res = this.canvas.requestPointerLock({ unadjustedMovement: true });
        if (res && typeof res.catch === 'function') {
          res.catch(() => this.canvas.requestPointerLock());
        }
      } catch {
        this.canvas.requestPointerLock();
      }
    }
  }

  exitLock() {
    if (document.pointerLockElement === this.canvas && document.exitPointerLock) {
      document.exitPointerLock();
    }
  }

  // Ruler DPI calibration helper
  startRulerCalibration() {
    this.abortDrill();
    this.calibrating = true;
    this.calCountsX = 0;
    this.calCountsY = 0;
    this.calPeakSpeed = 0;
    this._lastCalTs = performance.now();
    this.requestLock();
  }

  stopRulerCalibration(committed = true) {
    if (!this.calibrating) return;
    this.calibrating = false;
    this.exitLock();
    if (this.cb.onCalFinish) {
      this.cb.onCalFinish({
        committed,
        countsX: this.calCountsX,
        countsY: this.calCountsY,
        peakCountsPerSec: Math.round(this.calPeakSpeed),
      });
    }
  }

  startDrill(drill, options = {}) {
    this.calibrating = false;
    this.drill = drill;
    this.blindMode = Boolean(options.blindMode);
    this.blindCm360 = options.blindCm360 || null;
    this.blindLabel = options.blindLabel || '';

    const defaultQuota =
      drill === 'turn180' ? 12 : drill === 'fov' ? 18 : drill === 'strafe_click' || drill === 'aerial' ? 20 : 24;
    this.targetQuota = options.targetQuota || defaultQuota;
    this.drillDurationSec = options.durationSec || (drill === 'target_switch' ? 26 : 22);
    this.targetsCleared = 0;
    this.flickSequenceIndex = 0;
    this.turnPhase = 'front';
    this.yawDeg = 0;
    this.pitchDeg = 0;
    this.playerPos = { x: 0, y: 0, z: 0 };
    this.playerVel = { x: 0, y: 0, z: 0 };
    this.isADS = false;
    this.adsBlend = 0;
    this.lmbHeld = false;
    this.impactRings = [];
    this.targets = [];
    this.target = null;
    this.drillStartTime = performance.now();
    this.state = 'running';

    const runConfig = {
      ...this.config,
      cm360: this.blindMode && this.blindCm360 ? this.blindCm360 : this.config.cm360,
      blindMode: this.blindMode,
    };

    this.telemetry = new TelemetrySession(drill, runConfig);
    if (drill === 'target_switch') {
      for (let i = 0; i < 3; i++) this.targets.push(this._makeSwitchTarget(i));
    } else {
      this._spawnNextTarget();
    }

    this.requestLock();
    if (this.cb.onStateChange) this.cb.onStateChange('running');
  }

  resumeDrill() {
    if (this.state === 'paused') {
      this.state = 'running';
      this.requestLock();
      if (this.cb.onStateChange) this.cb.onStateChange('running');
    }
  }

  pauseDrill() {
    if (this.state === 'running') {
      this.state = 'paused';
      this.isADS = false;
      this.lmbHeld = false;
      if (this.cb.onStateChange) this.cb.onStateChange('paused');
    }
  }

  abortDrill() {
    this.state = 'idle';
    this.blindMode = false;
    this.blindCm360 = null;
    this.isADS = false;
    this.lmbHeld = false;
    this.target = null;
    this.targets = [];
    this.telemetry = null;
    this.exitLock();
    if (this.cb.onStateChange) this.cb.onStateChange('idle');
  }

  _completeDrill() {
    this.state = 'idle';
    this.isADS = false;
    this.lmbHeld = false;
    const wasBlind = this.blindMode;
    const usedBlindCm = this.blindCm360;
    this.blindMode = false;
    this.blindCm360 = null;
    this.exitLock();
    this.sfx.complete();
    const summary = this.telemetry ? this.telemetry.finish() : null;
    if (summary) {
      summary.blindMode = wasBlind;
      if (usedBlindCm) summary.blindCm360 = usedBlindCm;
    }
    this.target = null;
    this.targets = [];
    if (this.cb.onStateChange) this.cb.onStateChange('idle');
    if (this.cb.onComplete && summary) this.cb.onComplete(summary);
  }

  _getCameraBasis() {
    const yaw = degToRad(this.yawDeg);
    const pitch = degToRad(this.pitchDeg);

    const cp = Math.cos(pitch);
    const sp = Math.sin(pitch);
    const sy = Math.sin(yaw);
    const cy = Math.cos(yaw);

    const forward = { x: sy * cp, y: sp, z: cy * cp };
    const right = { x: cy, y: 0, z: -sy };
    const up = { x: -sy * sp, y: cp, z: -cy * sp };

    const eyePos = {
      x: this.playerPos.x,
      y: this.playerPos.y + 1.72,
      z: this.playerPos.z,
    };

    let camPos = eyePos;
    if (this.config.pov === 'tps') {
      const sideSign = this.config.tpsSide === 'left' ? -1 : 1;
      const distBack = 2.65 - this.adsBlend * 1.15;
      const shoulderOffset = (0.72 - this.adsBlend * 0.2) * sideSign;
      const upOffset = 0.28;
      camPos = {
        x: eyePos.x - forward.x * distBack + right.x * shoulderOffset + up.x * upOffset,
        y: eyePos.y - forward.y * distBack + up.y * upOffset,
        z: eyePos.z - forward.z * distBack + right.z * shoulderOffset + up.z * upOffset,
      };
    }

    return { camPos, eyePos, forward, right, up };
  }

  _getCurrentHfovDeg() {
    const base = this.config.fov;
    if (this.adsBlend <= 0.001) return base;
    const zHfov = zoomedHfov(base, this.config.zoomFactor);
    return base + (zHfov - base) * this.adsBlend;
  }

  _projectPoint(worldPt, basis, hfovDeg) {
    const dx = worldPt.x - basis.camPos.x;
    const dy = worldPt.y - basis.camPos.y;
    const dz = worldPt.z - basis.camPos.z;

    const camX = dx * basis.right.x + dy * basis.right.y + dz * basis.right.z;
    const camY = dx * basis.up.x + dy * basis.up.y + dz * basis.up.z;
    const camZ = dx * basis.forward.x + dy * basis.forward.y + dz * basis.forward.z;

    if (camZ <= 0.15) return null;

    const focal = (this.width * 0.5) / Math.tan(degToRad(hfovDeg / 2));
    const sx = this.width * 0.5 + (camX / camZ) * focal;
    const sy = this.height * 0.5 - (camY / camZ) * focal;
    return { sx, sy, depth: camZ, focal };
  }

  _dirToWorld(yawDeg, pitchDeg, dist) {
    const y = degToRad(yawDeg);
    const p = degToRad(pitchDeg);
    const cp = Math.cos(p);
    return {
      x: this.playerPos.x + Math.sin(y) * cp * dist,
      y: this.playerPos.y + 1.72 + Math.sin(p) * dist,
      z: this.playerPos.z + Math.cos(y) * cp * dist,
    };
  }

  _cameraAnglesToWorld(worldPt, basis) {
    const dx = worldPt.x - basis.camPos.x;
    const dy = worldPt.y - basis.camPos.y;
    const dz = worldPt.z - basis.camPos.z;
    const horiz = Math.hypot(dx, dz);
    return {
      yawDeg: radToDeg(Math.atan2(dx, dz)),
      pitchDeg: radToDeg(Math.atan2(dy, Math.max(0.001, horiz))),
      dist: Math.hypot(dx, dy, dz),
    };
  }

  _makeSwitchTarget(slot) {
    const dist = 16 + Math.random() * 8;
    const yawDeg = -34 + slot * 34 + (Math.random() - 0.5) * 14;
    const pitchDeg = -4 + Math.random() * 14;
    return {
      kind: 'switch_orb',
      yawDeg,
      pitchDeg,
      dist,
      velYaw: (Math.random() < 0.5 ? -1 : 1) * (12 + Math.random() * 14),
      velPitch: (Math.random() - 0.5) * 8,
      nextDirChange: performance.now() + 900 + Math.random() * 1400,
      radiusMeters: 0.62,
      hp: 100,
      maxHp: 100,
      worldPos: this._dirToWorld(yawDeg, pitchDeg, dist),
      isHovered: false,
    };
  }

  _spawnNextTarget() {
    const basis = this._getCameraBasis();

    if (this.drill === 'tracking') {
      const dist = 16;
      this.target = {
        kind: 'tracking',
        yawDeg: 0,
        pitchDeg: 0,
        dist,
        velYaw: 24,
        nextDirChange: performance.now() + 1400,
        radiusMeters: 0.44,
        heightMeters: 1.55,
        worldPos: this._dirToWorld(0, 0, dist),
      };
      return;
    }

    if (this.drill === 'strafe_click') {
      // Hunt: Showdown moving humanoid target (strafes unpredictably; click-timing headshot/bodyshot!)
      const dist = 18 + Math.random() * 12;
      const yawDeg = clamp(this.yawDeg + (Math.random() < 0.5 ? -1 : 1) * (10 + Math.random() * 20), -44, 44);
      const pitchDeg = (Math.random() - 0.5) * 6;
      const worldPos = this._dirToWorld(yawDeg, pitchDeg, dist);
      const ang = this._cameraAnglesToWorld(worldPos, basis);
      const radiusMeters = 0.48;
      const radiusDeg = radToDeg(Math.atan(radiusMeters / ang.dist));

      this.target = {
        kind: 'humanoid',
        moving: true,
        yawDeg,
        pitchDeg,
        dist,
        velYaw: (Math.random() < 0.5 ? -1 : 1) * (14 + Math.random() * 14),
        nextDirChange: performance.now() + 650 + Math.random() * 900,
        worldPos,
        radiusMeters,
        requireAds: false,
        bucket: 'strafe',
        is180: false,
      };

      this.telemetry.beginTargetAttempt({
        targetYawDeg: ang.yawDeg,
        targetPitchDeg: ang.pitchDeg,
        targetRadiusDeg: radiusDeg,
        distanceMeters: ang.dist,
        aimYawDeg: this.yawDeg,
        aimPitchDeg: this.pitchDeg,
        isAds: this.isADS,
        requireAds: false,
        is180: false,
        bucket: 'strafe',
      });
      return;
    }

    if (this.drill === 'aerial') {
      // High-verticality flying / arcing target (OW2 Pharah/Echo, Marvel Rivals Iron Man/Storm)
      const dist = 16 + Math.random() * 10;
      const yawDeg = clamp(this.yawDeg + (Math.random() - 0.5) * 46, -46, 46);
      const pitchDeg = 6 + Math.random() * 32; // Strong positive elevation
      const worldPos = this._dirToWorld(yawDeg, pitchDeg, dist);
      const ang = this._cameraAnglesToWorld(worldPos, basis);
      const radiusMeters = 0.56;
      const radiusDeg = radToDeg(Math.atan(radiusMeters / ang.dist));

      this.target = {
        kind: 'orb',
        aerial: true,
        yawDeg,
        pitchDeg,
        basePitch: pitchDeg,
        dist,
        velYaw: (Math.random() < 0.5 ? -1 : 1) * (10 + Math.random() * 14),
        phase: Math.random() * Math.PI * 2,
        worldPos,
        radiusMeters,
        requireAds: false,
        bucket: 'aerial',
        is180: false,
      };

      this.telemetry.beginTargetAttempt({
        targetYawDeg: ang.yawDeg,
        targetPitchDeg: ang.pitchDeg,
        targetRadiusDeg: radiusDeg,
        distanceMeters: ang.dist,
        aimYawDeg: this.yawDeg,
        aimPitchDeg: this.pitchDeg,
        isAds: this.isADS,
        requireAds: false,
        is180: false,
        bucket: 'aerial',
      });
      return;
    }

    if (this.drill === 'turn180') {
      const isBack = this.turnPhase === 'back';
      const baseYaw = isBack
        ? wrapDeg(this.yawDeg + 180 + (Math.random() - 0.5) * 18)
        : (Math.random() - 0.5) * 16;
      const pitch = (Math.random() - 0.5) * 8;
      const dist = 14 + Math.random() * 6;
      const radiusMeters = 0.65;
      const worldPos = this._dirToWorld(baseYaw, pitch, dist);
      const ang = this._cameraAnglesToWorld(worldPos, basis);
      const radiusDeg = radToDeg(Math.atan(radiusMeters / ang.dist));

      this.target = {
        kind: 'orb',
        worldPos,
        radiusMeters,
        dist: ang.dist,
        requireAds: false,
        bucket: isBack ? 'turn180' : 'medium',
        is180: isBack,
      };

      if (isBack) this.sfx.turnCue();
      this.turnPhase = isBack ? 'front' : 'back';

      this.telemetry.beginTargetAttempt({
        targetYawDeg: ang.yawDeg,
        targetPitchDeg: ang.pitchDeg,
        targetRadiusDeg: radiusDeg,
        distanceMeters: ang.dist,
        aimYawDeg: this.yawDeg,
        aimPitchDeg: this.pitchDeg,
        isAds: this.isADS,
        requireAds: false,
        is180: isBack,
        bucket: this.target.bucket,
      });
      return;
    }

    // Flicks, ADS Finder, or FOV Finder
    const pattern = ['micro', 'medium', 'wide', 'micro', 'medium', 'wide'];
    const bucket = pattern[this.flickSequenceIndex % pattern.length];
    this.flickSequenceIndex++;

    let requireAds = false;
    let dist = 16 + Math.random() * 8;
    let radiusMeters = 0.52;
    let angleRange = [14, 26];

    if (this.drill === 'ads') {
      requireAds = true;
      dist = 24 + Math.random() * 14;
      radiusMeters = 0.42 / Math.sqrt(Math.max(1, this.config.zoomFactor / 1.25));
      const zoomedView = zoomedHfov(this.config.fov, this.config.zoomFactor);
      const maxSpan = Math.min(34, zoomedView * 0.42);
      if (bucket === 'micro') angleRange = [3, Math.min(7, maxSpan * 0.35)];
      else if (bucket === 'medium') angleRange = [7, Math.min(14, maxSpan * 0.65)];
      else angleRange = [12, Math.max(15, maxSpan)];
    } else if (this.drill === 'fov') {
      dist = 18 + Math.random() * 12;
      radiusMeters = 0.48;
      if (bucket === 'micro') angleRange = [6, 12];
      else if (bucket === 'medium') angleRange = [16, 26];
      else angleRange = [30, Math.min(44, this.config.fov * 0.44)];
    } else {
      if (bucket === 'micro') {
        angleRange = [6, 12];
        radiusMeters = 0.42;
      } else if (bucket === 'medium') {
        angleRange = [15, 27];
        radiusMeters = 0.52;
      } else {
        angleRange = [30, 46];
        radiusMeters = 0.62;
      }
    }

    const stepMag = angleRange[0] + Math.random() * (angleRange[1] - angleRange[0]);
    let targetYaw = 0;
    let targetPitch = 0;

    for (let tries = 0; tries < 12; tries++) {
      const dirAngle = Math.random() * Math.PI * 2;
      const candYaw = wrapDeg(this.yawDeg + Math.cos(dirAngle) * stepMag);
      const candPitch = clamp(this.pitchDeg + Math.sin(dirAngle) * stepMag * 0.48, -16, 22);
      if (Math.abs(candYaw) <= 58) {
        targetYaw = candYaw;
        targetPitch = candPitch;
        break;
      }
      const signToCenter = this.yawDeg > 0 ? -1 : 1;
      targetYaw = wrapDeg(this.yawDeg + signToCenter * stepMag * 0.9);
      targetPitch = clamp((Math.random() - 0.5) * 16, -14, 18);
    }

    const worldPos = this._dirToWorld(targetYaw, targetPitch, dist);
    const ang = this._cameraAnglesToWorld(worldPos, basis);
    const radiusDeg = radToDeg(Math.atan(radiusMeters / ang.dist));

    this.target = {
      kind: this.config.targetStyle === 'humanoid' ? 'humanoid' : 'orb',
      worldPos,
      radiusMeters,
      dist: ang.dist,
      requireAds,
      bucket,
      is180: false,
    };

    this.telemetry.beginTargetAttempt({
      targetYawDeg: ang.yawDeg,
      targetPitchDeg: ang.pitchDeg,
      targetRadiusDeg: radiusDeg,
      distanceMeters: ang.dist,
      aimYawDeg: this.yawDeg,
      aimPitchDeg: this.pitchDeg,
      isAds: this.isADS,
      requireAds,
      is180: false,
      bucket,
    });
  }

  _rayHitsTarget(basis, t) {
    const toTarget = {
      x: t.worldPos.x - basis.camPos.x,
      y: t.worldPos.y - basis.camPos.y,
      z: t.worldPos.z - basis.camPos.z,
    };
    const proj =
      toTarget.x * basis.forward.x +
      toTarget.y * basis.forward.y +
      toTarget.z * basis.forward.z;

    if (proj <= 0) return { hit: false, headshot: false };

    const closestX = basis.camPos.x + basis.forward.x * proj;
    const closestY = basis.camPos.y + basis.forward.y * proj;
    const closestZ = basis.camPos.z + basis.forward.z * proj;

    if (t.kind === 'humanoid') {
      const dx = closestX - t.worldPos.x;
      const dz = closestZ - t.worldPos.z;
      const horizErr = Math.hypot(dx, dz);
      const dy = closestY - t.worldPos.y;
      const headR = t.radiusMeters * 0.56;
      const bodyR = t.radiusMeters * 0.88;
      if (Math.hypot(horizErr, dy - t.radiusMeters * 0.65) <= headR) {
        return { hit: true, headshot: true };
      }
      if (horizErr <= bodyR && dy >= -t.radiusMeters * 1.45 && dy <= t.radiusMeters * 0.45) {
        return { hit: true, headshot: false };
      }
      return { hit: false, headshot: false };
    }

    const distToRay = Math.hypot(
      closestX - t.worldPos.x,
      closestY - t.worldPos.y,
      closestZ - t.worldPos.z
    );
    if (distToRay <= t.radiusMeters) {
      return { hit: true, headshot: distToRay <= t.radiusMeters * 0.38 };
    }
    return { hit: false, headshot: false };
  }

  _handlePrimaryClick() {
    if (this.drill === 'tracking' || this.drill === 'target_switch') return;
    if (!this.target) return;

    const basis = this._getCameraBasis();
    const ang = this._cameraAnglesToWorld(this.target.worldPos, basis);
    this.telemetry.updateTargetAngles(ang.yawDeg, ang.pitchDeg);

    const { hit: isHit, headshot: isHeadshot } = this._rayHitsTarget(basis, this.target);
    const adsWarn = this.target.requireAds && !this.isADS;

    this.telemetry.recordClick(this.yawDeg, this.pitchDeg, this.isADS, isHit, isHeadshot);

    if (isHit) {
      this.sfx.hit(isHeadshot);
      this.targetsCleared++;
      this.recentHitMarker = {
        active: true,
        time: performance.now(),
        hit: true,
        headshot: isHeadshot,
        text: adsWarn ? 'ZÁSAH (drž pravé tlačítko pro ADS!)' : isHeadshot ? 'HEADSHOT / BULLSEYE' : 'ZÁSAH',
      };
      this.impactRings.push({ x: this.width / 2, y: this.height / 2, t: performance.now(), hit: true });

      if (this.targetsCleared >= this.targetQuota) this._completeDrill();
      else this._spawnNextTarget();
    } else {
      this.sfx.miss();
      const errYaw = wrapDeg(this.yawDeg - ang.yawDeg);
      const errPitch = this.pitchDeg - ang.pitchDeg;
      const errDeg = Math.hypot(errYaw, errPitch);
      this.recentHitMarker = {
        active: true,
        time: performance.now(),
        hit: false,
        headshot: false,
        text: `MIMO (${errDeg.toFixed(1)}°)`,
      };
      this.impactRings.push({ x: this.width / 2, y: this.height / 2, t: performance.now(), hit: false });
    }
  }

  _updatePlayerMovement(dt) {
    if (!this.config.wasdEnabled) {
      this.playerPos.x = 0;
      this.playerPos.y = 0;
      this.playerPos.z = 0;
      return;
    }

    const yaw = degToRad(this.yawDeg);
    const fwdX = Math.sin(yaw);
    const fwdZ = Math.cos(yaw);
    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);

    let inX = 0;
    let inZ = 0;
    if (this.keys.w) { inX += fwdX; inZ += fwdZ; }
    if (this.keys.s) { inX -= fwdX; inZ -= fwdZ; }
    if (this.keys.d) { inX += rightX; inZ += rightZ; }
    if (this.keys.a) { inX -= rightX; inZ -= rightZ; }

    const mag = Math.hypot(inX, inZ);
    const maxSpeed = 6.2; // realistic FPS strafe speed (m/s)
    if (mag > 0.01) {
      inX = (inX / mag) * maxSpeed;
      inZ = (inZ / mag) * maxSpeed;
    }

    const accel = 14;
    this.playerVel.x += (inX - this.playerVel.x) * Math.min(1, dt * accel);
    this.playerVel.z += (inZ - this.playerVel.z) * Math.min(1, dt * accel);

    // Jump & gravity
    if (this.keys.space && this.playerPos.y <= 0.01) {
      this.playerVel.y = 5.4;
    }
    this.playerVel.y -= 15.5 * dt;

    this.playerPos.x = clamp(this.playerPos.x + this.playerVel.x * dt, -9, 9);
    this.playerPos.z = clamp(this.playerPos.z + this.playerVel.z * dt, -9, 9);
    this.playerPos.y += this.playerVel.y * dt;
    if (this.playerPos.y < 0) {
      this.playerPos.y = 0;
      this.playerVel.y = 0;
    }
  }

  _update(dt) {
    const adsTarget = this.isADS ? 1 : 0;
    this.adsBlend += (adsTarget - this.adsBlend) * Math.min(1, dt * 16);

    if (this.state !== 'running') return;

    this._updatePlayerMovement(dt);

    const now = performance.now();
    const elapsedSec = (now - this.drillStartTime) / 1000;
    const basis = this._getCameraBasis();

    // Update moving single target for Strafe-Click & Aerial
    if (this.target && (this.target.moving || this.target.aerial)) {
      if (this.target.moving) {
        if (now >= this.target.nextDirChange) {
          this.target.velYaw = -Math.sign(this.target.velYaw || 1) * (13 + Math.random() * 16);
          this.target.nextDirChange = now + 550 + Math.random() * 950;
        }
        this.target.yawDeg += this.target.velYaw * dt;
        if (this.target.yawDeg > 42 || this.target.yawDeg < -42) {
          this.target.velYaw *= -1;
          this.target.yawDeg = clamp(this.target.yawDeg, -42, 42);
        }
      } else if (this.target.aerial) {
        this.target.yawDeg += this.target.velYaw * dt;
        if (this.target.yawDeg > 44 || this.target.yawDeg < -44) {
          this.target.velYaw *= -1;
          this.target.yawDeg = clamp(this.target.yawDeg, -44, 44);
        }
        this.target.pitchDeg = clamp(
          this.target.basePitch + Math.sin(elapsedSec * 2.5 + this.target.phase) * 9,
          4,
          46
        );
      }
      this.target.worldPos = {
        x: Math.sin(degToRad(this.target.yawDeg)) * Math.cos(degToRad(this.target.pitchDeg)) * this.target.dist,
        y: 1.72 + Math.sin(degToRad(this.target.pitchDeg)) * this.target.dist,
        z: Math.cos(degToRad(this.target.yawDeg)) * Math.cos(degToRad(this.target.pitchDeg)) * this.target.dist,
      };
      const ang = this._cameraAnglesToWorld(this.target.worldPos, basis);
      this.telemetry.updateTargetAngles(ang.yawDeg, ang.pitchDeg);
    }

    // Tracking drill
    if (this.drill === 'tracking' && this.target) {
      if (now >= this.target.nextDirChange) {
        const speeds = [18, 26, 34, 42];
        const nextSpeed = speeds[Math.floor(Math.random() * speeds.length)];
        const flip = Math.random() < 0.78 ? -1 : 1;
        this.target.velYaw = Math.sign(this.target.velYaw || 1) * flip * nextSpeed;
        this.target.nextDirChange = now + 700 + Math.random() * 1400;
      }

      this.target.yawDeg += this.target.velYaw * dt;
      if (this.target.yawDeg > 34 || this.target.yawDeg < -34) {
        this.target.yawDeg = clamp(this.target.yawDeg, -34, 34);
        this.target.velYaw *= -1;
      }
      this.target.pitchDeg = Math.sin(elapsedSec * 1.9) * 3.8;
      this.target.worldPos = {
        x: Math.sin(degToRad(this.target.yawDeg)) * Math.cos(degToRad(this.target.pitchDeg)) * this.target.dist,
        y: 1.72 + Math.sin(degToRad(this.target.pitchDeg)) * this.target.dist,
        z: Math.cos(degToRad(this.target.yawDeg)) * Math.cos(degToRad(this.target.pitchDeg)) * this.target.dist,
      };

      const ang = this._cameraAnglesToWorld(this.target.worldPos, basis);
      const errYaw = wrapDeg(this.yawDeg - ang.yawDeg);
      const errPitch = this.pitchDeg - ang.pitchDeg;
      const radialErr = Math.hypot(errYaw, errPitch);

      const radiusYawDeg = radToDeg(Math.atan(this.target.radiusMeters / ang.dist));
      const radiusPitchDeg = radToDeg(Math.atan((this.target.heightMeters * 0.5) / ang.dist));
      const onTarget = Math.abs(errYaw) <= radiusYawDeg && Math.abs(errPitch) <= radiusPitchDeg;
      this.target.isHovered = onTarget;

      const velSign = this.target.velYaw >= 0 ? 1 : -1;
      this.telemetry.sampleTracking({
        t: now - this.drillStartTime,
        onTarget,
        errYawDeg: errYaw,
        errPitchDeg: errPitch,
        radialErrDeg: radialErr,
        signedLeadLagDeg: errYaw * velSign,
        speedDegPerSec: this.lastMouseSpeed,
        isAds: this.isADS,
      });

      if (onTarget && now - this.lastTrackTickTime > 110) {
        this.sfx.trackTick();
        this.lastTrackTickTime = now;
      }

      if (elapsedSec >= this.drillDurationSec) this._completeDrill();
    }

    // Target Switching drill (3 concurrent targets with HP bars)
    if (this.drill === 'target_switch') {
      let closestAngErr = 999;
      let closestSample = null;
      let anyHit = false;

      for (let i = 0; i < this.targets.length; i++) {
        const t = this.targets[i];
        if (now >= t.nextDirChange) {
          t.velYaw = -Math.sign(t.velYaw || 1) * (10 + Math.random() * 16);
          t.velPitch = (Math.random() - 0.5) * 10;
          t.nextDirChange = now + 800 + Math.random() * 1300;
        }
        t.yawDeg += t.velYaw * dt;
        t.pitchDeg += t.velPitch * dt;
        if (t.yawDeg > 44 || t.yawDeg < -44) { t.velYaw *= -1; t.yawDeg = clamp(t.yawDeg, -44, 44); }
        if (t.pitchDeg > 22 || t.pitchDeg < -10) { t.velPitch *= -1; t.pitchDeg = clamp(t.pitchDeg, -10, 22); }

        t.worldPos = {
          x: Math.sin(degToRad(t.yawDeg)) * Math.cos(degToRad(t.pitchDeg)) * t.dist,
          y: 1.72 + Math.sin(degToRad(t.pitchDeg)) * t.dist,
          z: Math.cos(degToRad(t.yawDeg)) * Math.cos(degToRad(t.pitchDeg)) * t.dist,
        };

        const ang = this._cameraAnglesToWorld(t.worldPos, basis);
        const errYaw = wrapDeg(this.yawDeg - ang.yawDeg);
        const errPitch = this.pitchDeg - ang.pitchDeg;
        const radialErr = Math.hypot(errYaw, errPitch);
        const { hit } = this._rayHitsTarget(basis, t);
        t.isHovered = hit;

        if (radialErr < closestAngErr) {
          closestAngErr = radialErr;
          closestSample = {
            t: now - this.drillStartTime,
            onTarget: hit,
            errYawDeg: errYaw,
            errPitchDeg: errPitch,
            radialErrDeg: radialErr,
            signedLeadLagDeg: errYaw * (t.velYaw >= 0 ? 1 : -1),
            speedDegPerSec: this.lastMouseSpeed,
            isAds: this.isADS,
          };
        }

        // Apply damage if hovered (auto-beam on hover or LMB hold — works smoothly both ways, faster with LMB)
        if (hit) {
          anyHit = true;
          const dps = this.lmbHeld ? 210 : 155;
          t.hp -= dps * dt;
          if (now - this.lastTrackTickTime > 95) {
            this.sfx.trackTick();
            this.lastTrackTickTime = now;
          }
          if (t.hp <= 0) {
            this.sfx.kill();
            this.targetsCleared++;
            this.telemetry.recordSwitchKill();
            this.impactRings.push({ x: this.width / 2, y: this.height / 2, t: now, hit: true });
            this.recentHitMarker = { active: true, time: now, hit: true, headshot: true, text: `KILL #${this.targetsCleared}` };
            this.targets[i] = this._makeSwitchTarget(i);
          }
        }
      }

      if (closestSample) this.telemetry.sampleTracking(closestSample);
      if (elapsedSec >= this.drillDurationSec) this._completeDrill();
    }

    if (this.cb.onHudUpdate) {
      this.cb.onHudUpdate({
        state: this.state,
        drill: this.drill,
        targetsCleared: this.targetsCleared,
        targetQuota: this.targetQuota,
        elapsedSec,
        remainingSec: Math.max(0, this.drillDurationSec - elapsedSec),
        isADS: this.isADS,
        currentHfov: this._getCurrentHfovDeg(),
        yawDeg: this.yawDeg,
        pitchDeg: this.pitchDeg,
        blindMode: this.blindMode,
        blindLabel: this.blindLabel,
        effectiveCm360: this.getEffectiveCm360(),
      });
    }
  }

  _drawEnvironment(ctx, basis, hfovDeg) {
    const w = this.width;
    const h = this.height;

    const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
    skyGrad.addColorStop(0, '#070b14');
    skyGrad.addColorStop(0.5, '#0f172a');
    skyGrad.addColorStop(1, '#090d16');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, w, h);

    ctx.lineWidth = 1;
    const gridRadius = 48;
    const step = 4;

    for (let x = -gridRadius; x <= gridRadius; x += step) {
      const pts = [];
      for (let z = -gridRadius; z <= gridRadius; z += 4) {
        const p = this._projectPoint({ x, y: 0, z }, basis, hfovDeg);
        if (p) pts.push(p);
        else {
          if (pts.length > 1) this._strokePoly(ctx, pts, 'rgba(56, 189, 248, 0.10)');
          pts.length = 0;
        }
      }
      if (pts.length > 1) this._strokePoly(ctx, pts, 'rgba(56, 189, 248, 0.10)');
    }

    for (let z = -gridRadius; z <= gridRadius; z += step) {
      const pts = [];
      for (let x = -gridRadius; x <= gridRadius; x += 4) {
        const p = this._projectPoint({ x, y: 0, z }, basis, hfovDeg);
        if (p) pts.push(p);
        else {
          if (pts.length > 1) this._strokePoly(ctx, pts, z % 12 === 0 ? 'rgba(56, 189, 248, 0.18)' : 'rgba(56, 189, 248, 0.09)');
          pts.length = 0;
        }
      }
      if (pts.length > 1) this._strokePoly(ctx, pts, z % 12 === 0 ? 'rgba(56, 189, 248, 0.18)' : 'rgba(56, 189, 248, 0.09)');
    }

    const ringRadius = 42;
    for (const wy of [0, 3.6, 8.2]) {
      const pts = [];
      for (let deg = -180; deg <= 180; deg += 10) {
        const r = degToRad(deg);
        const p = this._projectPoint({ x: Math.sin(r) * ringRadius, y: wy, z: Math.cos(r) * ringRadius }, basis, hfovDeg);
        if (p) pts.push(p);
        else {
          if (pts.length > 1) this._strokePoly(ctx, pts, wy === 3.6 ? 'rgba(148, 163, 184, 0.22)' : 'rgba(148, 163, 184, 0.10)');
          pts.length = 0;
        }
      }
      if (pts.length > 1) this._strokePoly(ctx, pts, wy === 3.6 ? 'rgba(148, 163, 184, 0.22)' : 'rgba(148, 163, 184, 0.10)');
    }

    const labels = {
      0: 'FRONT 0°', 45: '45°', 90: 'RIGHT 90°', 135: '135°',
      180: 'BACK 180°', '-135': '-135°', '-90': 'LEFT -90°', '-45': '-45°',
    };

    ctx.font = '600 11px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    for (let deg = -180; deg < 180; deg += 15) {
      const r = degToRad(deg);
      const wx = Math.sin(r) * ringRadius;
      const wz = Math.cos(r) * ringRadius;
      const pBot = this._projectPoint({ x: wx, y: 0, z: wz }, basis, hfovDeg);
      const pTop = this._projectPoint({ x: wx, y: 8.2, z: wz }, basis, hfovDeg);
      if (pBot && pTop) {
        ctx.strokeStyle = deg % 90 === 0 ? 'rgba(56, 189, 248, 0.30)' : 'rgba(148, 163, 184, 0.10)';
        ctx.beginPath();
        ctx.moveTo(pBot.sx, pBot.sy);
        ctx.lineTo(pTop.sx, pTop.sy);
        ctx.stroke();

        const key = deg === -180 ? 180 : deg;
        if (labels[key]) {
          const pLbl = this._projectPoint({ x: wx, y: 4.5, z: wz }, basis, hfovDeg);
          if (pLbl && pLbl.sx > -40 && pLbl.sx < w + 40) {
            ctx.fillStyle = key === 180 ? 'rgba(251, 191, 36, 0.7)' : 'rgba(148, 163, 184, 0.55)';
            ctx.fillText(labels[key], pLbl.sx, pLbl.sy);
          }
        }
      }
    }
  }

  _strokePoly(ctx, pts, color) {
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.moveTo(pts[0].sx, pts[0].sy);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].sx, pts[i].sy);
    ctx.stroke();
  }

  _drawSingleTarget(ctx, t, basis, hfovDeg, showOffscreenArrow = true) {
    const proj = this._projectPoint(t.worldPos, basis, hfovDeg);
    const ang = this._cameraAnglesToWorld(t.worldPos, basis);
    const dYaw = wrapDeg(ang.yawDeg - this.yawDeg);
    const dPitch = ang.pitchDeg - this.pitchDeg;

    if (
      showOffscreenArrow &&
      (!proj || proj.sx < 24 || proj.sx > this.width - 24 || proj.sy < 24 || proj.sy > this.height - 24)
    ) {
      const dirAngle = Math.atan2(-dPitch, dYaw);
      const cx = this.width / 2;
      const cy = this.height / 2;
      const rad = Math.min(cx, cy) - 44;
      const ix = cx + Math.cos(dirAngle) * rad;
      const iy = cy + Math.sin(dirAngle) * rad;

      ctx.save();
      ctx.translate(ix, iy);
      ctx.rotate(dirAngle);
      ctx.fillStyle = t.is180 ? '#f59e0b' : '#38bdf8';
      ctx.beginPath();
      ctx.moveTo(14, 0);
      ctx.lineTo(-10, -9);
      ctx.lineTo(-5, 0);
      ctx.lineTo(-10, 9);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      ctx.fillStyle = t.is180 ? '#fbbf24' : '#7dd3fc';
      ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${Math.round(Math.hypot(dYaw, dPitch))}°`, ix, iy + 22);
      if (!proj) return;
    }

    if (!proj) return;

    const floorProj = this._projectPoint({ x: t.worldPos.x, y: 0.02, z: t.worldPos.z }, basis, hfovDeg);
    if (floorProj) {
      const sr = (t.radiusMeters / floorProj.depth) * floorProj.focal;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
      ctx.beginPath();
      ctx.ellipse(floorProj.sx, floorProj.sy, Math.max(4, sr * 1.1), Math.max(2, sr * 0.35), 0, 0, Math.PI * 2);
      ctx.fill();
    }

    const screenR = Math.max(4, (t.radiusMeters / proj.depth) * proj.focal);

    if (t.kind === 'tracking') {
      const screenH = Math.max(12, (t.heightMeters / proj.depth) * proj.focal);
      const x = proj.sx - screenR;
      const y = proj.sy - screenH * 0.5;
      const on = t.isHovered;

      ctx.save();
      ctx.shadowColor = on ? '#10b981' : '#f43f5e';
      ctx.shadowBlur = on ? 22 : 12;
      const grad = ctx.createLinearGradient(x, y, x + screenR * 2, y + screenH);
      if (on) { grad.addColorStop(0, '#34d399'); grad.addColorStop(1, '#059669'); }
      else { grad.addColorStop(0, '#fb7185'); grad.addColorStop(1, '#e11d48'); }
      ctx.fillStyle = grad;
      this._roundRect(ctx, x, y, screenR * 2, screenH, screenR);
      ctx.fill();

      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(proj.sx, proj.sy - screenH * 0.22, Math.max(3, screenR * 0.45), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (t.kind === 'humanoid') {
      const headProj = this._projectPoint(
        { x: t.worldPos.x, y: t.worldPos.y + t.radiusMeters * 0.65, z: t.worldPos.z },
        basis,
        hfovDeg
      );
      const headR = Math.max(3.5, screenR * 0.56);
      const bodyW = screenR * 1.65;
      const bodyH = screenR * 1.95;

      ctx.save();
      ctx.shadowColor = t.requireAds ? '#a855f7' : '#f43f5e';
      ctx.shadowBlur = 14;
      ctx.fillStyle = t.requireAds ? '#9333ea' : '#e11d48';
      this._roundRect(ctx, proj.sx - bodyW / 2, proj.sy - screenR * 0.35, bodyW, bodyH, bodyW * 0.32);
      ctx.fill();

      if (headProj) {
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.arc(headProj.sx, headProj.sy, headR, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      return;
    }

    // Standard orb / Aerial orb / Target Switch orb with HP bar
    ctx.save();
    const glowColor = t.kind === 'switch_orb'
      ? (t.isHovered ? '#34d399' : '#38bdf8')
      : t.aerial ? '#38bdf8' : t.is180 ? '#f59e0b' : t.requireAds ? '#c084fc' : '#f43f5e';
    ctx.shadowColor = glowColor;
    ctx.shadowBlur = 18;

    const grad = ctx.createRadialGradient(
      proj.sx - screenR * 0.3, proj.sy - screenR * 0.3, screenR * 0.1,
      proj.sx, proj.sy, screenR
    );
    if (t.kind === 'switch_orb') {
      if (t.isHovered) {
        grad.addColorStop(0, '#a7f3d0'); grad.addColorStop(0.55, '#10b981'); grad.addColorStop(1, '#065f46');
      } else {
        grad.addColorStop(0, '#bae6fd'); grad.addColorStop(0.55, '#0ea5e9'); grad.addColorStop(1, '#0c4a6e');
      }
    } else if (t.aerial) {
      grad.addColorStop(0, '#e0f2fe'); grad.addColorStop(0.55, '#0284c7'); grad.addColorStop(1, '#1e3a8a');
    } else if (t.is180) {
      grad.addColorStop(0, '#fef08a'); grad.addColorStop(0.55, '#f59e0b'); grad.addColorStop(1, '#92400e');
    } else if (t.requireAds) {
      grad.addColorStop(0, '#f5d0fe'); grad.addColorStop(0.55, '#a855f7'); grad.addColorStop(1, '#581c87');
    } else {
      grad.addColorStop(0, '#fecdd3'); grad.addColorStop(0.55, '#f43f5e'); grad.addColorStop(1, '#881337');
    }

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(proj.sx, proj.sy, screenR, 0, Math.PI * 2);
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
    ctx.lineWidth = Math.max(1, screenR * 0.08);
    ctx.beginPath();
    ctx.arc(proj.sx, proj.sy, screenR * 0.38, 0, Math.PI * 2);
    ctx.stroke();

    // HP bar above Target Switch orbs
    if (t.kind === 'switch_orb') {
      const barW = Math.max(28, screenR * 2.1);
      const barH = 5;
      const bx = proj.sx - barW / 2;
      const by = proj.sy - screenR - 11;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.fillRect(bx, by, barW, barH);
      ctx.fillStyle = t.isHovered ? '#34d399' : '#38bdf8';
      ctx.fillRect(bx, by, barW * Math.max(0, t.hp / t.maxHp), barH);
    }
    ctx.restore();
  }

  _drawTargets(ctx, basis, hfovDeg) {
    if (this.drill === 'target_switch') {
      // Depth-sort back to front
      const sorted = [...this.targets].sort((a, b) => {
        const da = Math.hypot(a.worldPos.x - basis.camPos.x, a.worldPos.z - basis.camPos.z);
        const db = Math.hypot(b.worldPos.x - basis.camPos.x, b.worldPos.z - basis.camPos.z);
        return db - da;
      });
      for (const t of sorted) this._drawSingleTarget(ctx, t, basis, hfovDeg, false);
    } else if (this.target) {
      this._drawSingleTarget(ctx, this.target, basis, hfovDeg, true);
    }
  }

  _drawTpsAvatar(ctx, basis, hfovDeg) {
    if (this.config.pov !== 'tps') return;
    const px = this.playerPos.x;
    const py = this.playerPos.y;
    const pz = this.playerPos.z;
    const head = this._projectPoint({ x: px, y: py + 1.62, z: pz }, basis, hfovDeg);
    const chest = this._projectPoint({ x: px, y: py + 1.25, z: pz }, basis, hfovDeg);
    const hips = this._projectPoint({ x: px, y: py + 0.85, z: pz }, basis, hfovDeg);
    if (!head || !chest || !hips) return;

    const headR = Math.max(10, (0.14 / head.depth) * head.focal);
    const shoulderW = Math.max(24, (0.50 / chest.depth) * chest.focal);
    const torsoH = Math.max(30, hips.sy - chest.sy + headR * 1.4);

    ctx.save();
    ctx.globalAlpha = 0.85 - this.adsBlend * 0.35;
    const grad = ctx.createLinearGradient(chest.sx - shoulderW / 2, head.sy - headR, chest.sx + shoulderW / 2, hips.sy + torsoH);
    grad.addColorStop(0, '#334155');
    grad.addColorStop(0.5, '#1e293b');
    grad.addColorStop(1, '#0f172a');
    ctx.fillStyle = grad;
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
    ctx.lineWidth = 2;

    this._roundRect(ctx, chest.sx - shoulderW * 0.55, chest.sy - headR * 0.4, shoulderW * 1.1, torsoH * 1.6, shoulderW * 0.25);
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(head.sx, head.sy, headR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = 'rgba(34, 211, 238, 0.45)';
    ctx.fillRect(chest.sx - shoulderW * 0.42, chest.sy - headR * 0.1, shoulderW * 0.84, 3);
    ctx.restore();
  }

  _drawFpsViewmodelAndScope(ctx) {
    const w = this.width;
    const h = this.height;
    const cx = w / 2;
    const cy = h / 2;

    if (this.adsBlend > 0.05) {
      const alpha = this.adsBlend;
      if (this.config.zoomFactor >= 2.0) {
        const scopeR = Math.min(w, h) * 0.39;
        ctx.save();
        ctx.fillStyle = `rgba(4, 7, 14, ${0.86 * alpha})`;
        ctx.beginPath();
        ctx.rect(0, 0, w, h);
        ctx.arc(cx, cy, scopeR, 0, Math.PI * 2, true);
        ctx.fill();

        ctx.strokeStyle = `rgba(148, 163, 184, ${0.65 * alpha})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cx, cy, scopeR, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = `rgba(226, 232, 240, ${0.45 * alpha})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(cx - scopeR, cy); ctx.lineTo(cx - 10, cy);
        ctx.moveTo(cx + 10, cy); ctx.lineTo(cx + scopeR, cy);
        ctx.moveTo(cx, cy - scopeR); ctx.lineTo(cx, cy - 10);
        ctx.moveTo(cx, cy + 10); ctx.lineTo(cx, cy + scopeR);
        ctx.stroke();
        ctx.restore();
      } else {
        ctx.save();
        const vig = ctx.createRadialGradient(cx, cy, Math.min(w, h) * 0.25, cx, cy, Math.max(w, h) * 0.65);
        vig.addColorStop(0, 'rgba(0,0,0,0)');
        vig.addColorStop(1, `rgba(2, 6, 23, ${0.55 * alpha})`);
        ctx.fillStyle = vig;
        ctx.fillRect(0, 0, w, h);

        if (this.config.pov === 'fps') {
          ctx.fillStyle = `rgba(30, 41, 59, ${0.88 * alpha})`;
          ctx.fillRect(cx - 2.5, cy + 8, 5, h * 0.25);
          ctx.fillRect(cx - 38, cy + 14, 10, h * 0.25);
          ctx.fillRect(cx + 28, cy + 14, 10, h * 0.25);
        }
        ctx.restore();
      }
    } else if (this.config.pov === 'fps') {
      ctx.save();
      ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(w * 0.68, h);
      ctx.lineTo(w * 0.60, h * 0.78);
      ctx.lineTo(w * 0.64, h * 0.76);
      ctx.lineTo(w * 0.77, h);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  _drawCrosshairAndFeedback(ctx) {
    const cx = this.width / 2;
    const cy = this.height / 2;
    const now = performance.now();

    this.impactRings = this.impactRings.filter((r) => now - r.t < 240);
    for (const ring of this.impactRings) {
      const p = (now - ring.t) / 240;
      ctx.save();
      ctx.strokeStyle = ring.hit ? `rgba(52, 211, 153, ${1 - p})` : `rgba(244, 63, 94, ${1 - p})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, 6 + p * 22, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    const ch = this.config.crosshair;
    const gap = Math.max(1, (this.isADS ? Math.round(ch.gap * 0.7) : ch.gap));
    const len = Math.max(2, (this.isADS ? Math.round(ch.length * 0.8) : ch.length));
    const thick = Math.max(1, ch.thickness);

    ctx.save();
    if (ch.style === 'cross' || ch.style === 'cross_dot') {
      if (ch.outline) {
        ctx.strokeStyle = 'rgba(0,0,0,0.85)';
        ctx.lineWidth = thick + 2;
        this._drawCrosshairLines(ctx, cx, cy, gap, len);
      }
      ctx.strokeStyle = ch.color;
      ctx.lineWidth = thick;
      this._drawCrosshairLines(ctx, cx, cy, gap, len);
    }

    if (ch.style === 'circle_dot') {
      const r = gap + len * 0.6;
      if (ch.outline) {
        ctx.strokeStyle = 'rgba(0,0,0,0.85)';
        ctx.lineWidth = thick + 2;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.strokeStyle = ch.color;
      ctx.lineWidth = thick;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (ch.style === 'dot' || ch.style === 'cross_dot' || ch.style === 'circle_dot') {
      const dotR = Math.max(1.5, thick * 0.9);
      if (ch.outline) {
        ctx.fillStyle = '#000';
        ctx.beginPath();
        ctx.arc(cx, cy, dotR + 1, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = this.isADS ? '#f43f5e' : (ch.style === 'dot' ? ch.color : '#ffffff');
      ctx.beginPath();
      ctx.arc(cx, cy, dotR, 0, Math.PI * 2);
      ctx.fill();
    }

    if (this.recentHitMarker.active && now - this.recentHitMarker.time < 320) {
      const alpha = 1 - (now - this.recentHitMarker.time) / 320;
      if (this.recentHitMarker.hit) {
        ctx.strokeStyle = this.recentHitMarker.headshot
          ? `rgba(251, 191, 36, ${alpha})`
          : `rgba(52, 211, 153, ${alpha})`;
        ctx.lineWidth = 2;
        for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
          ctx.beginPath();
          ctx.moveTo(cx + sx * 5, cy + sy * 5);
          ctx.lineTo(cx + sx * 12, cy + sy * 12);
          ctx.stroke();
        }
      }
      ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = this.recentHitMarker.hit
        ? `rgba(52, 211, 153, ${alpha})`
        : `rgba(251, 113, 133, ${alpha})`;
      ctx.fillText(this.recentHitMarker.text, cx, cy + 30);
    }
    ctx.restore();
  }

  _drawCrosshairLines(ctx, cx, cy, gap, len) {
    ctx.beginPath();
    ctx.moveTo(cx - gap - len, cy); ctx.lineTo(cx - gap, cy);
    ctx.moveTo(cx + gap, cy); ctx.lineTo(cx + gap + len, cy);
    ctx.moveTo(cx, cy - gap - len); ctx.lineTo(cx, cy - gap);
    ctx.moveTo(cx, cy + gap); ctx.lineTo(cx, cy + gap + len);
    ctx.stroke();
  }

  _roundRect(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  _render() {
    const ctx = this.ctx;
    const basis = this._getCameraBasis();
    const hfovDeg = this._getCurrentHfovDeg();

    this._drawEnvironment(ctx, basis, hfovDeg);
    this._drawTargets(ctx, basis, hfovDeg);
    this._drawTpsAvatar(ctx, basis, hfovDeg);
    this._drawFpsViewmodelAndScope(ctx);
    this._drawCrosshairAndFeedback(ctx);
  }

  _startLoop() {
    const tick = (now) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTime) / 1000));
      this.lastFrameTime = now;
      this._update(dt);
      this._render();
      this._rafId = requestAnimationFrame(tick);
    };
    this._rafId = requestAnimationFrame(tick);
  }
}
