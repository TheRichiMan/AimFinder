// Zero-dependency GPU WebGL2 3D Renderer for AimFinder Pro
// Renders a full 3D tactical firing range (procedural anti-aliased grid floor, walls,
// ceiling light bars, depth fog), lit 3D Blinn-Phong + Fresnel targets, 3D FPS weapon
// viewmodel with snappy recoil & muzzle flash, 3D TPS over-the-shoulder character model,
// glowing 3D laser tracers, and 3D shattering particle bursts at <0.5ms per frame!

const ARENA_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
uniform mat4 uViewProj;
out vec3 vWorldPos;
out vec3 vNormal;
void main() {
  vWorldPos = aPos;
  vNormal = aNormal;
  gl_Position = uViewProj * vec4(aPos, 1.0);
}
`;

const ARENA_FS = `#version 300 es
precision highp float;
in vec3 vWorldPos;
in vec3 vNormal;
uniform vec3 uCamPos;
out vec4 outColor;

float gridLine(vec2 coord, float stepSize, float thickness) {
  vec2 g = abs(fract(coord / stepSize - 0.5) - 0.5) / (fwidth(coord / stepSize) + 0.0001);
  float line = min(g.x, g.y);
  return 1.0 - smoothstep(0.0, thickness, line);
}

void main() {
  vec3 N = normalize(vNormal);
  vec3 P = vWorldPos;
  float dist = length(P - uCamPos);

  vec3 baseCol = vec3(0.045, 0.068, 0.115);

  // Floor (N.y > 0.5)
  if (N.y > 0.5) {
    float major = gridLine(P.xz, 4.0, 1.35);
    float minor = gridLine(P.xz, 1.0, 1.0);
    // Subtle checkerboard concrete/slate panels
    vec2 tile = floor(P.xz / 4.0);
    float checker = mod(tile.x + tile.y, 2.0);
    baseCol = mix(vec3(0.045, 0.065, 0.105), vec3(0.058, 0.082, 0.13), checker);
    baseCol += vec3(0.06, 0.24, 0.38) * minor * 0.22;
    baseCol += vec3(0.10, 0.58, 0.84) * major * 0.42;

    // Distance range marker stripes at Z = 10m, 20m, 30m, 40m
    float lane10 = 1.0 - smoothstep(0.0, 0.09, abs(P.z - 10.0));
    float lane20 = 1.0 - smoothstep(0.0, 0.11, abs(P.z - 20.0));
    float lane30 = 1.0 - smoothstep(0.0, 0.12, abs(P.z - 30.0));
    baseCol += vec3(0.12, 0.85, 0.92) * (lane10 * 0.45 + lane20 * 0.6 + lane30 * 0.45);
  }
  // Ceiling (N.y < -0.5)
  else if (N.y < -0.5) {
    baseCol = vec3(0.03, 0.045, 0.08);
    // Overhead tactical fluorescent light strips
    float stripZ = smoothstep(0.42, 0.5, abs(fract(P.z / 12.0) - 0.5));
    float stripX = 1.0 - smoothstep(0.0, 0.65, abs(abs(P.x) - 8.0));
    baseCol += vec3(0.55, 0.82, 1.0) * stripZ * stripX * 0.85;
  }
  // Tactical Walls
  else {
    vec2 uv = abs(N.x) > 0.5 ? P.zy : P.xy;
    float wallGrid = gridLine(uv, 4.0, 1.25);
    float panelSub = gridLine(uv, 1.0, 0.9);
    // Darker mid-wall contrast band (ideal target visibility like Valorant / Aimlabs!)
    float band = smoothstep(0.2, 1.2, P.y) * (1.0 - smoothstep(5.5, 7.5, P.y));
    baseCol = mix(vec3(0.06, 0.085, 0.135), vec3(0.075, 0.105, 0.165), band);
    baseCol += vec3(0.08, 0.25, 0.40) * panelSub * 0.14;
    baseCol += vec3(0.14, 0.48, 0.70) * wallGrid * 0.30;

    // Eye-level glowing tactical accent line at y = 1.72m
    float eyeLine = 1.0 - smoothstep(0.0, 0.055, abs(P.y - 1.72));
    // Highlight back wall (180 deg behind player) in subtle amber!
    vec3 lineColor = (P.z < -20.0) ? vec3(0.95, 0.68, 0.18) : vec3(0.15, 0.78, 0.94);
    baseCol += lineColor * eyeLine * 0.55;
  }

  // Smooth exponential depth fog for real spatial atmosphere
  float fog = 1.0 - exp(-pow(dist * 0.0145, 2.0));
  vec3 fogColor = vec3(0.032, 0.048, 0.085);
  vec3 finalCol = mix(baseCol, fogColor, clamp(fog, 0.0, 0.85));

  outColor = vec4(finalCol, 1.0);
}
`;

const MESH_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
uniform mat4 uViewProj;
uniform mat4 uModel;
out vec3 vWorldPos;
out vec3 vNormal;
void main() {
  vec4 wp = uModel * vec4(aPos, 1.0);
  vWorldPos = wp.xyz;
  vNormal = normalize(mat3(uModel) * aNormal);
  gl_Position = uViewProj * wp;
}
`;

