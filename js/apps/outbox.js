// 发件箱 App —— 对方「主动推送 / 云端个人推送 / 预览拆分 / 发件箱」。
import { el, icon } from '../ui.js?v=20261228182608';
import * as store from '../store.js?v=20261228182608';
import { V, fmt, esc, actions, addBtn, empty, sec, chip, line, toast, SYS } from './sys-common.js?v=20261228182608';

export const id = 'outbox';
export const name = '发件箱';
export const iconName = 'send';

export async function render(root, ctx) {
  root.classList.add('app-outbox');
  actions(root); addBtn(root, 'plus', '写一条', () => compose());
  const P = window.pbPush, L = SYS()?.links;

  async function paint() {
    const list = P?.outbox?.() || [];
    const cfg = P?.getCfg?.() || {};
    const profile = L ? await L.getPushProfile(window.pbSystemCtx?.roleId||'') : null;
    const cards = list.length ? list.slice(0,40).map(x=>`
      <div class="sy-card"><div class="sy-card__h"><b>${esc(x.title||'来信')}</b>${chip(x.read?'已读':'未读')}<span class="sy-card__m">${fmt(x.at||x.createdAt)}</span></div>
        <p>${esc(x.text||'')}</p><div class="sy-card__m">${esc(x.source||'local')}</div></div>`).join('') : '<div class="sy-hint">发件箱还是空的</div>';
    const preview = P?.splitPreview?.('今天其实有点想早点见到她，又怕显得太急，只好装作顺路提了一句。') || {};
    root.innerHTML = `${sec('推送服务 · 发件箱', '长文折成一句横幅 + 完整正文；配了云端地址才真发，失败静默')}
      ${line('发件箱 / 未读', (list.length)+' / '+list.filter(x=>!x.read).length)}
      ${line('预览拆分', '开')}${line('云端地址', cfg.cloudUrl||'未配置')}${line('个人推送档案', profile?.enabled?'已启用':'未启用')}
      <div class="sy-code">${esc(preview.preview||'')}</div>
      <label class="field"><span class="field__label">云端个人推送地址</span><input class="input" data-cloud value="${esc(cfg.cloudUrl||'')}" placeholder="https://…"></label>
      <button class="sy-barbtn sy-barbtn--wide" data-save>${icon('check')}<span>保存推送配置</span></button>
      <div class="sy-sec"><div class="sy-sec__t">发件箱</div>${cards}</div>`;
    root.querySelector('[data-save]').addEventListener('click',()=>{
      const u=(root.querySelector('[data-cloud]')?.value||'').trim();
      P?.setCfg?.({cloudUrl:u}); L?.savePushProfile?.(window.pbSystemCtx?.roleId||'',{enabled:!!u,cloudUrl:u});
      toast('已保存');paint();
    });
  }

  async function compose() {
    const pane=el('div',{class:'sy-form'});
    pane.innerHTML=`<label class="field"><span class="field__label">标题</span><input class="input" id="o-t" placeholder="来信"></label>
      <label class="field"><span class="field__label">正文</span><textarea class="textarea" id="o-b" style="min-height:150px" placeholder="想推给她的一段话"></textarea></label>
      <div class="row" style="gap:10px"><button class="btn btn--primary" id="o-s" style="flex:1">入发件箱并推送</button><button class="btn" id="o-x">返回</button></div>`;
    root.innerHTML='';root.append(pane);
    pane.querySelector('#o-s').addEventListener('click',async()=>{
      const t=(pane.querySelector('#o-t')?.value||'').trim(),b=(pane.querySelector('#o-b')?.value||'').trim();
      if(!b){toast('写点正文');return;}
      const r=L?await L.dispatchPush(window.pbSystemCtx?.roleId||'',b,{title:t}):null;
      toast(r?.sent?'已推送云端':'已入发件箱'+(r?.profile?.cloudUrl?'（云端未启用）':''));paint();
    });
    pane.querySelector('#o-x').addEventListener('click',paint);
  }
  await paint();
}
