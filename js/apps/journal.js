// 手记 App —— 对方「手记」：日记体归档，支持用 API 自动总结一次对话。
import { el, icon } from '../ui.js?v=20261220225000';
import * as store from '../store.js?v=20261220225000';
import { V, fmt, dayKey, esc, actions, addBtn, empty, sec, chip, line, toast, pickRole, roster } from './sys-common.js?v=20261220225000';
import { runSummary } from '../auto-summary.js?v=20261220225000';

export const id = 'journal';
export const name = '手记';
export const iconName = 'notes';

export async function render(root, ctx) {
  root.classList.add('app-journal');
  const acts = actions(root);
  addBtn(root, 'plus', '写一篇', () => editor(null));
  const b = el('button', { class: 'sy-barbtn', title: '用 API 自动总结一次对话' });
  b.innerHTML = `${icon('sparkle')}<span>自动总结一次对话</span>`;
  b.addEventListener('click', async () => {
    b.disabled = true; b.classList.add('is-busy'); b.querySelector('span').textContent = '正在总结…';
    try {
      const chats = (await store.getAll('chats')) || [];
      const chat = chats.sort((a, c) => (c.updatedAt || 0) - (a.updatedAt || 0))[0];
      const r = await runSummary(chat?.id || '');
      if (!r.ok) toast(r.reason || '没有可总结的对话');
      else toast(`已总结 ${r.count} 条消息（${r.source === 'api' ? 'API' : '本地降级'}）`);
    } finally { b.disabled = false; b.classList.remove('is-busy'); b.querySelector('span').textContent = '自动总结一次对话'; await list(); }
  });
  acts.append(b);

  let tab = store.kvGet('journalTab', 'mine') || 'mine';
  const tabsHtml = () => `<div class="jr-tabs"><button class="jr-tab ${tab === 'mine' ? 'on' : ''}" data-tab="mine">我的手记</button><button class="jr-tab ${tab === 'role' ? 'on' : ''}" data-tab="role">TA 的日记</button></div>`;
  function wireTabs() {
    root.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => { tab = b.dataset.tab; store.kvSet('journalTab', tab); list(); }));
  }
  async function list() { return tab === 'role' ? roleList() : mineList(); }

  // TA 的日记：后台每 30 分钟按人设 + 最近聊天写一篇（diaryEntries），这里统一展示
  let who = '';   // 筛选：'' = 所有角色
  async function roleList() {
    const D = await import('../system/diary-entry.js?v=20261220225000');
    const ppl = await roster();
    const pm = Object.fromEntries(((await store.getAll('personas')) || []).map(p => [p.id, p]));
    const rows = (await D.listDiaryEntries()).filter(r => !who || r.characterId === who);
    const chips = ppl.length > 1 ? `<div class="jr-who"><button class="${who ? '' : 'on'}" data-who="">全部</button>${ppl.map(p => `<button class="${who === p.id ? 'on' : ''}" data-who="${esc(p.id)}">${esc(p.name || '未命名')}</button>`).join('')}</div>` : '';
    root.innerHTML = tabsHtml() + `<div class="jr-gen"><div><b>${ppl.length ? (ppl.length > 1 ? ppl.length + ' 个人的日记本' : esc(ppl[0].name)) : '还没有角色'}</b><span>${ppl.length ? '每 30 分钟轮到最久没写的那个人' : '先在 Chats 里加个联系人'}</span></div><button class="btn btn--primary" id="jr-now" ${ppl.length ? '' : 'disabled'}>让 TA 现在写</button></div>` + chips;
    wireTabs();
    root.querySelectorAll('[data-who]').forEach(b => b.addEventListener('click', () => { who = b.dataset.who; list(); }));
    root.querySelector('#jr-now')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      const pick = who ? pm[who] : await pickRole('谁来写？', root);
      if (!pick) return;
      const targets = pick === 'all' ? ppl : [pick];
      btn.disabled = true; btn.textContent = '正在写…';
      let noApi = false;
      for (const t of targets) { const r = await D.generateDiaryEntryForCharacter(t.id); if (r?.skipped === 'no-api') { noApi = true; break; } }
      if (noApi) toast('先在设置里连上 API');
      list();
    });
    if (!rows.length) { root.insertAdjacentHTML('beforeend', '<div class="sy-hint" style="margin-top:18px">还没有日记</div>'); return; }
    const groups = {};
    rows.forEach(n => (groups[dayKey(n.createdAt)] ||= []).push(n));
    for (const k of Object.keys(groups).sort().reverse()) {
      const box = el('div', { class: 'sy-group' });
      box.innerHTML = `<div class="sy-group__h">${esc(k)}</div>`;
      groups[k].forEach(n => {
        const c = el('div', { class: 'sy-card jr-diary' });
        c.innerHTML = `<div class="sy-card__h"><b>${esc(n.title || n.type || '日记')}</b>${chip(pm[n.characterId]?.name || '角色')}${n.source === 'timer' ? chip('自动') : ''}</div>
          <p>${esc(n.content || '')}</p><div class="sy-card__m">${fmt(n.createdAt)}<button class="jr-del" data-id="${esc(n.id)}">删除</button></div>`;
        c.querySelector('.jr-del').addEventListener('click', async (e) => {
          e.stopPropagation();
          if (await ctx.confirm('删除这篇日记？', '', { okText: '删除', danger: true })) { await store.del('diaryEntries', n.id); list(); }
        });
        box.append(c);
      });
      root.append(box);
    }
  }

  const onDiary = () => { if (!root.isConnected) { window.removeEventListener('yyk-diary-entry', onDiary); return; } if (tab === 'role') list(); };
  window.addEventListener('yyk-diary-entry', onDiary);

  async function mineList() {
    const notes = ((await store.getAll('notes')) || []).sort((a, c) => (c.createdAt || c.updatedAt || 0) - (a.createdAt || a.updatedAt || 0));
    root.innerHTML = '';
    const groups = {};
    notes.forEach(n => (groups[dayKey(n.createdAt || n.updatedAt)] ||= []).push(n));
    const keys = Object.keys(groups).sort().reverse();
    if (!keys.length) { empty(root, 'notes', '还没有手记', '点右上角写一篇，或「自动总结一次对话」'); root.insertAdjacentHTML('afterbegin', tabsHtml()); wireTabs(); return; }
    root.innerHTML = tabsHtml() + `${sec('手记 · 按日归档', '自动总结会把手记、摘要、场景、便签、逐页心声一次写完')}
      <div class="sy-line">${chip('共 ' + notes.length + ' 篇')}${chip(keys.length + ' 天')}${chip('自动 ' + notes.filter(n => n.source === 'auto').length)}</div>`;
    wireTabs();
    for (const k of keys) {
      const box = el('div', { class: 'sy-group' });
      box.innerHTML = `<div class="sy-group__h">${esc(k)}</div>`;
      groups[k].forEach(n => {
        const c = el('div', { class: 'sy-card' });
        c.innerHTML = `<div class="sy-card__h"><b>${esc(n.title || '无题')}</b>${n.source === 'auto' ? chip('API 总结') : chip('手写')}${n.scene ? chip(n.scene) : ''}</div>
          <p>${esc(n.body || '')}</p><div class="sy-card__m">${fmt(n.createdAt || n.updatedAt)}${n.mood ? ' · ' + esc(n.mood) : ''}</div>`;
        c.addEventListener('click', () => editor(n));
        box.append(c);
      });
      root.append(box);
    }
  }

  function editor(n) {
    const pane = el('div', { class: 'sy-form' });
    pane.innerHTML = `
      <label class="field"><span class="field__label">标题</span><input class="input" id="j-t" value="${esc(n?.title || '')}" placeholder="今天"></label>
      <label class="field"><span class="field__label">正文</span><textarea class="textarea" id="j-b" style="min-height:180px" placeholder="写点什么…">${esc(n?.body || '')}</textarea></label>
      <label class="field"><span class="field__label">场景 / 情绪</span><input class="input" id="j-s" value="${esc(n?.scene || '')}" placeholder="深夜"></label>
      <div class="row" style="gap:10px"><button class="btn btn--primary" id="j-save" style="flex:1">保存</button>${n ? '<button class="btn btn--danger" id="j-del">删除</button>' : ''}<button class="btn" id="j-back">返回</button></div>`;
    root.innerHTML = ''; root.append(pane);
    pane.querySelector('#j-save').addEventListener('click', async () => {
      const title = pane.querySelector('#j-t').value.trim(), body = pane.querySelector('#j-b').value.trim();
      if (!title && !body) { toast('内容为空'); return; }
      await store.put('notes', { id: n?.id || store.uid(), title, body, scene: pane.querySelector('#j-s').value.trim(),
        source: n?.source || 'manual', createdAt: n?.createdAt || Date.now(), updatedAt: Date.now() });
      window.pbAddThought?.('notes', body || title, '', { kind: 'journal' });
      toast('已保存'); list();
    });
    pane.querySelector('#j-back').addEventListener('click', list);
    pane.querySelector('#j-del')?.addEventListener('click', async () => {
      if (await ctx.confirm('删除这篇手记？', '', { okText: '删除', danger: true })) { await store.del('notes', n.id); list(); }
    });
  }
  await list();
}
