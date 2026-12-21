// 液态玻璃 optics 引擎
// 严格依据《液态玻璃技术方案 v3》：CSS 定义形，WebGL 定义光，生命周期保证它一直是活的。
// 方案五层：场景状态 → 背景采样 → Optics 引擎 → 几何遮罩 → UI 组件。
// 关键约束：
//  1) 所有玻璃共用同一张全屏背景源（background source），按元素屏幕位置局部重采样
//  2) createOptics(target) 是唯一入口
//  3) 圆角遮罩与真实 border-radius 同步
//  4) 同一套 shader + uniforms；左上强、右下弱的 edge glint
//  5) resize / scroll / theme / background 变化时 refresh
//  6) dispose 释放 WebGL 与 observers；WebGL 不可用时保留 CSS fallback
// 一句话：像潮湿空气里的玻璃，不像奶白塑料。

import { $ } from './ui.js?v=20261222000500';
import { kvGet, getMedia } from './store.js?v=20261222000500';

// baseline preset（方案第 6 页）
export const BASELINE = { refract: 26, tint: 0, blur: 0, edge: 25, shine: 13, wobble: 15, radius: 22 };

const VERT = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

// 圆角矩形 SDF + 全表面折射 + 内部波动 + 左上/右下 edge glint（均来自方案第 5 页）
const FRAG = `
precision mediump float;
varying vec2 vUv;
uniform sampler2D uBg;
uniform vec2  uSize;
uniform float uRadius;
uniform float uRefract;
uniform float uTint;
uniform float uBlur;
uniform float uEdge;
uniform float uShine;
uniform float uWobble;
uniform float uTime;
uniform vec3  uTintColor;

float roundBoxSDF(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
}

// 低频双轴扰动：中心轻、边缘更明显
vec2 interiorWave(vec2 uv, float amp, float t) {
  float dx = sin(uv.y * 9.0 + t * 0.9) * 0.5 + sin(uv.y * 21.0 - t * 0.6) * 0.25;
  float dy = cos(uv.x * 8.0 - t * 0.7) * 0.5 + cos(uv.x * 19.0 + t * 0.5) * 0.25;
  return vec2(dx, dy) * amp;
}

void main() {
  vec2 px = vUv * uSize;
  vec2 halfSize = uSize * 0.5;
  float d = roundBoxSDF(px - halfSize, halfSize - 1.0, uRadius);

  // 圆角遮罩：只让光学存在于真实圆角内部
  float mask = 1.0 - smoothstep(-1.0, 1.0, d);
  if (mask <= 0.001) discard;

  // 到边界的距离（内部为正），0 中心 -> 1 边缘
  float borderDist = clamp(-d / max(min(uSize.x, uSize.y) * 0.5, 1.0), 0.0, 1.0);
  float edgeFactor = pow(1.0 - borderDist, 1.6);

  // 全表面折射：中心到边缘连续变化，不是只扭边缘
  float bend = (uRefract / 1000.0) * (0.35 + edgeFactor * 1.25);
  vec2 wave = interiorWave(vUv, (uWobble / 1000.0) * (0.3 + edgeFactor), uTime) * bend;
  vec2 dir = normalize((px - halfSize) + 1e-5);
  vec2 offset = dir * bend * (0.45 + edgeFactor) + wave;

  vec2 sampleUv = clamp(vUv + offset, 0.001, 0.999);
  vec3 color = texture2D(uBg, sampleUv).rgb;

  // 轻度模糊：多次偏移采样（baseline blur=0，默认跳过）
  if (uBlur > 0.5) {
    float b = uBlur / 600.0;
    vec3 acc = color;
    acc += texture2D(uBg, clamp(sampleUv + vec2( b, 0.0), 0.001, 0.999)).rgb;
    acc += texture2D(uBg, clamp(sampleUv + vec2(-b, 0.0), 0.001, 0.999)).rgb;
    acc += texture2D(uBg, clamp(sampleUv + vec2(0.0,  b), 0.001, 0.999)).rgb;
    acc += texture2D(uBg, clamp(sampleUv + vec2(0.0, -b), 0.001, 0.999)).rgb;
    color = mix(color, acc / 5.0, 0.7);
  }

  // 低 tint，让背景自己说话
  color = mix(color, uTintColor, uTint);

  // edge glint：左上强、右下弱；绝不整圈死白描边
  // canvas 坐标 y 向下：atan(dy,dx)，左上≈-2.38rad，右下≈0.76rad
  float ang = atan(px.y - halfSize.y, px.x - halfSize.x);
  float hairline    = exp(-pow((-d + 0.55) / 0.62, 2.0)); // -d = 距边界像素，约 0.55px 处最亮
  float upperLeft   = exp(-pow((ang + 2.38) / 0.60, 2.0));
  float lowerRight  = exp(-pow((ang - 0.76) / 0.62, 2.0));
  float edgeGlint   = hairline * (upperLeft * 0.66 + lowerRight * 0.48);
  color = mix(color, vec3(1.0), clamp(edgeGlint * (uEdge / 25.0) * (uShine / 13.0) * 0.82, 0.0, 0.8));

  // 顶部柔和高光带（潮湿空气感，不是奶白塑料）
  float topSheen = exp(-pow((vUv.y - 0.94) / 0.10, 2.0)) * 0.12 * (uShine / 13.0);
  color += vec3(topSheen);

  gl_FragColor = vec4(color, mask);
}`;

