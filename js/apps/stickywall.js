// 便签墙 App —— 对方「便签墙记忆」：短句贴墙、置顶、着色。
import { el, icon } from '../ui.js?v=20261220225000';
import * as store from '../store.js?v=20261220225000';
import { V, fmt, esc, actions, addBtn, empty, sec, chip, line, toast, SYS } from './sys-common.js?v=20261220225000';

export const id = 'stickywall';
export const name = '便签墙';
export const iconName = 'pin';
const COLORS = ['default','mint','lavender','blush'];

export async function render(root, ctx) {
  root.classList.add('app-stickywall');
  actions(root); addBtn(root, 'plus', '贴一张', () => add());
  const M = SYS()?.memory;
  const rid = () => window.pbSystemCtx?.roleId||'';

  async function paint() {
    const all = (M ? await M.listStickies(rid()) : []) || [];
    const rows = all.sort((a,b)=>(b.pinned?1:0)-(a.pinned?1:0)||b.createdAt-a.createdAt);
    const cards = rows.length ? rows.map(x=>`
      <div class="sy-sticky sy-sticky--${esc(x.color||'default')}" data-id="${esc(x.id)}">
        ${x.pinned?chip('置顶'):''}<p>${esc(x.text)}</p><div class="sy-card__m">${fmt(x.createdAt)}</div>
        <div class="sy-sticky__ops"><button data-pin="${esc(x.id)}">${x.pinned?'取消置顶':'置顶'}</button><button data-color="${esc(x.id)}">换色</button><button data-del="${esc(x.id)}">撕掉</button></div>
      </div>`).join('') : '<div class="sy-hint">墙还空着，贴一张吧</div>';
    root.innerHTML = `${sec('便签墙记忆', '短句贴到墙上，可置顶 / 换色；自动总结也会贴一张')}
      ${line('便签', rows.length)}<div class="sy-wall">${cards}</div>`;
    root.querySelectorAll('[data-pin]').forEach(b=>b.addEventListener('click',async()=>{
      const x=rows.find(r=>r.id===b.dataset.pin);await store.put('stickyNotes',{...x,pinned:!x.pinned});paint();
    }));
    root.querySelectorAll('[data-color]').forEach(b=>b.addEventListener('click',async()=>{
      const x=rows.find(r=>r.id===b.dataset.color);await store.put('stickyNotes',{...x,color:COLORS[(COLORS.indexOf(x.color)+1)%COLORS.length]});paint();
    }));
    root.querySelectorAll('[data-del]').forEach(b=>b.addEventListener('click',async()=>{
      await store.del('stickyNotes',b.dataset.del);paint();
    }));
  }

  async function add() {
    const pane=el('div',{class:'sy-form'});
    pane.innerHTML=`<label class="field"><span class="field__label">一句话</span><textarea class="textarea" id="w-t" style="min-height:120px" placeholder="她说明早告诉我一声"></textarea></label>
      <div class="row" style="gap:10px"><button class="btn btn--primary" id="w-s" style="flex:1">贴上</button><button class="btn" id="w-x">返回</button></div>`;
    root.innerHTML='';root.append(pane);
    pane.querySelector('#w-s').addEventListener('click',async()=>{
      const t=pane.querySelector('#w-t').value.trim();if(!t){toast('写一句');return;}
      await M.addSticky(rid(),t);toast('已贴上');paint();
    });
    pane.querySelector('#w-x').addEventListener('click',paint);
  }
  await paint();
}
