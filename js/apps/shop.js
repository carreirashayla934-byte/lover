// 购物 App —— 对方「购物」：购物车 / 收藏 / 订单 / 外卖，写进 phonePages。
import { el, icon } from '../ui.js?v=20261223135500';
import * as store from '../store.js?v=20261223135500';
import { V, fmt, esc, actions, addBtn, empty, sec, chip, line, toast, SYS } from './sys-common.js?v=20261223135500';

export const id = 'shop';
export const name = '购物';
export const iconName = 'briefcase';
const K = 'sysShopItems';
export const TABS = [['cart','购物车'],['fav','收藏'],['order','订单'],['takeout','外卖']];

export async function render(root, ctx) {
  root.classList.add('app-shop');
  actions(root);
  addBtn(root, 'plus', '加一条', () => addItem());
  const P = SYS()?.phone;
  let cur = 'cart';

  async function items() { return (await store.kvGet(K, [])) || []; }
  async function pages() { return P ? await P.listPages(window.pbSystemCtx?.roleId || '') : []; }

  async function paint() {
    const all = await items(); const list = all.filter(x => x.tab === cur);
    const pg = (await pages()).filter(x => ['cart','fav','order','takeout'].includes(x.page));
    const cards = list.length ? list.map(x => `
      <div class="sy-card" data-id="${esc(x.id)}">
        <div class="sy-card__h"><b>${esc(x.name)}</b>${chip(x.price || '')}</div>
        <p>${esc(x.note || '')}</p><div class="sy-card__m">${fmt(x.createdAt)} · ${esc(x.tab)}</div>
        <button class="sy-mini" data-del="${esc(x.id)}">删掉</button>
      </div>`).join('') : '<div class="sy-hint">这里还是空的</div>';
    const inner = pg.slice(0, 4).map(x => `<div class="sy-quote"><span>${chip(x.field)}</span>${esc(x.innerThought)}</div>`).join('') || '<div class="sy-hint">还没有逐页心声</div>';
    root.innerHTML = `${sec('购物', '购物车/收藏/订单/外卖，每条都会折出一句第一人称心声，汇进查手机')}
      <div class="sy-tabs">${TABS.map(([k,n])=>`<button class="sy-tab ${k===cur?'on':''}" data-t="${k}">${n}</button>`).join('')}</div>
      ${line('本页条目', list.length)}${line('逐页心声', pg.length)}
      <div class="sy-list">${cards}</div>
      <div class="sy-sec"><div class="sy-sec__t">TA 留下的话 · Inner Thoughts</div>${inner}</div>`;
    root.querySelectorAll('[data-t]').forEach(b => b.addEventListener('click', () => { cur = b.dataset.t; paint(); }));
    root.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', async () => {
      await store.kvSet(K, (await items()).filter(x => x.id !== b.dataset.del)); paint();
    }));
  }

  async function addItem() {
    const pane = el('div', { class: 'sy-form' });
    pane.innerHTML = `<label class="field"><span class="field__label">栏目</span><select class="input" id="s-t">${TABS.map(([k,n])=>`<option value="${k}" ${k===cur?'selected':''}>${n}</option>`).join('')}</select></label>
      <label class="field"><span class="field__label">名称</span><input class="input" id="s-n" placeholder="一对杯子"></label>
      <label class="field"><span class="field__label">备注 / 价格</span><input class="input" id="s-p" placeholder="¥89 · 加购三天了"></label>
      <div class="row" style="gap:10px"><button class="btn btn--primary" id="s-s" style="flex:1">保存</button><button class="btn" id="s-b">返回</button></div>`;
    root.innerHTML = ''; root.append(pane);
    pane.querySelector('#s-s').addEventListener('click', async () => {
      const tab = pane.querySelector('#s-t').value, name = pane.querySelector('#s-n').value.trim();
      if (!name) { toast('填个名称'); return; }
      const price = pane.querySelector('#s-p').value.trim();
      const all = await items(); all.push({ id: store.uid(), tab, name, price, note: price, createdAt: Date.now() });
      await store.kvSet(K, all);
      if (P) await P.writePage(window.pbSystemCtx?.roleId || '', tab, `${name} ${price}`);
      cur = tab; toast('已收进手机'); paint();
    });
    pane.querySelector('#s-b').addEventListener('click', paint);
  }
  await paint();
}