function compile(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const msg = gl.getShaderInfoLog(s);
    gl.deleteShader(s);
    throw new Error('Shader 编译失败：' + msg);
  }
  return s;
}

// ---------- 统一背景源 ----------
// 一张全屏 bgCanvas = 真实屏幕背景（主题渐变 + 花纹 + 可能的自定义壁纸）。
// 所有玻璃从这里按元素屏幕位置重采样，保证空间关系不穿帮、折射内容与壁纸一致。
let bgCanvas = null;
let bgVersion = 0;
let bgCustomId = '';
let bgCustomUrl = '';
let bgCustomImg = null;

export function getBackgroundSource() {
  if (!bgCanvas) bgCanvas = document.createElement('canvas');
  return bgCanvas;
}

// 160deg 线性渐变（复刻 base.css 的 linear-gradient(160deg,...)）
function linear160(c, w, h, stops) {
  const a = 160 * Math.PI / 180;
  const dx = Math.sin(a), dy = -Math.cos(a);
  const L = Math.abs(w * Math.sin(a)) + Math.abs(h * Math.cos(a));
  const x0 = w / 2 - dx * L / 2, y0 = h / 2 - dy * L / 2;
  const x1 = w / 2 + dx * L / 2, y1 = h / 2 + dy * L / 2;
  const g = c.createLinearGradient(x0, y0, x1, y1);
  stops.forEach(([p, col]) => g.addColorStop(p, col));
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
}

// 椭圆径向渐变（复刻 radial-gradient ellipse at x% y%）
function radial(c, w, h, cx, cy, rx, ry, stops) {
  c.save();
  c.translate(cx * w, cy * h);
  c.scale(rx * w, ry * h);
  const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  stops.forEach(([p, col]) => g.addColorStop(p, col));
  c.fillStyle = g;
  c.fillRect(-1, -1, 2, 2); // 覆盖整个缩放后的单位圆区域
  c.restore();
}

// 低对比花纹线稿（让折射可见；复刻 .wallpaper::after 的 SVG tile）
function drawPattern(c, w, h, dark) {
  c.save();
  c.strokeStyle = dark ? 'rgba(255,255,255,.045)' : 'rgba(190,196,208,.34)';
  c.lineWidth = 1;
  const tile = 150;
  for (let y = 20; y < h + tile; y += tile) {
    for (let x = 20; x < w + tile; x += tile) {
      c.beginPath();
      c.moveTo(x + 20 * 0.166, y + 30 * 0.166);
      c.bezierCurveTo(x + 28 * 0.166, y + 20 * 0.166, x + 38 * 0.166, y + 24 * 0.166, x + 38 * 0.166, y + 34 * 0.166);
      c.bezierCurveTo(x + 38 * 0.166, y + 42 * 0.166, x + 28 * 0.166, y + 46 * 0.166, x + 22 * 0.166, y + 40 * 0.166);
      c.stroke();
      c.beginPath();
      c.arc(x + 52 * 0.166, y + 86 * 0.166, 3, 0, Math.PI * 2);
      c.stroke();
      c.beginPath();
      c.arc(x + 100 * 0.166, y + 26 * 0.166, 2.4, 0, Math.PI * 2);
      c.stroke();
    }
  }
  c.restore();
}

function drawCover(c, img, w, h) {
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
  if (!iw || !ih) return false;
  const scale = Math.max(w / iw, h / ih);
  const dw = iw * scale, dh = ih * scale;
  c.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
  return true;
}

