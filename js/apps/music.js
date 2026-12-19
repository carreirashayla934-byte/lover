// 音乐：本地音频文件播放列表（Blob URL），播放/暂停/下一首，存 kv 索引。
import { el, icon, toast, escapeHtml } from '../ui.js?v=20261220060000';
import * as store from '../store.js?v=20261220060000';

export const id = 'music';
export const name = '音乐';
export const iconName = 'music';

let audio = null;
let playlist = [];
let current = -1;

async function loadList() {
  const rows = await store.getAll('media');
  playlist = rows.filter(m => (m.type || '').startsWith('audio/'));
}

export async function render(root, ctx) {
  root.classList.add('app-music');
  const bar = root.parentElement.querySelector('.appbar');
  bar.querySelector('.appbar__actions').innerHTML = '';
  const add = el('button', { class: 'icon-btn', title: '添加音乐' });
  add.innerHTML = icon('plus');
  add.addEventListener('click', () => fileInput.click());
  bar.querySelector('.appbar__actions').append(add);
  const fileInput = el('input', { type: 'file', accept: 'audio/*', multiple: true, style: 'display:none' });
  bar.append(fileInput);
  fileInput.addEventListener('change', async () => {
    for (const f of Array.from(fileInput.files || [])) await store.saveMedia(f, f.name, f.type);
    toast('已添加'); fileInput.value = ''; list();
  });

  await loadList();
  root.innerHTML = `
    <div class="music-cover">${icon('music')}</div>
    <div class="card">
      <div class="card__title" id="music-title">选择一首歌</div>
      <div class="card__sub" id="music-sub">从下方列表播放本地音乐</div>
    </div>
    <div class="music-bar">
      <button class="icon-btn" id="music-prev" title="上一首">${icon('back')}</button>
      <button class="icon-btn" id="music-play" title="播放">${icon('play')}</button>
      <button class="icon-btn" id="music-next" title="下一首">${icon('chevron')}</button>
    </div>
    <div class="section-title">播放列表</div>
    <div class="card" id="music-list"></div>`;

  const playBtn = root.querySelector('#music-play');
  const titleEl = root.querySelector('#music-title');
  const subEl = root.querySelector('#music-sub');

  function play(i) {
    if (!playlist.length) { toast('请先添加音乐'); return; }
    current = (i + playlist.length) % playlist.length;
    const m = playlist[current];
    if (audio) { audio.pause(); URL.revokeObjectURL(audio.src); }
    audio = new Audio(URL.createObjectURL(m.blob));
    audio.onended = () => play(current + 1);
    audio.play().then(() => {
      titleEl.textContent = m.name || '未命名';
      subEl.textContent = `第 ${current + 1} / ${playlist.length} 首`;
      playBtn.innerHTML = icon('pause');
      window.pbAppThought?.('music', m.name || '这一首', '', { track: current + 1 });
      list();
    }).catch(() => toast('无法播放该音频'));
  }
  function toggle() {
    if (!audio) { play(0); return; }
    if (audio.paused) { audio.play(); playBtn.innerHTML = icon('pause'); }
    else { audio.pause(); playBtn.innerHTML = icon('play'); }
  }
  playBtn.addEventListener('click', toggle);
  root.querySelector('#music-prev').addEventListener('click', () => play(current - 1));
  root.querySelector('#music-next').addEventListener('click', () => play(current + 1));

  function list() {
    const box = root.querySelector('#music-list');
    if (!playlist.length) { box.innerHTML = '<div class="tiny muted">还没有音乐，点右上角 + 添加</div>'; return; }
    box.innerHTML = playlist.map((m, i) => `<div class="music-row ${i === current ? 'is-active' : ''}" data-i="${i}"><div class="avatar">${icon('music')}</div><div style="flex:1;min-width:0"><div class="music-row__name" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(m.name || '未命名')}</div><div class="tiny muted">${(m.type||'').replace('audio/','')}</div></div></div>`).join('');
    box.querySelectorAll('.music-row').forEach(r => r.addEventListener('click', () => play(Number(r.dataset.i))));
  }
  list();
}
