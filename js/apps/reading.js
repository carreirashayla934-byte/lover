// 阅读 App —— 对方「阅读」：书架 + 摘录，每句 [感受] 进逐页心声。
import { el, icon } from '../ui.js?v=20261226124500';
import * as store from '../store.js?v=20261226124500';
import { V, fmt, esc, actions, addBtn, empty, sec, chip, line, toast, SYS } from './sys-common.js?v=20261226124500';

export const id = 'reading';
export const name = '阅读';
export const iconName = 'book';
const K = 'sysReading';

export async function render(root, ctx) {
  root.classList.add('app-reading');
  actions(root); addBtn(root, 'plus', '记一段', () => add());
  const P = SYS()?.phone;
  async function rows() { return (await store.kvGet(K, [])) || []; }

  async function paint() {
    const all = (await rows()).sort((a,b)=>b.createdAt-a.createdAt);
    const cards = all.length ? all.map(x => `
      <div class="sy-card sy-card--read">
        <div class="sy-card__h"><b>${esc(x.book)}</b>${chip(x.kind || '摘录')}</div>
        <blockquote>${esc(x.text)}</blockquote>
        ${x.feel ? `<div class="sy-page__inner"><span class="sy-page__k">[感受]</span><p>${esc(x.feel)}</p></div>` : ''}
        <div class="sy-card__m">${fmt(x.createdAt)}</div><button class="sy-mini" data-del="${esc(x.id)}">删掉</button>
      </div>`).join('') : '<div class="sy-hint">书架还空着，点右上角记一段</div>';
    root.innerHTML = `${sec('阅读 · 书架', '摘录与 [感受] 一起收进逐页心声，汇进查手机')}
      ${line('条目', all.length)}<div class="sy-list">${cards}</div>`;
    root.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', async () => {
      await store.kvSet(K, (await rows()).filter(x=>x.id!==b.dataset.del)); paint();
    }));
  }

  async function add() {
    const pane = el('div',{class:'sy-form'});
    pane.innerHTML = `<label class="field"><span class="field__label">书名 / 帖子</span><input class="input" id="r-b" placeholder="夜航西飞"></label>
      <label class="field"><span class="field__label">摘录</span><textarea class="textarea" id="r-t" style="min-height:140px" placeholder="抄下打动人的那一句"></textarea></label>
      <label class="field"><span class="field__label">[感受] 一句第一人称心声</span><input class="input" id="r-f" placeholder="读到这句，我停了很久。"></label>
      <div class="row" style="gap:10px"><button class="btn btn--primary" id="r-s" style="flex:1">保存</button><button class="btn" id="r-x">返回</button></div>`;
    root.innerHTML='';root.append(pane);
    pane.querySelector('#r-s').addEventListener('click',async()=>{
      const book=pane.querySelector('#r-b').value.trim(),text=pane.querySelector('#r-t').value.trim(),feel=pane.querySelector('#r-f').value.trim();
      if(!book&&!text){toast('写点什么');return;}
      const all=await rows();all.push({id:store.uid(),book,text,feel,kind:'摘录',createdAt:Date.now()});
      await store.kvSet(K,all);
      if(P&&feel)await P.writePage(window.pbSystemCtx?.roleId||'','note',`${book} ${text}\n[感受]${feel}`);
      toast('已记下');paint();
    });
    pane.querySelector('#r-x').addEventListener('click',paint);
  }
  await paint();
}
