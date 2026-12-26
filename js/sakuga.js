// sakuga-vfx 接入（finktheartist/sakuga-vfx，MIT）。原文件放在 vendor/sakuga/，一字不改，
// 按需用普通 <script> 标签加载（不是 module），第一次用到才下载，不拖慢开机。
// 特效全由组件自己画；这里只负责：何时加载、套黑白「Manga Ink」配色、把它们放到场景里。
import { kvGet, kvSet } from './store.js?v=20261226144000';

const BASE = './vendor/sakuga/';
const loading = {};
const TAG = { button: 'sakuga-button', toggle: 'sakuga-toggle', dialog: 'sakuga-dialog', toast: 'sakuga-toast' };

export const sakugaOn = () => kvGet('sakugaFx', true) !== false;
export const setSakugaOn = (v) => kvSet('sakugaFx', !!v);

function tone() {
  const fx = window.SakugaFX; if (!fx || fx.__pb) return;
  fx.__pb = true;
  // 组件自带的黑白主题：只换成小手机的黑白，不加别的颜色
  fx.tune.theme = 'Manga Ink'; fx.tune.accent = '#111118'; fx.applyTune();
  const r = document.documentElement.style;
  r.setProperty('--sk-card', '#ffffff'); r.setProperty('--sk-acc', '#111118');
}

export function loadSakuga(name) {
  if (loading[name]) return loading[name];
  loading[name] = new Promise((res, rej) => {
    if (customElements.get(TAG[name])) { tone(); return res(); }
    const s = document.createElement('script');
    s.src = `${BASE}${name}.js?v=20261226144000`;
    s.onload = () => customElements.whenDefined(TAG[name]).then(() => { tone(); res(); });
    s.onerror = () => { delete loading[name]; rej(new Error('sakuga load failed')); };
    document.head.append(s);
  });
  return loading[name];
}

// ---------- Toast：右侧滑入落地，扬起尘土 + ズザッ ----------
let toastEl = null;
export async function sakugaToast(text, seconds = 2.6) {
  await loadSakuga('toast');
  if (!toastEl || !toastEl.isConnected) {
    toastEl = document.createElement('sakuga-toast');
    toastEl.className = 'pb-sk-toast';
    (document.querySelector('.phone') || document.body).append(toastEl);
  }
  toastEl.setAttribute('duration', String(seconds));
  // 等组件把 shadow 内容画好再 show
  await new Promise(r => requestAnimationFrame(() => r()));
  toastEl.show(text);
  return toastEl;
}

// ---------- 弹窗：从天而降砸地（ヒュン! → ズドン!），关闭时向上收走（シュッ!） ----------
export async function sakugaConfirm({ title, body = '', confirmText = '确认', cancelText = '取消' }) {
  await loadSakuga('dialog');
  return new Promise(resolve => {
    const wrap = document.createElement('div'); wrap.className = 'pb-sk-dialog';
    const d = document.createElement('sakuga-dialog'); d.setAttribute('heading', title || '');
    wrap.append(d); (document.querySelector('.phone') || document.body).append(wrap);
    const sr = d.shadowRoot;
    const tmp = document.createElement('div'); tmp.innerHTML = body;
    const p = sr.querySelector('.inner p'); if (p) { const t = tmp.textContent.trim(); p.textContent = t; p.hidden = !t; }
    sr.querySelector('.acts .cancel').textContent = cancelText;
    sr.querySelector('.acts .confirm').textContent = confirmText;
    sr.querySelector('.trig').style.display = 'none';
    let done = false;
    d.addEventListener('close', (e) => {
      if (done) return; done = true;
      resolve(e.detail?.reason === 'confirm');
      wrap.classList.add('is-out');
      setTimeout(() => wrap.remove(), 420);
    });
    wrap.addEventListener('click', (e) => { if (e.target === wrap) d.close('cancel'); });
    requestAnimationFrame(() => { wrap.classList.add('is-in'); d.open(); });
  });
}

// ---------- 开关 ----------
export async function sakugaToggle({ label = '', checked = false, onChange } = {}) {
  await loadSakuga('toggle');
  const t = document.createElement('sakuga-toggle');
  t.setAttribute('label', label); if (checked) t.setAttribute('checked', '');
  t.className = 'pb-sk-toggle';
  if (onChange) t.addEventListener('change', () => onChange(t.checked));
  return t;
}

// ---------- 按钮 ----------
export async function sakugaButton(text, { variant = '', onClick } = {}) {
  await loadSakuga('button');
  const b = document.createElement('sakuga-button');
  if (variant) b.setAttribute('variant', variant);
  b.textContent = text; b.className = 'pb-sk-button';
  if (onClick) b.addEventListener('click', () => onClick(b));
  return b;
}

// ---------- 好感度升级：跨过 10 的整数档（如 58→61 越过 60）才算升级 ----------
function onState(e) {
  const { roleId, state, prev, fallback } = e.detail || {};
  if (fallback || !sakugaOn() || !prev || !state) return;
  const a = Math.round(Number(prev.affection)), b = Math.round(Number(state.affection));
  if (!(b > a) || Math.floor(b / 10) <= Math.floor(a / 10)) return;
  sakugaToast(`好感升级 · ${b}`);
}

export function initSakuga() {
  window.addEventListener('affection-levelup', onState);
  window.pbSakuga = { loadSakuga, sakugaToast, sakugaConfirm, sakugaToggle, sakugaButton, sakugaOn };
}