// 读取真实壁纸状态并重画背景源。异步加载自定义壁纸，加载完再刷新一次。
export async function refreshBackground() {
  const screen = $('#screen');
  if (!screen) return;
  const w = Math.max(1, Math.round(screen.clientWidth));
  const h = Math.max(1, Math.round(screen.clientHeight));
  bgCanvas = bgCanvas || document.createElement('canvas');
  bgCanvas.width = w;
  bgCanvas.height = h;
  const c = bgCanvas.getContext('2d');
  const dark = $('#phone')?.classList.contains('theme-dark');
  const warm = $('#wallpaper')?.classList.contains('wallpaper--warm');

  // 主题渐变（与 base.css 对齐）
  if (dark) {
    c.fillStyle = '#17181c';
    c.fillRect(0, 0, w, h);
    radial(c, w, h, 0.20, 0.0, 0.70, 0.55, [[0, '#2a2d34'], [0.6, 'rgba(42,45,52,0)'], [1, 'rgba(42,45,52,0)']]);
    linear160(c, w, h, [[0, 'rgba(29,31,36,.55)'], [1, 'rgba(16,17,20,.85)']]);
    drawPattern(c, w, h, true);
  } else if (warm) {
    c.fillStyle = '#f7f2ec';
    c.fillRect(0, 0, w, h);
    radial(c, w, h, 0.80, 0.06, 0.60, 0.45, [[0, 'rgba(255,255,255,.95)'], [0.65, 'rgba(255,255,255,0)'], [1, 'rgba(255,255,255,0)']]);
    linear160(c, w, h, [[0, 'rgba(247,242,236,.4)'], [1, 'rgba(234,223,212,.6)']]);
    drawPattern(c, w, h, false);
  } else {
    c.fillStyle = '#eef0f3';
    c.fillRect(0, 0, w, h);
    radial(c, w, h, 0.78, 0.08, 0.60, 0.45, [[0, 'rgba(255,255,255,.95)'], [0.7, 'rgba(255,255,255,0)'], [1, 'rgba(255,255,255,0)']]);
    radial(c, w, h, 0.10, 0.92, 0.70, 0.55, [[0, 'rgba(216,220,228,.7)'], [0.65, 'rgba(216,220,228,0)'], [1, 'rgba(216,220,228,0)']]);
    linear160(c, w, h, [[0, 'rgba(244,245,248,.35)'], [0.55, 'rgba(236,238,242,.35)'], [1, 'rgba(228,231,236,.55)']]);
    drawPattern(c, w, h, false);
  }

  // 自定义壁纸：kv deskWpId → media Blob → objectURL → Image（cover 铺满，盖在渐变上）
  const id = kvGet('deskWpId', '');
  if (id) {
    if (id !== bgCustomId || !bgCustomImg) {
      bgCustomId = id;
      try {
        const rec = await getMedia(id);
        if (rec?.blob) {
          if (bgCustomUrl) URL.revokeObjectURL(bgCustomUrl);
          bgCustomUrl = URL.createObjectURL(rec.blob);
          const img = new Image();
          await new Promise((res) => { img.onload = res; img.onerror = res; img.src = bgCustomUrl; });
          bgCustomImg = (img.complete && img.naturalWidth) ? img : null;
        } else bgCustomImg = null;
      } catch (_) { bgCustomImg = null; }
    }
    if (bgCustomImg) drawCover(c, bgCustomImg, w, h);
  } else {
    bgCustomImg = null;
    bgCustomId = '';
  }

  bgVersion++;
  for (const inst of instances) inst.refresh();
}

// ---------- 单一入口 ----------
const instances = new Set();
let rafId = null;
let startTime = performance.now();

function tick() {
  const t = (performance.now() - startTime) / 1000;
  instances.forEach(inst => { if (inst.visible) inst.frame(t); });
  rafId = requestAnimationFrame(tick);
}
function ensureLoop() { if (!rafId) rafId = requestAnimationFrame(tick); }
function stopLoop() { if (rafId) { cancelAnimationFrame(rafId); rafId = null; } }

/**
 * 给目标 DOM 挂上液态玻璃。返回 { frame, refresh, dispose, ok }。
 * WebGL 不可用 / 编译失败时 ok=false，自动保留 CSS fallback（.glass-fallback）。
 */
