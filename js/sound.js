// 全局提示音模块：合成音 + 用户上传音效。开关与自定义音频存本机 kv / IndexedDB。
// 挂在 window.fhBeep 上，供聊天发送/接收等处调用；不依赖任何 App 是否打开。
import { el, icon, toast } from './ui.js?v=20261228181807';
import * as store from './store.js?v=20261228181807';

const ON_KEY = 'fhSoundOn';
const ID_KEY = (k) => `fhCustomSound_${k}`;   // send / receive / key
const KINDS = [
  { k: 'send', label: '发送音', desc: '发出一条消息时', def: 'pluck-001' },
  { k: 'receive', label: '接收音', desc: '收到 AI 回复时', def: 'glass-001' },
  { k: 'key', label: '按键音', desc: '点按输入区时', def: 'click-002' },
  { k: 'sheetOpen', label: '弹出抽屉', desc: '打开小组件库等抽屉时', def: 'open-002' },
  { k: 'sheetClose', label: '收起抽屉', desc: '关掉抽屉时', def: 'close-002' },
  { k: 'widgetAdd', label: '添加小组件', desc: '小组件加到桌面时', def: 'drop-004' },
  { k: 'widgetDel', label: '移除小组件', desc: '删掉一个小组件时', def: 'minimize-003' },
];
// 内置音效库（2026-12-27）：Kenney Interface Sounds / UI Audio，CC0 公有领域，见 assets/sfx/LICENSE-*.txt。
// 原包是 OGG/WAV，转成单声道 mp3（iOS Safari 放不了 OGG）。
export const LIBRARY = [
  ['pluck-001', '拨弦'], ['pluck-002', '拨弦 2'], ['drop-002', '水滴'], ['drop-004', '轻落'], ['glass-001', '玻璃'], ['glass-003', '玻璃 2'],
  ['confirmation-001', '确认'], ['confirmation-002', '确认 2'], ['bong-001', '咚'], ['question-001', '疑问'], ['maximize-004', '上扬'], ['maximize-006', '展开'],
  ['minimize-003', '收拢'], ['open-002', '打开'], ['close-002', '关闭'], ['back-001', '返回'], ['click-001', '咔哒'], ['click-002', '轻点'],
  ['tick-001', '滴答'], ['select-001', '选择'], ['select-003', '选择 2'], ['switch-001', '开关'], ['toggle-002', '拨动'], ['scroll-002', '滚轮'],
  ['ui-click3', '按钮'], ['ui-rollover3', '划过'], ['ui-switch13', '机械开关'], ['error-004', '出错'], ['glitch-001', '故障'], ['scratch-002', '刮擦'],
];
const PICK_KEY = (k) => `fhSoundPick_${k}`;   // 'synth' | 'b:<id>'；没设就用 KINDS 里的默认
const kindOf = (k) => KINDS.find(x => x.k === k);
export function getPick(k) { return store.kvGet(PICK_KEY(k), '') || (kindOf(k)?.def ? 'b:' + kindOf(k).def : 'synth'); }
export function setPick(k, v) { store.kvSet(PICK_KEY(k), v); }
const bufCache = new Map();
async function playBuiltin(id) {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  const url = `./assets/sfx/${id}.mp3`;
  if (Ctx) {
    try {
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') await audioCtx.resume();
      let buf = bufCache.get(id);
      if (!buf) { const ab = await (await fetch(url)).arrayBuffer(); buf = await new Promise((res, rej) => audioCtx.decodeAudioData(ab, res, rej)); bufCache.set(id, buf); }
      const src = audioCtx.createBufferSource(), g = audioCtx.createGain(); g.gain.value = 0.8;
      src.buffer = buf; src.connect(g); g.connect(audioCtx.destination); src.start();
      return true;
    } catch (_) {}
  }
  try { const a = new Audio(url); a.volume = 0.8; await a.play(); return true; } catch (_) { return false; }
}

export const isOn = () => store.kvGet(ON_KEY, false) === true;
export function setOn(v) { store.kvSet(ON_KEY, !!v); }
export const hasCustom = (k) => !!store.kvGet(ID_KEY(k), '');
export async function clearCustom(k) {
  const id = store.kvGet(ID_KEY(k), '');
  if (id) { try { await store.del('media', id); } catch (_) {} }
  store.kvSet(ID_KEY(k), '');
}
export async function upload(k, file) {
  if (!file) return;
  const id = await store.saveMedia(file, `${k}-${Date.now()}`, file.type || 'audio/*');
  store.kvSet(ID_KEY(k), id);
}

let audioCtx = null;
function synth(kind) {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const ac = audioCtx;
    const o = ac.createOscillator(), g = ac.createGain();
    o.connect(g); g.connect(ac.destination);
    const map = { send: [660, 880], receive: [520, 660], key: [880, 990] };
    const [a, b] = map[kind] || map.send;
    o.type = 'sine';
    o.frequency.setValueAtTime(a, ac.currentTime);
    o.frequency.exponentialRampToValueAtTime(b, ac.currentTime + .09);
    g.gain.setValueAtTime(.0001, ac.currentTime);
    g.gain.exponentialRampToValueAtTime(.14, ac.currentTime + .01);
    g.gain.exponentialRampToValueAtTime(.0001, ac.currentTime + .16);
    o.start(); o.stop(ac.currentTime + .17);
  } catch (_) {}
}

