// 查手机 App —— 对方核心：「逐页翻角色手机」，每页强制 innerThought 字段。
import { el, icon } from '../ui.js?v=20261221123000';
import * as store from '../store.js?v=20261221123000';
import { V, fmt, esc, actions, addBtn, empty, sec, chip, line, toast, SYS } from './sys-common.js?v=20261221123000';

export const id = 'phoneinspect';
export const name = '查手机';
export const iconName = 'search';

export async function render(root, ctx) {
  root.classList.add('app-phoneinspect');
  actions(root);
  addBtn(root, 'plus', '翻一页', () => newPage());
  const P = SYS()?.phone;
  const KEYS = P ? Object.keys(P.PAGE_FIELDS) : ['cart','fav','order','takeout','post','music','call','note'];
  const LABEL = P ? P.PAGE_FIELDS : {};
  let cur = KEYS[0];
  addBtn(root, 'refresh', '生成本页心声', async () => {
    if (!P) { toast('体系层未就绪'); return; }
    const r = await P.writePage(activeRole(), cur, '（翻到这一页，停了很久）');
    toast('已折出一句：' + r.innerThought); paint();
  });
  // AI 写这一页 → v13 走源码 checkphone-engine 的逐页生成协议（generateCheckPhoneXxx）
  addBtn(root, 'sparkle', 'AI 写这一页', async () => {
    if (!P) { toast('体系层未就绪'); return; }
    const E = SYS()?.yykEngines?.checkphone;
    let rec = null;
    try {
      const fn = E?.['generateCheckPhone' + cur.charAt(0).toUpperCase() + cur.slice(1)];
      if (fn) rec = await fn(activeRole());
      else rec = await E?.generateAllPages?.(activeRole(), [cur]).then(a => a?.[0]);
    } catch (_) {}
    if (rec) {
      toast('已按源码协议写好：' + (rec.innerThought || ''));
      window.pbLive?.touch?.('phone-page', { page: cur, engine: 'checkphone-engine' });
      return paint();
    }
    // 降级：原有本地折句
    const r = await P.writePage(activeRole(), cur, '（翻到这一页，停了很久）');
    toast('已本地折出：' + r.innerThought); paint();
  });

  const activeRole = () => window.pbSystemCtx?.roleId || '';

  async function paint() {
    const rows = P ? await P.listPages(activeRole(), cur) : [];
    const cfg = LABEL[cur] || { label: cur, field: '[心声]' };
    const tabs = KEYS.map(k => `<button class="sy-tab ${k===cur?'on':''}" data-p="${k}">${esc((LABEL[k]||{}).label||k)}</button>`).join('');
    const cards = rows.length ? rows.map(r => `
      <div class="sy-card sy-card--page">
        <div class="sy-card__h">${chip(cfg.field)}${chip(r.source === 'ai' ? 'AI 写' : '本地折句')}<span class="sy-card__m">${fmt(r.createdAt)}</span></div>
        <div class="sy-page__content">${esc(r.content || r.text || "")}</div>
        <div class="sy-page__inner"><span class="sy-page__k">innerThought</span><p>${esc(r.innerThought)}</p></div>
      </div>`).join('') : '<div class="sy-hint">这一页还是空的，点右上角翻一页 / 生成本页心声</div>';
    const chk = P ? P.checkNoRepeat(rows) : { ok: true };
    root.innerHTML = `${sec('查手机 · 逐页翻', '购物车/收藏/订单/外卖/帖子/音乐/通话/小红书，每页一句第一人称心声')}
      <div class="sy-tabs">${tabs}</div>
      ${line('当前页', cfg.label + ' · ' + (cfg.hint || ''))}
      ${line('连续两页相似句式', chk.ok ? '✓ 通过' : '✗ 第 ' + (chk.index+1) + ' 页撞句')}
      <div class="sy-list">${cards}</div>`;
    root.querySelectorAll('[data-p]').forEach(b => b.addEventListener('click', () => { cur = b.dataset.p; paint(); }));
  }

  async function newPage() {
    if (!P) { toast('体系层未就绪'); return; }
    const pane = el('div', { class: 'sy-form' });
    pane.innerHTML = `<label class="field"><span class="field__label">页面</span><select class="input" id="p-p">${KEYS.map(k=>`<option value="${k}" ${k===cur?'selected':''}>${esc((LABEL[k]||{}).label||k)}</option>`).join('')}</select></label>
      <label class="field"><span class="field__label">这一页有什么</span><textarea class="textarea" id="p-c" style="min-height:150px" placeholder="可直接写 [详情] / [备注] / [心声] / [内心想法] / [感受] / NOTE: 标记"></textarea></label>
      <div class="row" style="gap:10px"><button class="btn btn--primary" id="p-s" style="flex:1">收进手机</button><button class="btn" id="p-b">返回</button></div>`;
    root.innerHTML = ''; root.append(pane);
    pane.querySelector('#p-s').addEventListener('click', async () => {
      const p = pane.querySelector('#p-p').value, c = pane.querySelector('#p-c').value.trim();
      const r = await P.writePage(activeRole(), p, c || '（翻到这一页，停了很久）');
      cur = p; toast('已收进：' + r.innerThought); paint();
    });
    pane.querySelector('#p-b').addEventListener('click', paint);
  }
  const onRepaint = () => { if (root.isConnected) paint(); };
  window.addEventListener('pb-live-repaint', onRepaint);
  root.addEventListener('__destroy', () => window.removeEventListener('pb-live-repaint', onRepaint), { once: true });
  await paint();
}