export function createOptics(target, options = {}) {
  const cfg = { ...BASELINE, ...options };
  const canvas = document.createElement('canvas');
  canvas.className = 'optics-canvas';
  target.appendChild(canvas);
  target.classList.add('learning-liquid');

  const inst = { visible: true, ok: false, refresh() {}, frame() {}, dispose() {} };
  let gl, program, tex, buf, u = {}, ro, io, so;
  const uniforms = {
    uSize: [target.clientWidth, target.clientHeight],
    uRadius: cfg.radius, uRefract: cfg.refract, uTint: cfg.tint, uBlur: cfg.blur,
    uEdge: cfg.edge, uShine: cfg.shine, uWobble: cfg.wobble,
    uTintColor: [0.42, 0.48, 0.62],
  };

  try {
    gl = canvas.getContext('webgl', { premultipliedAlpha: false, alpha: true, antialias: true });
    if (!gl) throw new Error('WebGL unavailable');
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); // 纹理 v=1 对应图像顶部，与屏幕方向一致
    const prog = gl.createProgram();
    gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    gl.useProgram(prog);
    program = prog;

    buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    ['uBg','uSize','uRadius','uRefract','uTint','uBlur','uEdge','uShine','uWobble','uTime','uTintColor']
      .forEach(n => { u[n] = gl.getUniformLocation(prog, n); });

    tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    // 从统一背景源按元素屏幕位置采样（方案第 3 页）
    const screen = $('#screen');
    const syncBackdrop = () => {
      const src = getBackgroundSource();
      const rect = target.getBoundingClientRect();
      const screenRect = screen.getBoundingClientRect();
      const bw = Math.max(1, Math.round(target.clientWidth));
      const bh = Math.max(1, Math.round(target.clientHeight));
      const off = document.createElement('canvas');
      off.width = bw; off.height = bh;
      const oc = off.getContext('2d');
      const sx = (rect.left - screenRect.left) * (src.width / screenRect.width);
      const sy = (rect.top - screenRect.top) * (src.height / screenRect.height);
      const sw = bw * (src.width / screenRect.width);
      const sh = bh * (src.height / screenRect.height);
      oc.drawImage(src, sx, sy, sw, sh, 0, 0, bw, bh);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, off);
      uniforms.uSize = [bw, bh];
    };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = target.clientWidth, h = target.clientHeight;
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      gl.viewport(0, 0, canvas.width, canvas.height);
      syncBackdrop();
    };

    inst.refresh = () => { if (inst.visible) syncBackdrop(); };
    inst.frame = (t) => {
      if (!inst.visible) return;
      gl.useProgram(program);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(u.uBg, 0);
      gl.uniform2f(u.uSize, uniforms.uSize[0], uniforms.uSize[1]);
      gl.uniform1f(u.uRadius, uniforms.uRadius);
      gl.uniform1f(u.uRefract, uniforms.uRefract);
      gl.uniform1f(u.uTint, uniforms.uTint);
      gl.uniform1f(u.uBlur, uniforms.uBlur);
      gl.uniform1f(u.uEdge, uniforms.uEdge);
      gl.uniform1f(u.uShine, uniforms.uShine);
      gl.uniform1f(u.uWobble, uniforms.uWobble);
      gl.uniform1f(u.uTime, t);
      gl.uniform3f(u.uTintColor, uniforms.uTintColor[0], uniforms.uTintColor[1], uniforms.uTintColor[2]);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };

    ro = new ResizeObserver(resize);
    ro.observe(target);
    io = new IntersectionObserver(entries => {
      inst.visible = entries[0].isIntersecting;
      if (inst.visible) syncBackdrop();
    }, { threshold: 0.01 });
    io.observe(target);
    so = () => syncBackdrop();
    window.addEventListener('scroll', so, true);

    refreshBackground(); // 确保背景源就绪（异步，完成后内部会 refresh 所有实例）
    resize();
    inst.ok = true;
    target.classList.add('glass-on');
    instances.add(inst);
    ensureLoop();
  } catch (err) {
    // fallback：CSS 近似（低 tint / 低 blur，让背景自己说话）
    canvas.remove();
    target.classList.remove('learning-liquid');
    target.classList.add('glass-fallback');
    console.warn('[optics] fallback:', err.message);
  }

  inst.dispose = () => {
    instances.delete(inst);
    ro?.disconnect(); io?.disconnect();
    if (so) window.removeEventListener('scroll', so, true);
    if (gl) {
      gl.deleteTexture(tex); gl.deleteBuffer(buf); gl.deleteProgram(program);
    }
    canvas.remove();
    target.classList.remove('learning-liquid', 'glass-on');
    if (instances.size === 0) stopLoop();
  };
  return inst;
}

// 主题 / 背景变化时刷新所有玻璃
export function refreshAll() { refreshBackground(); }

// 供外部更新单个玻璃的参数
export function tune(inst, patch) {
  if (!inst?.ok) return;
  const c = inst._cfg || (inst._cfg = {});
  Object.assign(c, patch);
}