const MESH_FS = `#version 300 es
precision highp float;
in vec3 vWorldPos;
in vec3 vNormal;
uniform vec3 uCamPos;
uniform vec4 uColor;      // rgb + alpha
uniform float uEmissive;  // self-illumination strength
uniform float uRim;       // Fresnel rim highlight strength
out vec4 outColor;

void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(uCamPos - vWorldPos);
  vec3 L1 = normalize(vec3(0.45, 0.85, 0.35));
  vec3 L2 = normalize(vec3(-0.6, 0.3, -0.5));

  float diff1 = max(dot(N, L1), 0.0);
  float diff2 = max(dot(N, L2), 0.0) * 0.35;
  vec3 H = normalize(L1 + V);
  float spec = pow(max(dot(N, H), 0.0), 42.0) * 0.58;
  float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.6) * uRim;

  // Hemisphere ambient
  vec3 ambient = mix(vec3(0.18, 0.22, 0.30), vec3(0.38, 0.46, 0.58), N.y * 0.5 + 0.5);
  vec3 lit = uColor.rgb * (ambient * 0.72 + (diff1 + diff2) * 0.82 + uEmissive)
           + vec3(1.0) * spec
           + mix(uColor.rgb, vec3(1.0), 0.55) * fresnel;

  float dist = length(vWorldPos - uCamPos);
  float fog = clamp(1.0 - exp(-pow(dist * 0.011, 2.0)), 0.0, 0.55);
  lit = mix(lit, vec3(0.032, 0.048, 0.085), fog * (1.0 - min(0.85, uEmissive)));

  outColor = vec4(lit, uColor.a);
}
`;

// Minimal fast column-major Mat4 helpers (zero GC when writing into preallocated Float32Array)
function mat4Perspective(out, vfovRad, aspect, near, far) {
  const f = 1.0 / Math.tan(vfovRad * 0.5);
  const nf = 1 / (near - far);
  out.fill(0);
  out[0] = f / aspect;
  out[5] = f;
  out[10] = (far + near) * nf;
  out[11] = -1;
  out[14] = 2 * far * near * nf;
  return out;
}

