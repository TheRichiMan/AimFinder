// Game-Grade GPU WebGL2 FPS/TPS Aim Engine (144-240Hz+, <1ms GPU frame)
// Uses dual-canvas architecture:
//   1. WebGL2 3D Canvas (#arenaCanvas) for lit 3D firing range, targets, weapon, avatar, tracers & particles
//   2. Lightweight transparent 2D HUD Canvas (#hudCanvas) for crisp crosshair, scope, arrows & instant flick feedback
// Input: Raw hardware-rate pointerrawupdate (zero VSync coalescing lag) + immediate mousedown hitscan.

import { degPerCount, degToRad, radToDeg, zoomedHfov } from './games.js';
import { TelemetrySession } from './telemetry.js';
import { WebGL3DRenderer } from './webgl3d.js';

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
    this._noiseBuf = null;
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
    if (this.ctx && !this._noiseBuf) {
      const len = Math.floor(this.ctx.sampleRate * 0.06);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.25));
      this._noiseBuf = buf;
    }
    return this.ctx;
  }

  playTone(freq, dur = 0.06, type = 'sine', gainVal = 0.11, freqEnd = null) {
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

  shot() {
    const ctx = this._ensure();
    if (!ctx || !this._noiseBuf) return;
    const now = ctx.currentTime;
    // Crisp suppressed tactical snap (short filtered burst + tight low punch)
    const src = ctx.createBufferSource();
    src.buffer = this._noiseBuf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1600, now);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.075, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    this.playTone(170, 0.04, 'triangle', 0.08, 65);
  }

  hit(isHeadshot = false) {
    if (isHeadshot) {
      // Crisp Valorant / Hunt metallic headshot dink!
      this.playTone(1480, 0.075, 'triangle', 0.14, 2120);
      this.playTone(2960, 0.045, 'sine', 0.07, 1980);
    } else {
      this.playTone(840, 0.055, 'triangle', 0.12, 1140);
    }
  }

  kill() {
    this.playTone(680, 0.075, 'triangle', 0.13, 1320);
  }

  miss() {
    this.playTone(185, 0.055, 'sawtooth', 0.045, 115);
  }

  trackTick() {
    this.playTone(960, 0.02, 'sine', 0.04);
  }

  turnCue() {
    this.playTone(480, 0.08, 'sine', 0.11, 740);
  }

  complete() {
    this.playTone(523.25, 0.11, 'triangle', 0.11);
    setTimeout(() => this.playTone(659.25, 0.11, 'triangle', 0.11), 85);
    setTimeout(() => this.playTone(783.99, 0.20, 'triangle', 0.13), 170);
  }
}

export class AimEngine3D {
  constructor(canvas, hudCanvas, callbacks = {}) {
    this.canvas = canvas;
    this.hudCanvas = hudCanvas;
    this.hudCtx = hudCanvas
      ? hudCanvas.getContext('2d', { alpha: true, desynchronized: true }) || hudCanvas.getContext('2d')
      : null;

    this.gl3d = new WebGL3DRenderer(canvas);
    this.cb = callbacks;
    this.sfx = new SoundFX();

    // Camera & Player state
    this.yawDeg = 0;
    this.pitchDeg = 0;
    this.playerPos = { x: 0, y: 0, z: 0 };
    this.playerVel = { x: 0, y: 0, z: 0 };
    this.keys = { w: false, a: false, s: false, d: false, space: false };
    this.lmbHeld = false;

    // Game-feel animation state
    this.recoilKick = 0;
    this.muzzleFlash = 0;
    this.particles = []; // 3D shattering shards
    this.tracers = [];   // 3D glowing bullet beams
    this.impactRings = [];
    this.recentHitMarker = { active: false, time: 0, hit: false, headshot: false, text: '', subtext: '', subColor: '#94a3b8' };

    // Raw input & frame-timing
    this._rawPointerActive = false;
    this._lastHudEmit = 0;
    this._fpsFrames = 0;
    this._fpsLastTs = performance.now();
    this.currentFps = 0;
    this.avgRenderMs = 0;

    // Runtime configuration
    this.config = {
      game: 'hunt',
      pov: 'fps',
      tpsSide: 'right',
      fov: 100,
      dpi: 1600,
      cm360: 38,
      yRatio: 1.0,
      adsMultiplier: 0.8,
      zoomFactor: 1.25,
      adsMode: 'hold',
      targetStyle: 'orb',
      wasdEnabled: false,
      randomizerEnabled: false,
      randomizerPct: 18,
      showLiveFlickHint: true,
      invertY: false,
      crosshair: {
        style: 'cross_dot',
        color: '#22d3ee',
        thickness: 2,
        length: 9,
        gap: 5,
        outline: true,
      },
    };

    // Blind / Guided Method override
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
    this.state = 'idle';
    this.drill = 'flick_reset';
    this.targetQuota = 24;
    this.targetsCleared = 0;
    this.drillDurationSec = 24;
    this.drillStartTime = 0;
    this.lastFrameTime = performance.now();
    this.lastTrackTickTime = 0;
    this.lastMouseSpeed = 0;

    // Active targets & 3D tactical cover walls (used in Hunt: Showdown Quick-Peek drill!)
    this.target = null;
    this.targets = [];
    this.coverWalls = [];
    this.turnPhase = 'front';
    this.flankPhase = 'front';
    this.centerResetNext = true;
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
    this.width = Math.max(320, Math.floor(rect.width));
    this.height = Math.max(240, Math.floor(rect.height));

    if (this.gl3d.ok) {
      this.gl3d.resize(this.width, this.height);
    }
    if (this.hudCanvas) {
      this.hudCanvas.width = this.width;
      this.hudCanvas.height = this.height;
    }
  }