// 播放：优先用户上传的音频，失败回退合成音。被 window.fhBeep 调用（可不 await）。
export async function play(kind = 'send') {
  if (!isOn()) return;
  const id = store.kvGet(ID_KEY(kind), '');
  if (id) {
    try {
      const rec = await store.getMedia(id);
      if (rec?.blob) {
        const url = URL.createObjectURL(rec.blob);
        const a = new Audio(url);
        a.volume = 0.9;
        await a.play();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
        return;
      }
    } catch (_) {}
  }
  await playPicked(kind);
}
async function playPicked(kind) {
  const pick = getPick(kind);
  if (pick.startsWith('b:') && await playBuiltin(pick.slice(2))) return;
  synth(kind);
}

// 试听：忽略总开关（用于设置页试听），其余同 play
export async function preview(kind = 'send') {
  const id = store.kvGet(ID_KEY(kind), '');
  if (id) {
    try {
      const rec = await store.getMedia(id);
      if (rec?.blob) {
        const url = URL.createObjectURL(rec.blob);
        const a = new Audio(url); a.volume = 0.9;
        await a.play();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
        return;
      }
    } catch (_) {}
  }
  await playPicked(kind);
}

// 音效设置面板（DOM 节点），总设置与功能一览共用
export function panel() {
  const wrap = el('div', { class: 'fh-card-static sound-panel' });
  const on = isOn();
  const rows = KINDS.map(x => `
    <div class="sound-row" data-kind="${x.k}">
      <div class="sound-row__info"><b>${x.label}</b><span>${x.desc} · <em data-state="${x.k}">${hasCustom(x.k) ? '自定义音效' : '音效库'}</em></span></div>
      <div class="sound-row__ops">
        <select class="fh-input sound-pick" data-pick="${x.k}">
          <option value="synth"${getPick(x.k) === 'synth' ? ' selected' : ''}>系统合成音</option>
          ${LIBRARY.map(([id, n]) => `<option value="b:${id}"${getPick(x.k) === 'b:' + id ? ' selected' : ''}>${n}</option>`).join('')}
        </select>
        <button class="fh-btn fh-btn--ghost" data-preview="${x.k}">试听</button>
        <label class="fh-btn fh-btn--ghost sound-upload">上传<input type="file" accept="audio/*" data-upload="${x.k}" hidden /></label>
        <button class="fh-btn fh-btn--ghost" data-clear="${x.k}" ${hasCustom(x.k) ? '' : 'hidden'}>还原</button>
      </div>
    </div>`).join('');
  wrap.innerHTML = `
    <div class="fh-row">
      <span class="fh-row__ico">${icon('music')}</span>
      <div class="fh-row__txt"><b>提示音效</b><span>发送与收到消息时的轻提示音</span></div>
      <input class="switch" type="checkbox" id="sp-on" ${on ? 'checked' : ''}/>
    </div>
    <p class="fh-hint">开启后，聊天发送 / 收到消息会播放下面的音效；每种音效都可上传自己的音频文件（mp3 / m4a / wav 等），没上传就用音效库里选的（30 个免费可商用的 Kenney 音效），也可以选系统合成音。</p>
    <div class="sound-rows">${rows}</div>`;
  const sw = wrap.querySelector('#sp-on');
  sw.addEventListener('change', e => { setOn(e.target.checked); toast(e.target.checked ? '音效已开启' : '音效已关闭'); if (e.target.checked) preview('send'); });
  wrap.querySelectorAll('[data-pick]').forEach(sel => sel.addEventListener('change', () => { setPick(sel.dataset.pick, sel.value); preview(sel.dataset.pick); }));
  wrap.querySelectorAll('[data-preview]').forEach(b => b.addEventListener('click', () => preview(b.dataset.preview)));
  wrap.querySelectorAll('[data-upload]').forEach(inp => inp.addEventListener('change', async () => {
    const file = inp.files && inp.files[0];
    if (!file) return;
    await upload(inp.dataset.upload, file);
    toast('音效已上传');
    const row = inp.closest('.sound-row');
    row.querySelector('[data-state]').textContent = '自定义音效';
    row.querySelector('[data-clear]').hidden = false;
    preview(inp.dataset.upload);
  }));
  wrap.querySelectorAll('[data-clear]').forEach(b => b.addEventListener('click', async () => {
    await clearCustom(b.dataset.clear);
    const row = b.closest('.sound-row');
    row.querySelector('[data-state]').textContent = '音效库';
    b.hidden = true;
    toast('已还原为系统音效');
  }));
  return wrap;
}