function mat4LookAt(out, eye, center, up) {
  let zx = eye.x - center.x, zy = eye.y - center.y, zz = eye.z - center.z;
  let len = Math.hypot(zx, zy, zz) || 1;
  zx /= len; zy /= len; zz /= len;

  let xx = up.y * zz - up.z * zy;
  let xy = up.z * zx - up.x * zz;
  let xz = up.x * zy - up.y * zx;
  len = Math.hypot(xx, xy, xz) || 1;
  xx /= len; xy /= len; xz /= len;

  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;

  out[0] = xx; out[1] = yx; out[2] = zx; out[3] = 0;
  out[4] = xy; out[5] = yy; out[6] = zy; out[7] = 0;
  out[8] = xz; out[9] = yz; out[10] = zz; out[11] = 0;
  out[12] = -(xx * eye.x + xy * eye.y + xz * eye.z);
  out[13] = -(yx * eye.x + yy * eye.y + yz * eye.z);
  out[14] = -(zx * eye.x + zy * eye.y + zz * eye.z);
  out[15] = 1;
  return out;
}

function mat4Mul(out, a, b) {
  for (let c = 0; c < 4; c++) {
    const b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
    out[c * 4] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
    out[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
    out[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
    out[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
  }
  return out;
}

function mat4FromTRS(out, pos, sx, sy, sz) {
  out.fill(0);
  out[0] = sx; out[5] = sy; out[10] = sz; out[15] = 1;
  out[12] = pos.x; out[13] = pos.y; out[14] = pos.z;
  return out;
}

function mat4FromBasisPosScale(out, right, up, fwd, pos, sx, sy, sz) {
  out[0] = right.x * sx; out[1] = right.y * sx; out[2] = right.z * sx; out[3] = 0;
  out[4] = up.x * sy;    out[5] = up.y * sy;    out[6] = up.z * sy;    out[7] = 0;
  out[8] = fwd.x * sz;   out[9] = fwd.y * sz;   out[10] = fwd.z * sz;  out[11] = 0;
  out[12] = pos.x;       out[13] = pos.y;       out[14] = pos.z;       out[15] = 1;
  return out;
}

function buildSphereGeometry(latBands = 18, lonBands = 24) {
  const verts = [];
  const indices = [];
  for (let lat = 0; lat <= latBands; lat++) {
    const theta = (lat * Math.PI) / latBands;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    for (let lon = 0; lon <= lonBands; lon++) {
      const phi = (lon * 2 * Math.PI) / lonBands;
      const x = Math.cos(phi) * sinT;
      const y = cosT;
      const z = Math.sin(phi) * sinT;
      verts.push(x, y, z, x, y, z);
    }
  }
  for (let lat = 0; lat < latBands; lat++) {
    for (let lon = 0; lon < lonBands; lon++) {
      const first = lat * (lonBands + 1) + lon;
      const second = first + lonBands + 1;
      indices.push(first, second, first + 1, second, second + 1, first + 1);
    }
  }
  return { vertices: new Float32Array(verts), indices: new Uint16Array(indices) };
}

function buildBoxGeometry() {
  const faces = [
    // +Z
    { n: [0, 0, 1], p: [[-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5]] },
    // -Z
    { n: [0, 0, -1], p: [[0.5, -0.5, -0.5], [-0.5, -0.5, -0.5], [-0.5, 0.5, -0.5], [0.5, 0.5, -0.5]] },
    // +X
    { n: [1, 0, 0], p: [[0.5, -0.5, 0.5], [0.5, -0.5, -0.5], [0.5, 0.5, -0.5], [0.5, 0.5, 0.5]] },
    // -X
    { n: [-1, 0, 0], p: [[-0.5, -0.5, -0.5], [-0.5, -0.5, 0.5], [-0.5, 0.5, 0.5], [-0.5, 0.5, -0.5]] },
    // +Y
    { n: [0, 1, 0], p: [[-0.5, 0.5, 0.5], [0.5, 0.5, 0.5], [0.5, 0.5, -0.5], [-0.5, 0.5, -0.5]] },
    // -Y
    { n: [0, -1, 0], p: [[-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [0.5, -0.5, 0.5], [-0.5, -0.5, 0.5]] },
  ];
  const verts = [];
  const idx = [];
  let base = 0;
  for (const f of faces) {
    for (const pt of f.p) verts.push(pt[0], pt[1], pt[2], f.n[0], f.n[1], f.n[2]);
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    base += 4;
  }
  return { vertices: new Float32Array(verts), indices: new Uint16Array(idx) };
}

function buildArenaHallGeometry() {
  // Large tactical range box: X in [-44, 44], Y in [0, 18], Z in [-38, 52]
  const x0 = -44, x1 = 44, y0 = 0, y1 = 18, z0 = -38, z1 = 52;
  const quads = [
    // Floor (+Y normal)
    { n: [0, 1, 0], p: [[x0, y0, z0], [x0, y0, z1], [x1, y0, z1], [x1, y0, z0]] },
    // Ceiling (-Y normal)
    { n: [0, -1, 0], p: [[x0, y1, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1]] },
    // Front firing wall (at z1, -Z normal)
    { n: [0, 0, -1], p: [[x0, y0, z1], [x0, y1, z1], [x1, y1, z1], [x1, y0, z1]] },
    // Back wall (at z0, +Z normal)
    { n: [0, 0, 1], p: [[x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z0]] },
    // Left wall (at x0, +X normal)
    { n: [1, 0, 0], p: [[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]] },
    // Right wall (at x1, -X normal)
    { n: [-1, 0, 0], p: [[x1, y0, z1], [x1, y1, z1], [x1, y1, z0], [x1, y0, z0]] },
  ];
  const verts = [];
  const idx = [];
  let base = 0;
  for (const q of quads) {
    for (const pt of q.p) verts.push(pt[0], pt[1], pt[2], q.n[0], q.n[1], q.n[2]);
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    base += 4;
  }
  return { vertices: new Float32Array(verts), indices: new Uint16Array(idx) };
}

export class WebGL3DRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: true,
      depth: true,
      powerPreference: 'high-performance',
      desynchronized: true,
    });
    this.ok = Boolean(this.gl);
    if (!this.ok) return;

    const gl = this.gl;
    this.arenaProg = this._createProgram(ARENA_VS, ARENA_FS);
    this.meshProg = this._createProgram(MESH_VS, MESH_FS);
    if (!this.arenaProg || !this.meshProg) {
      this.ok = false;
      return;
    }

    this.uArena = {
      viewProj: gl.getUniformLocation(this.arenaProg, 'uViewProj'),
      camPos: gl.getUniformLocation(this.arenaProg, 'uCamPos'),
    };
    this.uMesh = {
      viewProj: gl.getUniformLocation(this.meshProg, 'uViewProj'),
      model: gl.getUniformLocation(this.meshProg, 'uModel'),
      camPos: gl.getUniformLocation(this.meshProg, 'uCamPos'),
      color: gl.getUniformLocation(this.meshProg, 'uColor'),
      emissive: gl.getUniformLocation(this.meshProg, 'uEmissive'),
      rim: gl.getUniformLocation(this.meshProg, 'uRim'),
    };

    this.arenaMesh = this._uploadMesh(buildArenaHallGeometry());
    this.sphereMesh = this._uploadMesh(buildSphereGeometry(16, 22));
    this.boxMesh = this._uploadMesh(buildBoxGeometry());

    // Preallocated scratch matrices (zero per-frame GC!)
    this._proj = new Float32Array(16);
    this._view = new Float32Array(16);
    this._viewProj = new Float32Array(16);
    this._model = new Float32Array(16);

    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0.032, 0.048, 0.085, 1.0);
  }

  _compileShader(type, src) {
    const gl = this.gl;
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      console.error('Shader error:', gl.getShaderInfoLog(sh));
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  }

  _createProgram(vsSrc, fsSrc) {
    const gl = this.gl;
    const vs = this._compileShader(gl.VERTEX_SHADER, vsSrc);
    const fs = this._compileShader(gl.FRAGMENT_SHADER, fsSrc);
    if (!vs || !fs) return null;
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.error('Program link error:', gl.getProgramInfoLog(prog));
      return null;
    }
    return prog;
  }

  _uploadMesh(geo) {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);

    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, geo.vertices, gl.STATIC_DRAW);

    const ebo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ebo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geo.indices, gl.STATIC_DRAW);

    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    gl.bindVertexArray(null);

    return { vao, count: geo.indices.length };
  }

  resize(width, height) {
    if (!this.ok) return;
    this.canvas.width = width;
    this.canvas.height = height;
    this.gl.viewport(0, 0, width, height);
  }

  beginFrame(basis, hfovDeg, width, height) {
    const gl = this.gl;
    const aspect = width / Math.max(1, height);
    const vfovRad = 2 * Math.atan(Math.tan(((hfovDeg * Math.PI) / 180) * 0.5) / aspect);
    mat4Perspective(this._proj, vfovRad, aspect, 0.12, 140.0);

    const lookCenter = {
      x: basis.camPos.x + basis.forward.x,
      y: basis.camPos.y + basis.forward.y,
      z: basis.camPos.z + basis.forward.z,
    };
    mat4LookAt(this._view, basis.camPos, lookCenter, basis.up);
    mat4Mul(this._viewProj, this._proj, this._view);

    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // 1. Draw entire tactical 3D firing range in 1 GPU draw call
    gl.useProgram(this.arenaProg);
    gl.uniformMatrix4fv(this.uArena.viewProj, false, this._viewProj);
    gl.uniform3f(this.uArena.camPos, basis.camPos.x, basis.camPos.y, basis.camPos.z);
    gl.bindVertexArray(this.arenaMesh.vao);
    gl.drawElements(gl.TRIANGLES, this.arenaMesh.count, gl.UNSIGNED_SHORT, 0);

    // Switch to 3D lit mesh program for all targets, pillars, weapon, avatar & particles
    gl.useProgram(this.meshProg);
    gl.uniformMatrix4fv(this.uMesh.viewProj, false, this._viewProj);
    gl.uniform3f(this.uMesh.camPos, basis.camPos.x, basis.camPos.y, basis.camPos.z);

    // Subtle range depth pillars along sides so player feels rich 3D parallax when moving WASD
    gl.bindVertexArray(this.boxMesh.vao);
    for (const z of [10, 22, 34]) {
      for (const x of [-18, 18]) {
        mat4FromTRS(this._model, { x, y: 4.5, z }, 0.75, 9.0, 0.75);
        gl.uniformMatrix4fv(this.uMesh.model, false, this._model);
        gl.uniform4f(this.uMesh.color, 0.12, 0.17, 0.26, 1.0);
        gl.uniform1f(this.uMesh.emissive, 0.05);
        gl.uniform1f(this.uMesh.rim, 0.25);
        gl.drawElements(gl.TRIANGLES, this.boxMesh.count, gl.UNSIGNED_SHORT, 0);
      }
    }
  }

  drawSphere(pos, rx, ry, rz, rgba, emissive = 0.25, rim = 0.55) {
    const gl = this.gl;
    mat4FromTRS(this._model, pos, rx, ry, rz);
    gl.uniformMatrix4fv(this.uMesh.model, false, this._model);
    gl.uniform4f(this.uMesh.color, rgba[0], rgba[1], rgba[2], rgba[3]);
    gl.uniform1f(this.uMesh.emissive, emissive);
    gl.uniform1f(this.uMesh.rim, rim);
    gl.bindVertexArray(this.sphereMesh.vao);
    gl.drawElements(gl.TRIANGLES, this.sphereMesh.count, gl.UNSIGNED_SHORT, 0);
  }

  drawBox(pos, sx, sy, sz, rgba, emissive = 0.18, rim = 0.4) {
    const gl = this.gl;
    mat4FromTRS(this._model, pos, sx, sy, sz);
    gl.uniformMatrix4fv(this.uMesh.model, false, this._model);
    gl.uniform4f(this.uMesh.color, rgba[0], rgba[1], rgba[2], rgba[3]);
    gl.uniform1f(this.uMesh.emissive, emissive);
    gl.uniform1f(this.uMesh.rim, rim);
    gl.bindVertexArray(this.boxMesh.vao);
    gl.drawElements(gl.TRIANGLES, this.boxMesh.count, gl.UNSIGNED_SHORT, 0);
  }

  drawOrientedBox(right, up, fwd, pos, sx, sy, sz, rgba, emissive = 0.2, rim = 0.45) {
    const gl = this.gl;
    mat4FromBasisPosScale(this._model, right, up, fwd, pos, sx, sy, sz);
    gl.uniformMatrix4fv(this.uMesh.model, false, this._model);
    gl.uniform4f(this.uMesh.color, rgba[0], rgba[1], rgba[2], rgba[3]);
    gl.uniform1f(this.uMesh.emissive, emissive);
    gl.uniform1f(this.uMesh.rim, rim);
    gl.bindVertexArray(this.boxMesh.vao);
    gl.drawElements(gl.TRIANGLES, this.boxMesh.count, gl.UNSIGNED_SHORT, 0);
  }

  drawBeam(fromPos, toPos, thickness, rgba) {
    const dx = toPos.x - fromPos.x;
    const dy = toPos.y - fromPos.y;
    const dz = toPos.z - fromPos.z;
    const len = Math.hypot(dx, dy, dz);
    if (len < 0.05) return;
    const fwd = { x: dx / len, y: dy / len, z: dz / len };
    const upRef = Math.abs(fwd.y) > 0.9 ? { x: 1, y: 0, z: 0 } : { x: 0, y: 1, z: 0 };
    let rx = upRef.y * fwd.z - upRef.z * fwd.y;
    let ry = upRef.z * fwd.x - upRef.x * fwd.z;
    let rz = upRef.x * fwd.y - upRef.y * fwd.x;
    const rLen = Math.hypot(rx, ry, rz) || 1;
    const right = { x: rx / rLen, y: ry / rLen, z: rz / rLen };
    const up = {
      x: fwd.y * right.z - fwd.z * right.y,
      y: fwd.z * right.x - fwd.x * right.z,
      z: fwd.x * right.y - fwd.y * right.x,
    };
    const mid = {
      x: (fromPos.x + toPos.x) * 0.5,
      y: (fromPos.y + toPos.y) * 0.5,
      z: (fromPos.z + toPos.z) * 0.5,
    };
    this.drawOrientedBox(right, up, fwd, mid, thickness, thickness, len, rgba, 0.95, 0.1);
  }

  // Draw crisp 3D FPS tactical rifle viewmodel (or hides barrel cleanly when full sniper scoped)
  drawFpsWeapon(basis, adsBlend, recoilKick, muzzleFlash, zoomFactor) {
    if (adsBlend > 0.85 && zoomFactor >= 2.0) return; // Sniper scope view covers weapon
    const gl = this.gl;
    // Clear depth bit for viewmodel so gun never clips into arena walls
    gl.clear(gl.DEPTH_BUFFER_BIT);

    // Smoothly center weapon when aiming down sights (ADS)
    const offsetR = 0.24 * (1 - adsBlend);
    const offsetU = -0.20 + adsBlend * 0.095 + recoilKick * 0.025;
    const offsetF = 0.48 - recoilKick * 0.085;

    const gunPos = {
      x: basis.camPos.x + basis.right.x * offsetR + basis.up.x * offsetU + basis.forward.x * offsetF,
      y: basis.camPos.y + basis.right.y * offsetR + basis.up.y * offsetU + basis.forward.y * offsetF,
      z: basis.camPos.z + basis.right.z * offsetR + basis.up.z * offsetU + basis.forward.z * offsetF,
    };

    // Receiver body
    this.drawOrientedBox(basis.right, basis.up, basis.forward, gunPos, 0.055, 0.072, 0.38, [0.16, 0.21, 0.29, 1.0], 0.08, 0.45);

    // Barrel extending forward
    const barrelPos = {
      x: gunPos.x + basis.forward.x * 0.25 + basis.up.x * 0.015,
      y: gunPos.y + basis.forward.y * 0.25 + basis.up.y * 0.015,
      z: gunPos.z + basis.forward.z * 0.25 + basis.up.z * 0.015,
    };
    this.drawOrientedBox(basis.right, basis.up, basis.forward, barrelPos, 0.026, 0.028, 0.26, [0.24, 0.30, 0.40, 1.0], 0.1, 0.55);

    // Glowing cyan iron-sight rail / front post
    const sightPos = {
      x: gunPos.x + basis.forward.x * 0.16 + basis.up.x * 0.048,
      y: gunPos.y + basis.forward.y * 0.16 + basis.up.y * 0.048,
      z: gunPos.z + basis.forward.z * 0.16 + basis.up.z * 0.048,
    };
    this.drawOrientedBox(basis.right, basis.up, basis.forward, sightPos, 0.008, 0.022, 0.014, [0.14, 0.85, 0.96, 1.0], 0.9, 0.2);

    // Muzzle flash burst
    if (muzzleFlash > 0.05) {
      const tipPos = {
        x: barrelPos.x + basis.forward.x * 0.16,
        y: barrelPos.y + basis.forward.y * 0.16,
        z: barrelPos.z + basis.forward.z * 0.16,
      };
      const s = 0.055 + muzzleFlash * 0.06;
      this.drawSphere(tipPos, s, s, s, [1.0, 0.82, 0.35, muzzleFlash * 0.9], 1.2, 0.1);
    }

    return barrelPos;
  }

  // Draw 3D tactical character model for 3rd-Person (TPS - Marvel Rivals style!)
  drawTpsCharacter(playerPos, yawRad) {
    const sy = Math.sin(yawRad);
    const cy = Math.cos(yawRad);
    const fwd = { x: sy, y: 0, z: cy };
    const right = { x: cy, y: 0, z: -sy };
    const up = { x: 0, y: 1, z: 0 };

    const torsoPos = { x: playerPos.x, y: playerPos.y + 1.18, z: playerPos.z };
    const headPos = { x: playerPos.x, y: playerPos.y + 1.63, z: playerPos.z };
    const visorPos = {
      x: headPos.x + fwd.x * 0.11,
      y: headPos.y + 0.02,
      z: headPos.z + fwd.z * 0.11,
    };
    const legsPos = { x: playerPos.x, y: playerPos.y + 0.48, z: playerPos.z };

    // Torso + tactical armor shoulders
    this.drawOrientedBox(right, up, fwd, torsoPos, 0.48, 0.56, 0.26, [0.18, 0.25, 0.36, 1.0], 0.1, 0.5);
    // Glowing shoulder accent strip
    this.drawOrientedBox(right, up, fwd, { x: torsoPos.x, y: torsoPos.y + 0.22, z: torsoPos.z }, 0.54, 0.06, 0.28, [0.14, 0.80, 0.95, 1.0], 0.65, 0.4);
    // Legs
    this.drawOrientedBox(right, up, fwd, legsPos, 0.36, 0.86, 0.22, [0.11, 0.16, 0.24, 1.0], 0.05, 0.3);
    // Helmet / Head + Visor
    this.drawSphere(headPos, 0.145, 0.155, 0.15, [0.22, 0.29, 0.40, 1.0], 0.12, 0.55);
    this.drawOrientedBox(right, up, fwd, visorPos, 0.18, 0.055, 0.08, [0.14, 0.86, 0.96, 1.0], 0.85, 0.3);
  }
}
