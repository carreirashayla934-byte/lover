// 群聊 App —— 对方「群聊引擎」：对话流调度 / 导演提示 / @成员 / 每角色状态链独立。
import { el, icon } from '../ui.js?v=20261220155000';
import * as store from '../store.js?v=20261220155000';
import { V, fmt, esc, actions, addBtn, empty, sec, chip, line, toast, SYS } from './sys-common.js?v=20261220155000';

export const id = 'groups';
export const name = '群聊';
export const iconName = 'users';

export async function render(root, ctx) {
  root.classList.add('app-groups');
  actions(root); addBtn(root, 'plus', '建个群', () => create());
  const G = SYS()?.group;
  let gid = '';

  async function paint() {
    const gs = G ? await G.listGroups() : [];
    if (!gid && gs.length) gid = gs[0].id;
    const g = gs.find(x => x.id === gid);
    const turns = g && G ? (await G.listTurns(g.id) || []).sort((a,b)=>b.createdAt-a.createdAt).slice(0,8) : [];
    const opts = gs.length ? gs.map(x=>`<option value="${esc(x.id)}" ${x.id===gid?'selected':''}>${esc(x.name)}（${(x.members||[]).length} 人）</option>`).join('') : '<option value="">（还没有群）</option>';
    const rows = turns.length ? turns.map(t=>`
      <div class="sy-card"><div class="sy-card__h">${chip('第 ' + (turns.length-turns.indexOf(t)) + ' 轮')}<span class="sy-card__m">${fmt(t.createdAt)}</span></div>
        <p>发言：${esc(t.speakers.join('、'))}｜沉默：${esc(t.silent.join('、')||'无')}｜@：${esc(t.mentioned.join('、')||'无')}${t.ai?'｜AI 真发':''}</p>
        ${t.reply?`<div class="sy-code sy-code--sm">${esc(t.reply.slice(0,300))}</div>`:`<div class="sy-code sy-code--sm">${esc(t.prompt)}</div>`}</div>`).join('') : '<div class="sy-hint">还没有轮次，下面试跑一轮</div>';
    root.innerHTML = `${sec('群聊 · 对话流调度', '@成员优先、其余轮转；导演提示规定谁发言，每角色各出一份状态值与内心')}
      <div class="sy-line"><select class="sy-sel" data-gsel>${opts}</select></div>
      ${g?line('成员',(g.members||[]).map(m=>m.name).join('、')):''}
      ${g?line('轮转游标',g.cursor||0):''}
      <div class="sy-add"><input data-gtext placeholder="试一句话，例：@林澈 你怎么看"><button data-grun>试跑一轮</button><button data-gai>真发一轮</button></div>
      <div class="sy-code" data-gout>（点「试跑一轮」看导演提示；「真发一轮」走 API 真产生多角色回复）</div>
      <div class="sy-sec"><div class="sy-sec__t">轮次记录</div>${rows}</div>`;
    root.querySelector('[data-gsel]')?.addEventListener('change',e=>{gid=e.target.value;paint()});
    root.querySelector('[data-grun]')?.addEventListener('click',async()=>{
      if(!G||!gid){toast('先建个群');return;}
      const txt=root.querySelector('[data-gtext]').value.trim();
      const t=await G.runTurn(gid,{userText:txt,lastSpeaker:'',sessionId:window.pbSystemCtx?.sessionId||''});
      root.querySelector('[data-gout]').textContent=`本轮发言：${t.speakers.join('、')||'（空）'}｜识别 @：${t.mentioned.join('、')||'（无）'}\n\n${t.prompt}`;
      toast('已排一轮');paint();
    });
    root.querySelector('[data-gai]')?.addEventListener('click',async()=>{
      if(!G||!gid){toast('先建个群');return;}
      const txt=root.querySelector('[data-gtext]').value.trim();
      const t=await G.runTurn(gid,{userText:txt,lastSpeaker:'',sessionId:window.pbSystemCtx?.sessionId||'',ai:true});
      const roles=Object.entries(t?.byRole||{}).map(([k,v])=>`${k}：${v.join(' / ')}`).join('\n');
      root.querySelector('[data-gout]').textContent=`本轮发言：${t?.speakers.join('、')||'（空）'}｜AI：${t?.ai?'已真发':'未配 API，走本地调度'}\n\n${roles||t?.prompt||''}`;
      toast(t?.ai?'已真发一轮':'已排一轮（本地）');
      window.pbLive?.touch?.('group-ai',{groupId:gid});
      paint();
    });
  }

  async function create() {
    const pane=el('div',{class:'sy-form'});
    pane.innerHTML=`<label class="field"><span class="field__label">群名</span><input class="input" id="g-n" placeholder="夜聊"></label>
      <label class="field"><span class="field__label">成员（顿号分隔）</span><input class="input" id="g-m" placeholder="崔过雪、林澈、阿雾"></label>
      <label class="field"><span class="field__label">群设定</span><input class="input" id="g-w" placeholder="深夜群里"></label>
      <div class="row" style="gap:10px"><button class="btn btn--primary" id="g-s" style="flex:1">建群</button><button class="btn" id="g-b">返回</button></div>`;
    root.innerHTML='';root.append(pane);
    pane.querySelector('#g-s').addEventListener('click',async()=>{
      const name=pane.querySelector('#g-n').value.trim(),members=pane.querySelector('#g-m').value.split(/[、,，]/).map(s=>s.trim()).filter(Boolean);
      if(!name||!members.length){toast('填全');return;}
      const g=await G.createGroup({name,world:pane.querySelector('#g-w').value.trim(),members});
      gid=g.id;toast('已建群');paint();
    });
    pane.querySelector('#g-b').addEventListener('click',paint);
  }
  // 统一实时渲染总线：任何体系数据变更（含其它入口建群/真发）都实时重画本页
  const onRepaint = (e) => { if (root.isConnected) paint(); };
  window.addEventListener('pb-live-repaint', onRepaint);
  root.addEventListener('__destroy', () => window.removeEventListener('pb-live-repaint', onRepaint), { once: true });
  await paint();
}