  _handleMouseDelta(mx, my) {
    if (mx === 0 && my === 0) return;
    if (Math.abs(mx) > 700 || Math.abs(my) > 700) return;

    if (this.calibrating) {
      this.calCountsX += mx;
      this.calCountsY += my;
      const now = performance.now();
      const dt = Math.max(0.001, (now - (this._lastCalTs || now - 8)) / 1000);
      this._lastCalTs = now;
      const spd = Math.abs(mx) / dt;
      if (spd > this.calPeakSpeed) this.calPeakSpeed = spd;
      if (this.cb.onCalUpdate && now - (this._lastCalUi || 0) > 60) {
        this._lastCalUi = now;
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
    const dt = Math.max(0.0015, (now - (this._lastMoveTs || now - 4)) / 1000);
    this._lastMoveTs = now;
    this.lastMouseSpeed = Math.hypot(dYaw, dPitch) / dt;

    if (this.telemetry && this.drill !== 'tracking' && this.drill !== 'target_switch') {
      this.telemetry.sampleMotion(this.yawDeg, this.pitchDeg, this.isADS, this.lastMouseSpeed);
    }
  }

  _bindEvents() {
    window.addEventListener('resize', () => this.resize());
    document.addEventListener('fullscreenchange', () => setTimeout(() => this.resize(), 60));

    document.addEventListener('pointerlockchange', () => {
      const locked = document.pointerLockElement === this.canvas;
      if (this.cb.onLockChange) this.cb.onLockChange(locked);
      if (!locked && this.state === 'running') this.pauseDrill();
      if (!locked && this.calibrating) this.stopRulerCalibration(false);
    });

    // Unbuffered hardware-rate mouse input (eliminates browser VSync input lag!)
    document.addEventListener('pointerrawupdate', (e) => {
      if (document.pointerLockElement !== this.canvas) return;
      const mx = e.movementX || 0;
      const my = e.movementY || 0;
      if (mx !== 0 || my !== 0) {
        this._rawPointerActive = true;
        this._handleMouseDelta(mx, my);
      }
    });

    document.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement !== this.canvas) return;
      if (this._rawPointerActive) return;
      this._handleMouseDelta(e.movementX || 0, e.movementY || 0);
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
      if (e.code === 'KeyR' && (this.state === 'running' || this.state === 'paused') && !this.blindMode) {
        this.restartCurrentDrill();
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
        if (res && typeof res.catch === 'function') res.catch(() => this.canvas.requestPointerLock());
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
      drill === 'turn180' ? 12 : drill === 'flank_flick' ? 16 : drill === 'hunt_peek' || drill === 'fov' ? 18 : drill === 'ow2_duel' || drill === 'strafe_click' || drill === 'aerial' ? 20 : 24;
    this.targetQuota = options.targetQuota || defaultQuota;
    this.drillDurationSec = options.durationSec || (drill === 'gridshot_6' ? 30 : drill === 'target_switch' ? 26 : 22);
    this.targetsCleared = 0;
    this.flickSequenceIndex = 0;
    this.turnPhase = 'front';
    this.flankPhase = 'front';
    this.centerResetNext = true;
    this.yawDeg = 0;
    this.pitchDeg = 0;
    this.playerPos = { x: 0, y: 0, z: 0 };
    this.playerVel = { x: 0, y: 0, z: 0 };
    this.isADS = false;
    this.adsBlend = 0;
    this.lmbHeld = false;
    this.recoilKick = 0;
    this.muzzleFlash = 0;
    this.particles = [];
    this.tracers = [];
    this.impactRings = [];
    this.targets = [];
    this.target = null;
    this.coverWalls =
      drill === 'hunt_peek'
        ? [
            { x: -7.5, y: 1.5, z: 22, sx: 3.0, sy: 3.0, sz: 0.7 },
            { x: 0.0, y: 1.5, z: 28, sx: 3.4, sy: 3.0, sz: 0.7 },
            { x: 7.5, y: 1.5, z: 22, sx: 3.0, sy: 3.0, sz: 0.7 },
          ]
        : [];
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
    } else if (drill === 'gridshot_6') {
      for (let i = 0; i < 3; i++) this.targets.push(this._makeSixshotTarget());
      this._beginNearestMultiAttempt();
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

  restartCurrentDrill() {
    this.startDrill(this.drill, {
      targetQuota: this.targetQuota,
      durationSec: this.drillDurationSec,
      blindMode: this.blindMode,
      blindCm360: this.blindCm360,
      blindLabel: this.blindLabel,
    });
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
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    const sy = Math.sin(yaw), cy = Math.cos(yaw);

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

  _projectToScreen(worldPt, basis, hfovDeg) {
    const dx = worldPt.x - basis.camPos.x;
    const dy = worldPt.y - basis.camPos.y;
    const dz = worldPt.z - basis.camPos.z;
    const camX = dx * basis.right.x + dy * basis.right.y + dz * basis.right.z;
    const camY = dx * basis.up.x + dy * basis.up.y + dz * basis.up.z;
    const camZ = dx * basis.forward.x + dy * basis.forward.y + dz * basis.forward.z;
    if (camZ <= 0.15) return null;
    const focal = (this.width * 0.5) / Math.tan(degToRad(hfovDeg * 0.5));
    return {
      sx: this.width * 0.5 + (camX / camZ) * focal,
      sy: this.height * 0.5 - (camY / camZ) * focal,
      depth: camZ,
      focal,
    };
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

  _spawnExplosion(worldPos, rgba) {
    for (let i = 0; i < 12; i++) {
      const a1 = Math.random() * Math.PI * 2;
      const a2 = (Math.random() - 0.3) * Math.PI;
      const spd = 2.8 + Math.random() * 5.2;
      this.particles.push({
        x: worldPos.x,
        y: worldPos.y,
        z: worldPos.z,
        vx: Math.cos(a1) * Math.cos(a2) * spd,
        vy: Math.sin(a2) * spd + 1.6,
        vz: Math.sin(a1) * Math.cos(a2) * spd,
        size: 0.06 + Math.random() * 0.09,
        life: 0.34 + Math.random() * 0.16,
        maxLife: 0.45,
        rgba,
      });
    }
  }

  _spawnTracer(basis, hitPoint) {
    const fromPos = {
      x: basis.camPos.x + basis.right.x * (0.20 * (1 - this.adsBlend)) - basis.up.x * (0.14 * (1 - this.adsBlend)) + basis.forward.x * 0.65,
      y: basis.camPos.y + basis.right.y * (0.20 * (1 - this.adsBlend)) - basis.up.y * (0.14 * (1 - this.adsBlend)) + basis.forward.y * 0.65,
      z: basis.camPos.z + basis.right.z * (0.20 * (1 - this.adsBlend)) - basis.up.z * (0.14 * (1 - this.adsBlend)) + basis.forward.z * 0.65,
    };
    this.tracers.push({ fromPos, toPos: hitPoint, life: 0.09, maxLife: 0.09 });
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
      spawnTs: performance.now(),
      worldPos: this._dirToWorld(yawDeg, pitchDeg, dist),
      isHovered: false,
    };
  }

  _makeSixshotTarget() {
    // 3 simultaneous glowing targets on a clean firing plane (1w6ts / Sixshot style!)
    const dist = 21;
    let x = 0, y = 2.0;
    for (let tries = 0; tries < 20; tries++) {
      x = (Math.random() - 0.5) * 16.5; // spans ~±22° horizontally
      y = 1.0 + Math.random() * 5.2;    // crisp vertical band
      const tooClose = this.targets.some((other) => Math.hypot(other.worldPos.x - x, other.worldPos.y - y) < 2.2);
      if (!tooClose) break;
    }
    return {
      kind: 'orb',
      bucket: 'sixshot',
      radiusMeters: 0.44,
      spawnTs: performance.now(),
      worldPos: { x, y, z: dist },
      dist,
      requireAds: false,
      is180: false,
    };
  }

  _beginNearestMultiAttempt() {
    if (this.targets.length === 0) return;
    const basis = this._getCameraBasis();
    let best = this.targets[0];
    let bestAng = 999;
    for (const t of this.targets) {
      const a = this._cameraAnglesToWorld(t.worldPos, basis);
      const d = Math.hypot(wrapDeg(a.yawDeg - this.yawDeg), a.pitchDeg - this.pitchDeg);
      if (d < bestAng) { bestAng = d; best = t; }
    }
    const ang = this._cameraAnglesToWorld(best.worldPos, basis);
    const radiusDeg = radToDeg(Math.atan(best.radiusMeters / ang.dist));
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
      bucket: 'sixshot',
    });
  }

  _spawnNextTarget() {
    const basis = this._getCameraBasis();

    // 1. Hunt: Showdown 1896 — Bayou Quick-Peek from 3D Cover + ADS Headshot!
    if (this.drill === 'hunt_peek') {
      const walls = this.coverWalls.length ? this.coverWalls : [{ x: 0, y: 1.5, z: 26, sx: 3.2, sy: 3.0, sz: 0.7 }];
      const w = walls[Math.floor(Math.random() * walls.length)];
      const side = Math.random() < 0.5 ? -1 : 1;
      const startX = w.x + side * (w.sx * 0.42);
      const peekX = w.x + side * (w.sx * 0.5 + 1.05 + Math.random() * 1.1);
      const crouchOffset = Math.random() < 0.35 ? -0.35 : 0; // realistic Hunt crouch-peek!
      const worldPos = { x: startX, y: 1.48 + crouchOffset, z: w.z + 0.6 };
      const ang = this._cameraAnglesToWorld(worldPos, basis);
      const radiusMeters = 0.46;
      const radiusDeg = radToDeg(Math.atan(radiusMeters / ang.dist));

      this.target = {
        kind: 'humanoid',
        huntPeek: true,
        peekStartX: startX,
        peekTargetX: peekX,
        peekBaseY: worldPos.y,
        peekZ: worldPos.z,
        peekDir: side,
        peekSpeed: 3.2 + Math.random() * 1.6,
        worldPos,
        radiusMeters,
        dist: ang.dist,
        spawnTs: performance.now(),
        requireAds: false,
        bucket: 'strafe',
        is180: false,
      };
      this.telemetry.beginTargetAttempt({
        targetYawDeg: ang.yawDeg, targetPitchDeg: ang.pitchDeg,
        targetRadiusDeg: radiusDeg, distanceMeters: ang.dist,
        aimYawDeg: this.yawDeg, aimPitchDeg: this.pitchDeg,
        isAds: this.isADS, requireAds: false, is180: false, bucket: 'strafe',
      });
      return;
    }

    // 2. Overwatch 2 & Marvel Rivals — Fast Zero-Inertia AD-Strafe + Sudden Dash/Jump Flicks!
    if (this.drill === 'ow2_duel') {
      const dist = 14 + Math.random() * 10;
      const yawDeg = clamp(this.yawDeg + (Math.random() < 0.5 ? -1 : 1) * (12 + Math.random() * 24), -44, 44);
      const pitchDeg = (Math.random() - 0.5) * 8;
      const worldPos = this._dirToWorld(yawDeg, pitchDeg, dist);
      const ang = this._cameraAnglesToWorld(worldPos, basis);
      const radiusMeters = 0.48;
      const radiusDeg = radToDeg(Math.atan(radiusMeters / ang.dist));

      this.target = {
        kind: 'humanoid',
        ow2Duel: true,
        yawDeg,
        pitchDeg,
        basePitch: pitchDeg,
        dist,
        velYaw: (Math.random() < 0.5 ? -1 : 1) * (22 + Math.random() * 18), // Snappy OW2/Rivals strafe speed!
        velY: 0,
        jumpOffset: 0,
        nextStrafeFlip: performance.now() + 360 + Math.random() * 520,
        nextDash: performance.now() + 950 + Math.random() * 1100,
        worldPos,
        radiusMeters,
        spawnTs: performance.now(),
        requireAds: false,
        bucket: 'strafe',
        is180: false,
      };
      this.telemetry.beginTargetAttempt({
        targetYawDeg: ang.yawDeg, targetPitchDeg: ang.pitchDeg,
        targetRadiusDeg: radiusDeg, distanceMeters: ang.dist,
        aimYawDeg: this.yawDeg, aimPitchDeg: this.pitchDeg,
        isAds: this.isADS, requireAds: false, is180: false, bucket: 'strafe',
      });
      return;
    }

    // 3. Flank & Aerial Ambush (OW2 Tracer/Genji/Pharah, Marvel Rivals Spider-Man/Black Panther/Iron Man)
    if (this.drill === 'flank_flick') {
      const mode = this.flankPhase; // 'front' -> 'flank' -> 'air' cycle!
      this.flankPhase = mode === 'front' ? 'flank' : mode === 'flank' ? 'air' : 'front';

      let targetYaw = 0, targetPitch = 0, dist = 15, bucket = 'medium', is180 = false, aerial = false;
      if (mode === 'front') {
        targetYaw = (Math.random() - 0.5) * 28;
        targetPitch = (Math.random() - 0.5) * 6;
        dist = 15 + Math.random() * 7;
        bucket = 'medium';
      } else if (mode === 'flank') {
        const side = Math.random() < 0.5 ? -1 : 1;
        const turnAngle = 95 + Math.random() * 85; // 95°..180° sudden flank!
        targetYaw = wrapDeg(this.yawDeg + side * turnAngle);
        targetPitch = (Math.random() - 0.5) * 8;
        dist = 12 + Math.random() * 6;
        bucket = 'turn180';
        is180 = true;
        this.sfx.turnCue();
      } else {
        targetYaw = wrapDeg(this.yawDeg + (Math.random() - 0.5) * 56);
        targetPitch = 22 + Math.random() * 20; // Overhead flying hero!
        dist = 16 + Math.random() * 8;
        bucket = 'aerial';
        aerial = true;
      }

      const worldPos = this._dirToWorld(targetYaw, targetPitch, dist);
      const ang = this._cameraAnglesToWorld(worldPos, basis);
      const radiusMeters = is180 ? 0.60 : 0.52;
      const radiusDeg = radToDeg(Math.atan(radiusMeters / ang.dist));

      this.target = {
        kind: aerial ? 'orb' : 'humanoid',
        aerial,
        yawDeg: targetYaw,
        pitchDeg: targetPitch,
        basePitch: targetPitch,
        dist,
        velYaw: aerial ? (Math.random() < 0.5 ? -1 : 1) * 14 : 0,
        phase: Math.random() * Math.PI * 2,
        worldPos, radiusMeters, spawnTs: performance.now(),
        requireAds: false, bucket, is180,
      };
      this.telemetry.beginTargetAttempt({
        targetYawDeg: ang.yawDeg, targetPitchDeg: ang.pitchDeg,
        targetRadiusDeg: radiusDeg, distanceMeters: ang.dist,
        aimYawDeg: this.yawDeg, aimPitchDeg: this.pitchDeg,
        isAds: this.isADS, requireAds: false, is180, bucket,
      });
      return;
    }

    if (this.drill === 'tracking') {
      const dist = 16;
      this.target = {
        kind: 'tracking',
        yawDeg: 0, pitchDeg: 0, dist,
        velYaw: 24,
        nextDirChange: performance.now() + 1400,
        radiusMeters: 0.44, heightMeters: 1.55,
        spawnTs: performance.now(),
        worldPos: this._dirToWorld(0, 0, dist),
      };
      return;
    }

    // Center-Reset SpiderShot Pro (alternates exact center orb <-> calibrated micro/medium/wide/extreme angle!)
    if (this.drill === 'flick_reset') {
      const isCenter = this.centerResetNext;
      this.centerResetNext = !this.centerResetNext;
      const dist = 20;
      let targetYaw = 0, targetPitch = 0, bucket = 'medium', radiusMeters = 0.46;

      if (isCenter) {
        targetYaw = 0;
        targetPitch = 0;
        bucket = 'medium';
        radiusMeters = 0.50;
      } else {
        const specs = [
          { b: 'micro', deg: 9, r: 0.36 },
          { b: 'medium', deg: 21, r: 0.46 },
          { b: 'wide', deg: 35, r: 0.54 },
          { b: 'extreme', deg: 48, r: 0.62 },
        ];
        const sp = specs[this.flickSequenceIndex % specs.length];
        this.flickSequenceIndex++;
        bucket = sp.b;
        radiusMeters = sp.r;
        const side = Math.random() < 0.5 ? -1 : 1;
        const vert = (Math.random() - 0.5) * Math.min(18, sp.deg * 0.42);
        targetYaw = side * sp.deg;
        targetPitch = clamp(vert, -12, 18);
      }

      const worldPos = this._dirToWorld(targetYaw, targetPitch, dist);
      const ang = this._cameraAnglesToWorld(worldPos, basis);
      const radiusDeg = radToDeg(Math.atan(radiusMeters / ang.dist));

      this.target = {
        kind: this.config.targetStyle === 'humanoid' ? 'humanoid' : 'orb',
        isCenterOrb: isCenter,
        worldPos, radiusMeters, dist: ang.dist,
        spawnTs: performance.now(),
        requireAds: false, bucket, is180: false,
      };
      this.telemetry.beginTargetAttempt({
        targetYawDeg: ang.yawDeg, targetPitchDeg: ang.pitchDeg,
        targetRadiusDeg: radiusDeg, distanceMeters: ang.dist,
        aimYawDeg: this.yawDeg, aimPitchDeg: this.pitchDeg,
        isAds: this.isADS, requireAds: false, is180: false, bucket,
      });
      return;
    }

    // Pokeball / Small Head-Precision Micro-Flicks (Hunt: Showdown / Valorant / CS2 gold standard)
    if (this.drill === 'pokeball_flick') {
      const dist = 24 + Math.random() * 12;
      const radiusMeters = 0.30; // tight head-sized precision orb!
      const pattern = [7, 11, 16, 9, 22, 13];
      const stepDeg = pattern[this.flickSequenceIndex % pattern.length];
      this.flickSequenceIndex++;
      const dir = Math.random() * Math.PI * 2;
      let targetYaw = wrapDeg(this.yawDeg + Math.cos(dir) * stepDeg);
      if (Math.abs(targetYaw) > 36) targetYaw = wrapDeg(this.yawDeg - Math.sign(this.yawDeg) * stepDeg);
      const targetPitch = clamp(this.pitchDeg + Math.sin(dir) * stepDeg * 0.45, -10, 14);

      const worldPos = this._dirToWorld(targetYaw, targetPitch, dist);
      const ang = this._cameraAnglesToWorld(worldPos, basis);
      const radiusDeg = radToDeg(Math.atan(radiusMeters / ang.dist));

      this.target = {
        kind: 'orb',
        pokeball: true,
        worldPos, radiusMeters, dist: ang.dist,
        spawnTs: performance.now(),
        requireAds: false, bucket: stepDeg <= 12 ? 'micro' : 'pokeball', is180: false,
      };
      this.telemetry.beginTargetAttempt({
        targetYawDeg: ang.yawDeg, targetPitchDeg: ang.pitchDeg,
        targetRadiusDeg: radiusDeg, distanceMeters: ang.dist,
        aimYawDeg: this.yawDeg, aimPitchDeg: this.pitchDeg,
        isAds: this.isADS, requireAds: false, is180: false, bucket: this.target.bucket,
      });
      return;
    }

    if (this.drill === 'strafe_click') {
      const dist = 18 + Math.random() * 12;
      const yawDeg = clamp(this.yawDeg + (Math.random() < 0.5 ? -1 : 1) * (10 + Math.random() * 20), -42, 42);
      const pitchDeg = (Math.random() - 0.5) * 5;
      const worldPos = this._dirToWorld(yawDeg, pitchDeg, dist);
      const ang = this._cameraAnglesToWorld(worldPos, basis);
      const radiusMeters = 0.48;
      const radiusDeg = radToDeg(Math.atan(radiusMeters / ang.dist));

      this.target = {
        kind: 'humanoid', moving: true, yawDeg, pitchDeg, dist,
        velYaw: (Math.random() < 0.5 ? -1 : 1) * (14 + Math.random() * 14),
        nextDirChange: performance.now() + 650 + Math.random() * 900,
        worldPos, radiusMeters, spawnTs: performance.now(),
        requireAds: false, bucket: 'strafe', is180: false,
      };
      this.telemetry.beginTargetAttempt({
        targetYawDeg: ang.yawDeg, targetPitchDeg: ang.pitchDeg,
        targetRadiusDeg: radiusDeg, distanceMeters: ang.dist,
        aimYawDeg: this.yawDeg, aimPitchDeg: this.pitchDeg,
        isAds: this.isADS, requireAds: false, is180: false, bucket: 'strafe',
      });
      return;
    }

    if (this.drill === 'aerial') {
      const dist = 16 + Math.random() * 10;
      const yawDeg = clamp(this.yawDeg + (Math.random() - 0.5) * 44, -44, 44);
      const pitchDeg = 8 + Math.random() * 28;
      const worldPos = this._dirToWorld(yawDeg, pitchDeg, dist);
      const ang = this._cameraAnglesToWorld(worldPos, basis);
      const radiusMeters = 0.55;
      const radiusDeg = radToDeg(Math.atan(radiusMeters / ang.dist));

      this.target = {
        kind: 'orb', aerial: true, yawDeg, pitchDeg, basePitch: pitchDeg, dist,
        velYaw: (Math.random() < 0.5 ? -1 : 1) * (10 + Math.random() * 14),
        phase: Math.random() * Math.PI * 2,
        worldPos, radiusMeters, spawnTs: performance.now(),
        requireAds: false, bucket: 'aerial', is180: false,
      };
      this.telemetry.beginTargetAttempt({
        targetYawDeg: ang.yawDeg, targetPitchDeg: ang.pitchDeg,
        targetRadiusDeg: radiusDeg, distanceMeters: ang.dist,
        aimYawDeg: this.yawDeg, aimPitchDeg: this.pitchDeg,
        isAds: this.isADS, requireAds: false, is180: false, bucket: 'aerial',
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
        kind: 'orb', worldPos, radiusMeters, dist: ang.dist,
        spawnTs: performance.now(),
        requireAds: false, bucket: isBack ? 'turn180' : 'medium', is180: isBack,
      };
      if (isBack) this.sfx.turnCue();
      this.turnPhase = isBack ? 'front' : 'back';

      this.telemetry.beginTargetAttempt({
        targetYawDeg: ang.yawDeg, targetPitchDeg: ang.pitchDeg,
        targetRadiusDeg: radiusDeg, distanceMeters: ang.dist,
        aimYawDeg: this.yawDeg, aimPitchDeg: this.pitchDeg,
        isAds: this.isADS, requireAds: false, is180: isBack, bucket: this.target.bucket,
      });
      return;
    }

    // Standard Flicks, ADS Finder, FOV Finder
    const pattern = ['micro', 'medium', 'wide', 'micro', 'medium', 'wide'];
    const bucket = pattern[this.flickSequenceIndex % pattern.length];
    this.flickSequenceIndex++;

    let requireAds = false;
    let dist = 17 + Math.random() * 8;
    let radiusMeters = 0.50;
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
      if (bucket === 'micro') { angleRange = [6, 12]; radiusMeters = 0.40; }
      else if (bucket === 'medium') { angleRange = [15, 27]; radiusMeters = 0.50; }
      else { angleRange = [30, 46]; radiusMeters = 0.60; }
    }

    const stepMag = angleRange[0] + Math.random() * (angleRange[1] - angleRange[0]);
    let targetYaw = 0, targetPitch = 0;

    for (let tries = 0; tries < 12; tries++) {
      const dirAngle = Math.random() * Math.PI * 2;
      const candYaw = wrapDeg(this.yawDeg + Math.cos(dirAngle) * stepMag);
      const candPitch = clamp(this.pitchDeg + Math.sin(dirAngle) * stepMag * 0.46, -14, 20);
      if (Math.abs(candYaw) <= 56) {
        targetYaw = candYaw; targetPitch = candPitch; break;
      }
      const signToCenter = this.yawDeg > 0 ? -1 : 1;
      targetYaw = wrapDeg(this.yawDeg + signToCenter * stepMag * 0.9);
      targetPitch = clamp((Math.random() - 0.5) * 14, -12, 16);
    }

    const worldPos = this._dirToWorld(targetYaw, targetPitch, dist);
    const ang = this._cameraAnglesToWorld(worldPos, basis);
    const radiusDeg = radToDeg(Math.atan(radiusMeters / ang.dist));

    this.target = {
      kind: this.config.targetStyle === 'humanoid' ? 'humanoid' : 'orb',
      worldPos, radiusMeters, dist: ang.dist,
      spawnTs: performance.now(),
      requireAds, bucket, is180: false,
    };

    this.telemetry.beginTargetAttempt({
      targetYawDeg: ang.yawDeg, targetPitchDeg: ang.pitchDeg,
      targetRadiusDeg: radiusDeg, distanceMeters: ang.dist,
      aimYawDeg: this.yawDeg, aimPitchDeg: this.pitchDeg,
      isAds: this.isADS, requireAds, is180: false, bucket,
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

    if (proj <= 0) return { hit: false, headshot: false, hitPoint: null };

    const closestX = basis.camPos.x + basis.forward.x * proj;
    const closestY = basis.camPos.y + basis.forward.y * proj;
    const closestZ = basis.camPos.z + basis.forward.z * proj;
    const hitPoint = { x: closestX, y: closestY, z: closestZ };

    if (t.kind === 'humanoid') {
      const dx = closestX - t.worldPos.x;
      const dz = closestZ - t.worldPos.z;
      const horizErr = Math.hypot(dx, dz);
      const dy = closestY - t.worldPos.y;
      const headR = t.radiusMeters * 0.56;
      const bodyR = t.radiusMeters * 0.88;
      if (Math.hypot(horizErr, dy - t.radiusMeters * 0.68) <= headR) {
        return { hit: true, headshot: true, hitPoint };
      }
      if (horizErr <= bodyR && dy >= -t.radiusMeters * 1.45 && dy <= t.radiusMeters * 0.45) {
        return { hit: true, headshot: false, hitPoint };
      }
      return { hit: false, headshot: false, hitPoint };
    }

    const distToRay = Math.hypot(closestX - t.worldPos.x, closestY - t.worldPos.y, closestZ - t.worldPos.z);
    if (distToRay <= t.radiusMeters) {
      return { hit: true, headshot: distToRay <= t.radiusMeters * 0.38, hitPoint };
    }
    return { hit: false, headshot: false, hitPoint };
  }

  _formatFlickFeedback(entry) {
    if (!entry || !this.config.showLiveFlickHint) return { sub: '', color: '#94a3b8' };
    if (entry.classification === 'overshoot') {
      return { sub: `OVER +${entry.maxOvershootDeg}° • ${entry.killMs} ms`, color: '#fb7185' };
    }
    if (entry.classification === 'undershoot') {
      return { sub: `UNDER -${entry.undershootStopDeg}° • ${entry.killMs} ms`, color: '#fbbf24' };
    }
    return { sub: `CLEAN • ${entry.killMs} ms`, color: '#34d399' };
  }

  _handlePrimaryClick() {
    if (this.drill === 'tracking' || this.drill === 'target_switch') return;

    const basis = this._getCameraBasis();
    // Instant tactile weapon kick, muzzle flash & crisp gunshot sound!
    this.recoilKick = 1.0;
    this.muzzleFlash = 1.0;
    this.sfx.shot();

    // Multi-target Sixshot / Gridshot mode (3 active orbs!)
    if (this.drill === 'gridshot_6') {
      let hitIdx = -1;
      let hitInfo = null;
      for (let i = 0; i < this.targets.length; i++) {
        const res = this._rayHitsTarget(basis, this.targets[i]);
        if (res.hit) { hitIdx = i; hitInfo = res; break; }
      }

      if (hitIdx >= 0) {
        const t = this.targets[hitIdx];
        const ang = this._cameraAnglesToWorld(t.worldPos, basis);
        this.telemetry.updateTargetAngles(ang.yawDeg, ang.pitchDeg);
        const entry = this.telemetry.recordClick(this.yawDeg, this.pitchDeg, this.isADS, true, hitInfo.headshot);
        this.sfx.hit(hitInfo.headshot);
        this._spawnTracer(basis, hitInfo.hitPoint);
        this._spawnExplosion(t.worldPos, [0.98, 0.32, 0.45, 1.0]);
        this.targetsCleared++;
        const fb = this._formatFlickFeedback(entry);
        this.recentHitMarker = {
          active: true, time: performance.now(), hit: true, headshot: hitInfo.headshot,
          text: hitInfo.headshot ? 'BULLSEYE' : 'ZÁSAH', subtext: fb.sub, subColor: fb.color,
        };
        this.impactRings.push({ x: this.width / 2, y: this.height / 2, t: performance.now(), hit: true });
        this.targets[hitIdx] = this._makeSixshotTarget();
        this._beginNearestMultiAttempt();
      } else {
        const farPt = {
          x: basis.camPos.x + basis.forward.x * 28,
          y: basis.camPos.y + basis.forward.y * 28,
          z: basis.camPos.z + basis.forward.z * 28,
        };
        this._spawnTracer(basis, farPt);
        this.telemetry.recordClick(this.yawDeg, this.pitchDeg, this.isADS, false, false);
        this.sfx.miss();
        this.recentHitMarker = { active: true, time: performance.now(), hit: false, headshot: false, text: 'MIMO', subtext: '', subColor: '#fb7185' };
        this.impactRings.push({ x: this.width / 2, y: this.height / 2, t: performance.now(), hit: false });
      }
      return;
    }

    if (!this.target) return;
    const ang = this._cameraAnglesToWorld(this.target.worldPos, basis);
    this.telemetry.updateTargetAngles(ang.yawDeg, ang.pitchDeg);
    const { hit: isHit, headshot: isHeadshot, hitPoint } = this._rayHitsTarget(basis, this.target);
    const adsWarn = this.target.requireAds && !this.isADS;

    const tracerEnd = hitPoint || {
      x: basis.camPos.x + basis.forward.x * 32,
      y: basis.camPos.y + basis.forward.y * 32,
      z: basis.camPos.z + basis.forward.z * 32,
    };
    this._spawnTracer(basis, tracerEnd);

    const entry = this.telemetry.recordClick(this.yawDeg, this.pitchDeg, this.isADS, isHit, isHeadshot);

    if (isHit) {
      this.sfx.hit(isHeadshot);
      const col = this.target.is180 ? [0.98, 0.72, 0.15, 1] : this.target.requireAds ? [0.75, 0.45, 0.98, 1] : this.target.isCenterOrb ? [0.15, 0.85, 0.96, 1] : [0.98, 0.32, 0.45, 1];
      this._spawnExplosion(this.target.worldPos, col);
      this.targetsCleared++;
      const fb = this._formatFlickFeedback(entry);
      this.recentHitMarker = {
        active: true, time: performance.now(), hit: true, headshot: isHeadshot,
        text: adsWarn ? 'DRŽ PRAVÉ TLAČÍTKO (ADS)!' : isHeadshot ? 'HEADSHOT' : 'ZÁSAH',
        subtext: fb.sub, subColor: fb.color,
      };
      this.impactRings.push({ x: this.width / 2, y: this.height / 2, t: performance.now(), hit: true });

      if (this.targetsCleared >= this.targetQuota) this._completeDrill();
      else this._spawnNextTarget();
    } else {
      this.sfx.miss();
      const errDeg = Math.hypot(wrapDeg(this.yawDeg - ang.yawDeg), this.pitchDeg - ang.pitchDeg);
      this.recentHitMarker = {
        active: true, time: performance.now(), hit: false, headshot: false,
        text: `MIMO (${errDeg.toFixed(1)}°)`, subtext: '', subColor: '#fb7185',
      };
      this.impactRings.push({ x: this.width / 2, y: this.height / 2, t: performance.now(), hit: false });
    }
  }

  _updatePlayerMovement(dt) {
    if (!this.config.wasdEnabled) {
      this.playerPos.x = 0; this.playerPos.y = 0; this.playerPos.z = 0;
      return;
    }
    const yaw = degToRad(this.yawDeg);
    const fwdX = Math.sin(yaw), fwdZ = Math.cos(yaw);
    const rightX = Math.cos(yaw), rightZ = -Math.sin(yaw);

    let inX = 0, inZ = 0;
    if (this.keys.w) { inX += fwdX; inZ += fwdZ; }
    if (this.keys.s) { inX -= fwdX; inZ -= fwdZ; }
    if (this.keys.d) { inX += rightX; inZ += rightZ; }
    if (this.keys.a) { inX -= rightX; inZ -= rightZ; }

    const mag = Math.hypot(inX, inZ);
    const maxSpeed = 6.2;
    if (mag > 0.01) { inX = (inX / mag) * maxSpeed; inZ = (inZ / mag) * maxSpeed; }

    const accel = 14;
    this.playerVel.x += (inX - this.playerVel.x) * Math.min(1, dt * accel);
    this.playerVel.z += (inZ - this.playerVel.z) * Math.min(1, dt * accel);

    if (this.keys.space && this.playerPos.y <= 0.01) this.playerVel.y = 5.4;
    this.playerVel.y -= 15.5 * dt;

    this.playerPos.x = clamp(this.playerPos.x + this.playerVel.x * dt, -9, 9);
    this.playerPos.z = clamp(this.playerPos.z + this.playerVel.z * dt, -9, 9);
    this.playerPos.y += this.playerVel.y * dt;
    if (this.playerPos.y < 0) { this.playerPos.y = 0; this.playerVel.y = 0; }
  }

  _update(dt) {
    const adsTarget = this.isADS ? 1 : 0;
    this.adsBlend += (adsTarget - this.adsBlend) * Math.min(1, dt * 18);
    this.recoilKick = Math.max(0, this.recoilKick - dt * 11);
    this.muzzleFlash = Math.max(0, this.muzzleFlash - dt * 20);

    // Update 3D particles & tracers
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) { this.particles.splice(i, 1); continue; }
      p.vy -= 12.5 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.y < 0.05) { p.y = 0.05; p.vy *= -0.4; }
    }
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      this.tracers[i].life -= dt;
      if (this.tracers[i].life <= 0) this.tracers.splice(i, 1);
    }

    if (this.state !== 'running') return;
    this._updatePlayerMovement(dt);

    const now = performance.now();
    const elapsedSec = (now - this.drillStartTime) / 1000;
    const basis = this._getCameraBasis();

    // Timed Sixshot completion
    if (this.drill === 'gridshot_6' && elapsedSec >= this.drillDurationSec) {
      this._completeDrill();
      return;
    }

    // Moving single targets: Hunt Quick-Peek, OW2/Rivals AD-Strafe+Dash, Strafe-Click & Aerial
    if (this.target && this.target.huntPeek) {
      const t = this.target;
      const dx = t.peekTargetX - t.worldPos.x;
      if (Math.abs(dx) > 0.08) {
        t.worldPos.x += Math.sign(dx) * Math.min(Math.abs(dx), t.peekSpeed * dt);
      } else {
        // Subtle hunter strafe-jiggle while peeking
        t.worldPos.x = t.peekTargetX + Math.sin(elapsedSec * 3.4) * 0.55;
      }
      const ang = this._cameraAnglesToWorld(t.worldPos, basis);
      this.telemetry.updateTargetAngles(ang.yawDeg, ang.pitchDeg);
    } else if (this.target && this.target.ow2Duel) {
      const t = this.target;
      // Zero-inertia OW2/Marvel Rivals AD-strafe direction flips + occasional dash & jump!
      if (now >= t.nextStrafeFlip) {
        t.velYaw = -Math.sign(t.velYaw || 1) * (20 + Math.random() * 20);
        t.nextStrafeFlip = now + 320 + Math.random() * 520;
        if (Math.random() < 0.28 && t.jumpOffset <= 0.01) t.velY = 5.0; // tactical bunny-hop!
      }
      if (now >= t.nextDash) {
        // Sudden Tracer blink / Genji / Psylocke sideways burst!
        t.yawDeg = clamp(t.yawDeg + Math.sign(t.velYaw || 1) * (10 + Math.random() * 8), -44, 44);
        t.nextDash = now + 1100 + Math.random() * 1200;
      }
      t.yawDeg += t.velYaw * dt;
      if (t.yawDeg > 44 || t.yawDeg < -44) {
        t.velYaw *= -1;
        t.yawDeg = clamp(t.yawDeg, -44, 44);
      }
      // Jump arc
      if (t.jumpOffset > 0 || t.velY > 0) {
        t.jumpOffset += t.velY * dt;
        t.velY -= 14.5 * dt;
        if (t.jumpOffset < 0) { t.jumpOffset = 0; t.velY = 0; }
      }
      t.worldPos = {
        x: Math.sin(degToRad(t.yawDeg)) * Math.cos(degToRad(t.basePitch)) * t.dist,
        y: 1.72 + Math.sin(degToRad(t.basePitch)) * t.dist + t.jumpOffset,
        z: Math.cos(degToRad(t.yawDeg)) * Math.cos(degToRad(t.basePitch)) * t.dist,
      };
      const ang = this._cameraAnglesToWorld(t.worldPos, basis);
      this.telemetry.updateTargetAngles(ang.yawDeg, ang.pitchDeg);
    } else if (this.target && (this.target.moving || this.target.aerial)) {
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
          4, 44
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

      this.telemetry.sampleTracking({
        t: now - this.drillStartTime,
        onTarget,
        errYawDeg: errYaw,
        errPitchDeg: errPitch,
        radialErrDeg: radialErr,
        signedLeadLagDeg: errYaw * (this.target.velYaw >= 0 ? 1 : -1),
        speedDegPerSec: this.lastMouseSpeed,
        isAds: this.isADS,
      });

      if (onTarget && now - this.lastTrackTickTime > 105) {
        this.sfx.trackTick();
        this.lastTrackTickTime = now;
      }
      if (elapsedSec >= this.drillDurationSec) this._completeDrill();
    }

    // Target Switching drill
    if (this.drill === 'target_switch') {
      let closestAngErr = 999;
      let closestSample = null;
      for (let i = 0; i < this.targets.length; i++) {
        const t = this.targets[i];
        if (now >= t.nextDirChange) {
          t.velYaw = -Math.sign(t.velYaw || 1) * (10 + Math.random() * 16);
          t.velPitch = (Math.random() - 0.5) * 10;
          t.nextDirChange = now + 800 + Math.random() * 1300;
        }
        t.yawDeg += t.velYaw * dt;
        t.pitchDeg += t.velPitch * dt;
        if (t.yawDeg > 42 || t.yawDeg < -42) { t.velYaw *= -1; t.yawDeg = clamp(t.yawDeg, -42, 42); }
        if (t.pitchDeg > 20 || t.pitchDeg < -8) { t.velPitch *= -1; t.pitchDeg = clamp(t.pitchDeg, -8, 20); }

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
            errYawDeg: errYaw, errPitchDeg: errPitch, radialErrDeg: radialErr,
            signedLeadLagDeg: errYaw * (t.velYaw >= 0 ? 1 : -1),
            speedDegPerSec: this.lastMouseSpeed,
            isAds: this.isADS,
          };
        }

        if (hit) {
          const dps = this.lmbHeld ? 220 : 160;
          t.hp -= dps * dt;
          if (now - this.lastTrackTickTime > 90) { this.sfx.trackTick(); this.lastTrackTickTime = now; }
          if (t.hp <= 0) {
            this.sfx.kill();
            this._spawnExplosion(t.worldPos, [0.15, 0.88, 0.58, 1]);
            this.targetsCleared++;
            this.telemetry.recordSwitchKill();
            this.impactRings.push({ x: this.width / 2, y: this.height / 2, t: now, hit: true });
            this.recentHitMarker = { active: true, time: now, hit: true, headshot: true, text: `KILL #${this.targetsCleared}`, subtext: '', subColor: '#34d399' };
            this.targets[i] = this._makeSwitchTarget(i);
          }
        }
      }
      if (closestSample) this.telemetry.sampleTracking(closestSample);
      if (elapsedSec >= this.drillDurationSec) this._completeDrill();
    }

    // Throttled HUD callback (~8Hz — only updates lightweight DOM text)
    if (this.cb.onHudUpdate && now - this._lastHudEmit >= 120) {
      this._lastHudEmit = now;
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
        fps: this.currentFps,
        renderMs: this.avgRenderMs,
      });
    }
  }

  _render3DTarget(t, now) {
    const gl3d = this.gl3d;
    // Elastic spawn scale-pop (85ms snappy game feel!)
    const age = Math.min(1, (now - (t.spawnTs || 0)) / 85);
    const pop = age < 1 ? 0.35 + 0.65 * (1 - Math.pow(1 - age, 3)) : 1.0;

    // Ground contact shadow disc
    gl3d.drawSphere(
      { x: t.worldPos.x, y: 0.03, z: t.worldPos.z },
      t.radiusMeters * 1.15 * pop,
      0.015,
      t.radiusMeters * 1.15 * pop,
      [0.01, 0.02, 0.04, 0.55],
      0.0,
      0.0
    );

    if (t.kind === 'tracking') {
      const col = t.isHovered ? [0.12, 0.86, 0.55, 1.0] : [0.96, 0.26, 0.40, 1.0];
      gl3d.drawSphere(t.worldPos, t.radiusMeters * pop, t.heightMeters * 0.5 * pop, t.radiusMeters * pop, col, 0.42, 0.85);
      // Center highlight band
      gl3d.drawSphere(
        { x: t.worldPos.x, y: t.worldPos.y + t.heightMeters * 0.18, z: t.worldPos.z },
        t.radiusMeters * 1.04 * pop,
        0.12,
        t.radiusMeters * 1.04 * pop,
        [1.0, 1.0, 1.0, 0.85],
        0.9,
        0.2
      );
      return;
    }

    if (t.kind === 'humanoid') {
      const r = t.radiusMeters * pop;
      const bodyCol = t.requireAds ? [0.62, 0.25, 0.92, 1.0] : [0.92, 0.22, 0.36, 1.0];
      // Torso
      gl3d.drawBox({ x: t.worldPos.x, y: t.worldPos.y - r * 0.42, z: t.worldPos.z }, r * 1.45, r * 1.7, r * 0.72, bodyCol, 0.28, 0.65);
      // Glowing gold head hitbox!
      gl3d.drawSphere({ x: t.worldPos.x, y: t.worldPos.y + r * 0.68, z: t.worldPos.z }, r * 0.56, r * 0.58, r * 0.56, [1.0, 0.78, 0.14, 1.0], 0.55, 0.9);
      return;
    }

    // Crisp 3D glowing tactical sphere target
    let col = [0.98, 0.28, 0.42, 1.0];
    if (t.kind === 'switch_orb') col = t.isHovered ? [0.12, 0.88, 0.56, 1.0] : [0.12, 0.68, 0.98, 1.0];
    else if (t.isCenterOrb) col = [0.12, 0.82, 0.96, 1.0];
    else if (t.pokeball) col = [1.0, 0.74, 0.16, 1.0];
    else if (t.aerial) col = [0.16, 0.66, 0.98, 1.0];
    else if (t.is180) col = [0.98, 0.64, 0.12, 1.0];
    else if (t.requireAds) col = [0.72, 0.36, 0.98, 1.0];

    const r = t.radiusMeters * pop;
    gl3d.drawSphere(t.worldPos, r, r, r, col, 0.38, 0.92);
  }

  _renderHud2D(basis, hfovDeg, now) {
    const ctx = this.hudCtx;
    if (!ctx) return;
    const w = this.width, h = this.height, cx = w * 0.5, cy = h * 0.5;
    ctx.clearRect(0, 0, w, h);

    // 1. Offscreen directional arrows (180° / wide targets)
    if (this.target) {
      const proj = this._projectToScreen(this.target.worldPos, basis, hfovDeg);
      if (!proj || proj.sx < 24 || proj.sx > w - 24 || proj.sy < 24 || proj.sy > h - 24) {
        const ang = this._cameraAnglesToWorld(this.target.worldPos, basis);
        const dYaw = wrapDeg(ang.yawDeg - this.yawDeg);
        const dPitch = ang.pitchDeg - this.pitchDeg;
        const dirAngle = Math.atan2(-dPitch, dYaw);
        const rad = Math.min(cx, cy) - 48;
        const ix = cx + Math.cos(dirAngle) * rad;
        const iy = cy + Math.sin(dirAngle) * rad;

        ctx.save();
        ctx.translate(ix, iy);
        ctx.rotate(dirAngle);
        ctx.fillStyle = this.target.is180 ? '#f59e0b' : '#38bdf8';
        ctx.beginPath();
        ctx.moveTo(15, 0); ctx.lineTo(-10, -9); ctx.lineTo(-5, 0); ctx.lineTo(-10, 9);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        ctx.fillStyle = this.target.is180 ? '#fbbf24' : '#7dd3fc';
        ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`${Math.round(Math.hypot(dYaw, dPitch))}°`, ix, iy + 22);
      }
    }

    // 2. Target Switching HP bars projected cleanly onto 2D HUD
    if (this.drill === 'target_switch') {
      for (const t of this.targets) {
        const p = this._projectToScreen(t.worldPos, basis, hfovDeg);
        if (!p) continue;
        const sr = Math.max(8, (t.radiusMeters / p.depth) * p.focal);
        const barW = Math.max(30, sr * 2.1);
        const bx = p.sx - barW * 0.5;
        const by = p.sy - sr - 12;
        ctx.fillStyle = 'rgba(7, 11, 20, 0.85)';
        ctx.fillRect(bx, by, barW, 5);
        ctx.fillStyle = t.isHovered ? '#34d399' : '#38bdf8';
        ctx.fillRect(bx, by, barW * Math.max(0, t.hp / t.maxHp), 5);
      }
    }

    // 3. Sniper Scope Vignette when zoomed >= 2.0x
    if (this.adsBlend > 0.06 && this.config.zoomFactor >= 2.0) {
      const alpha = this.adsBlend;
      const scopeR = Math.min(w, h) * 0.40;
      ctx.save();
      ctx.fillStyle = `rgba(3, 6, 12, ${0.90 * alpha})`;
      ctx.beginPath();
      ctx.rect(0, 0, w, h);
      ctx.arc(cx, cy, scopeR, 0, Math.PI * 2, true);
      ctx.fill();

      ctx.strokeStyle = `rgba(148, 163, 184, ${0.7 * alpha})`;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(cx, cy, scopeR, 0, Math.PI * 2); ctx.stroke();

      ctx.strokeStyle = `rgba(226, 232, 240, ${0.48 * alpha})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx - scopeR, cy); ctx.lineTo(cx - 10, cy);
      ctx.moveTo(cx + 10, cy); ctx.lineTo(cx + scopeR, cy);
      ctx.moveTo(cx, cy - scopeR); ctx.lineTo(cx, cy - 10);
      ctx.moveTo(cx, cy + 10); ctx.lineTo(cx, cy + scopeR);
      ctx.stroke();
      ctx.restore();
    }

    // 4. Impact Rings
    this.impactRings = this.impactRings.filter((r) => now - r.t < 210);
    for (const ring of this.impactRings) {
      const p = (now - ring.t) / 210;
      ctx.strokeStyle = ring.hit ? `rgba(52, 211, 153, ${1 - p})` : `rgba(244, 63, 94, ${1 - p})`;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(ring.x, ring.y, 6 + p * 20, 0, Math.PI * 2); ctx.stroke();
    }

    // 5. Pixel-Crisp Crosshair
    const ch = this.config.crosshair;
    const gap = Math.max(1, this.isADS ? Math.round(ch.gap * 0.7) : ch.gap);
    const len = Math.max(2, this.isADS ? Math.round(ch.length * 0.8) : ch.length);
    const thick = Math.max(1, ch.thickness);

    if (ch.style === 'cross' || ch.style === 'cross_dot') {
      if (ch.outline) {
        ctx.strokeStyle = 'rgba(0,0,0,0.88)';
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
        ctx.strokeStyle = 'rgba(0,0,0,0.88)';
        ctx.lineWidth = thick + 2;
        ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.strokeStyle = ch.color;
      ctx.lineWidth = thick;
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
    }
    if (ch.style === 'dot' || ch.style === 'cross_dot' || ch.style === 'circle_dot') {
      const dotR = Math.max(1.5, thick * 0.9);
      if (ch.outline) {
        ctx.fillStyle = '#000';
        ctx.beginPath(); ctx.arc(cx, cy, dotR + 1, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = this.isADS ? '#f43f5e' : (ch.style === 'dot' ? ch.color : '#ffffff');
      ctx.beginPath(); ctx.arc(cx, cy, dotR, 0, Math.PI * 2); ctx.fill();
    }

    // 6. Hitmarker X & Instant Per-Flick Telemetry Popup (+OVER / -UNDER / CLEAN)
    if (this.recentHitMarker.active && now - this.recentHitMarker.time < 520) {
      const age = now - this.recentHitMarker.time;
      if (age < 260 && this.recentHitMarker.hit) {
        const a = 1 - age / 260;
        ctx.strokeStyle = this.recentHitMarker.headshot ? `rgba(251,191,36,${a})` : `rgba(52,211,153,${a})`;
        ctx.lineWidth = 2;
        for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
          ctx.beginPath();
          ctx.moveTo(cx + sx * 5, cy + sy * 5);
          ctx.lineTo(cx + sx * 12, cy + sy * 12);
          ctx.stroke();
        }
      }
      const alpha = Math.max(0, 1 - age / 520);
      ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = this.recentHitMarker.hit ? `rgba(52,211,153,${alpha})` : `rgba(251,113,133,${alpha})`;
      ctx.fillText(this.recentHitMarker.text, cx, cy + 28);
      if (this.recentHitMarker.subtext) {
        ctx.font = '700 11px Consolas, "Segoe UI", sans-serif';
        ctx.globalAlpha = alpha;
        ctx.fillStyle = this.recentHitMarker.subColor || '#cbd5e1';
        ctx.fillText(this.recentHitMarker.subtext, cx, cy + 43);
        ctx.globalAlpha = 1;
      }
    }
  }

  _drawCrosshairLines(ctx, cx, cy, gap, len) {
    ctx.beginPath();
    ctx.moveTo(cx - gap - len, cy); ctx.lineTo(cx - gap, cy);
    ctx.moveTo(cx + gap, cy); ctx.lineTo(cx + gap + len, cy);
    ctx.moveTo(cx, cy - gap - len); ctx.lineTo(cx, cy - gap);
    ctx.moveTo(cx, cy + gap); ctx.lineTo(cx, cy + gap + len);
    ctx.stroke();
  }

  _render(now) {
    const basis = this._getCameraBasis();
    const hfovDeg = this._getCurrentHfovDeg();

    if (this.gl3d.ok) {
      this.gl3d.beginFrame(basis, hfovDeg, this.width, this.height);

      // Render 3D cover walls (Hunt: Showdown Quick-Peek wooden/tactical barricades!)
      for (const cw of this.coverWalls) {
        this.gl3d.drawBox({ x: cw.x, y: cw.y, z: cw.z }, cw.sx, cw.sy, cw.sz, [0.24, 0.21, 0.19, 1.0], 0.08, 0.35);
        // Subtle glowing tactical top edge for crisp silhouette contrast
        this.gl3d.drawBox({ x: cw.x, y: cw.y + cw.sy * 0.5 + 0.04, z: cw.z }, cw.sx + 0.06, 0.06, cw.sz + 0.04, [0.78, 0.56, 0.24, 1.0], 0.45, 0.2);
      }

      // Render 3D targets
      if (this.drill === 'target_switch' || this.drill === 'gridshot_6') {
        for (const t of this.targets) this._render3DTarget(t, now);
      } else if (this.target) {
        this._render3DTarget(this.target, now);
      }

      // Render 3D glowing bullet tracers
      for (const tr of this.tracers) {
        const a = tr.life / tr.maxLife;
        this.gl3d.drawBeam(tr.fromPos, tr.toPos, 0.018, [0.35, 0.92, 1.0, a * 0.85]);
      }

      // Render 3D shattering particle shards
      for (const p of this.particles) {
        const a = Math.max(0, p.life / p.maxLife);
        this.gl3d.drawBox({ x: p.x, y: p.y, z: p.z }, p.size * a, p.size * a, p.size * a, [p.rgba[0], p.rgba[1], p.rgba[2], a], 0.8, 0.2);
      }

      // Render 3D TPS character OR 3D FPS weapon viewmodel
      if (this.config.pov === 'tps') {
        this.gl3d.drawTpsCharacter(this.playerPos, degToRad(this.yawDeg));
      } else {
        this.gl3d.drawFpsWeapon(basis, this.adsBlend, this.recoilKick, this.muzzleFlash, this.config.zoomFactor);
      }
    }

    this._renderHud2D(basis, hfovDeg, now);
  }

  _startLoop() {
    const tick = (now) => {
      const t0 = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTime) / 1000));
      this.lastFrameTime = now;
      this._update(dt);
      this._render(now);
      const renderDur = performance.now() - t0;
      this.avgRenderMs = this.avgRenderMs ? this.avgRenderMs * 0.9 + renderDur * 0.1 : renderDur;

      this._fpsFrames++;
      if (now - this._fpsLastTs >= 500) {
        this.currentFps = Math.round((this._fpsFrames * 1000) / (now - this._fpsLastTs));
        this._fpsFrames = 0;
        this._fpsLastTs = now;
      }
      this._rafId = requestAnimationFrame(tick);
    };
    this._rafId = requestAnimationFrame(tick);
  }
}
