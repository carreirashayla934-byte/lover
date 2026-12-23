// 全局提示音模块：合成音 + 用户上传音效。开关与自定义音频存本机 kv / IndexedDB。
// 挂在 window.fhBeep 上，供聊天发送/接收等处调用；不依赖任何 App 是否打开。
import { el, icon, toast } from './ui.js?v=20261224033000';
import * as store from './store.js?v=20261224033000';

const ON_KEY = 'fhSoundOn';
const ID_KEY = (k) => `fhCustomSound_${k}`;   // send / receive / key
const KINDS = [
  { k: 'send', label: '发送音', desc: '发出一条消息时' },
  { k: 'receive', label: '接收音', desc: '收到 AI 回复时' },
  { k: 'key', label: '按键音', desc: '点按输入区时' },
];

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
  synth(kind);
}

// 音效设置面板（DOM 节点），总设置与功能一览共用
export function panel() {
  const wrap = el('div', { class: 'fh-card-static sound-panel' });
  const on = isOn();
  const rows = KINDS.map(x => `
    <div class="sound-row" data-kind="${x.k}">
      <div class="sound-row__info"><b>${x.label}</b><span>${x.desc} · <em data-state="${x.k}">${hasCustom(x.k) ? '自定义音效' : '系统合成音'}</em></span></div>
      <div class="sound-row__ops">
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
    <p class="fh-hint">开启后，聊天发送 / 收到消息会播放下面的音效；每种音效都可上传自己的音频文件（mp3 / m4a / wav 等），未上传则用系统合成音。</p>
    <div class="sound-rows">${rows}</div>`;
  const sw = wrap.querySelector('#sp-on');
  sw.addEventListener('change', e => { setOn(e.target.checked); toast(e.target.checked ? '音效已开启' : '音效已关闭'); if (e.target.checked) preview('send'); });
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
    row.querySelector('[data-state]').textContent = '系统合成音';
    b.hidden = true;
    toast('已还原为系统音效');
  }));
  return wrap;
}
