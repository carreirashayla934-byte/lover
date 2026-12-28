// 在场 App —— 对方「在场 / 线下模式」：线下提示词构建器 + 场景记忆 + 导演提示。
import { el, icon } from '../ui.js?v=20261229040116';
import * as store from '../store.js?v=20261229040116';
import { V, fmt, esc, actions, addBtn, empty, sec, chip, line, toast, SYS } from './sys-common.js?v=20261229040116';

export const id = 'presence';
export const name = '在场';
export const iconName = 'home';
const K = 'sysPresenceOn';            // 旧：全局一个开关（会串到所有角色），2026-12-29 起只用来迁移
const KR = 'sysPresenceRoles';        // 新：{ roleId: true } 按角色存

export async function render(root, ctx) {
  root.classList.add('app-presence');
  actions(root); addBtn(root, 'plus', '记个现场', () => add());
  const S = SYS(); const P = window.pbPromptAssembler;

  async function paint() {
    const rid = window.pbSystemCtx?.roleId || '';
    // 迁移：旧全局开关开着 → 归到当前打开的这位角色，然后清掉全局值
    if (await store.kvGet(K, false) === true) {
      if (rid) { const m0 = { ...(await store.kvGet(KR, {}) || {}) }; m0[rid] = true; await store.kvSet(KR, m0); }
      await store.kvSet(K, false);
    }
    const on = !!rid && ((await store.kvGet(KR, {}) || {})[rid] === true);
    const scenes = S?.memory ? await S.memory.listScenes(window.pbSystemCtx?.roleId||'') : [];
    const offline = P ? P.buildOfflinePrompt({ charName: window.pbSystemCtx?.personaName || 'TA', scene: '待在同一个空间' }) : '';
    const cards = (scenes||[]).length ? scenes.sort((a,b)=>b.createdAt-a.createdAt).map(x=>`
      <div class="sy-card"><div class="sy-card__h">${chip(x.scene)}<span class="sy-card__m">${fmt(x.createdAt)}</span></div>
        <p>${esc(x.text)}</p></div>`).join('') : '<div class="sy-hint">还没有现场记录</div>';
    root.innerHTML = `${sec('在场 · 线下模式', '线下提示词独立成节，不污染线上短句口语约束')}
      <div class="sy-line">${chip((window.pbSystemCtx?.personaName||'TA')+' · '+(on?'线下叙事：开':'线下叙事：关'))}${chip('场景记忆 ' + (scenes||[]).length)}</div>
      <button class="sy-barbtn sy-barbtn--wide" data-on>${icon('moon')}<span>${on?'关闭线下叙事':'开启线下叙事'}</span></button>
      <div class="sy-code">${esc(offline)}</div>
      <div class="sy-sec"><div class="sy-sec__t">场景记忆</div>${cards}</div>`;
    root.querySelector('[data-on]').addEventListener('click', async () => {
      if (!rid) { toast('先在顶栏选一位角色'); return; }
      const m = { ...(await store.kvGet(KR, {}) || {}) };
      if (m[rid]) delete m[rid]; else m[rid] = true;
      await store.kvSet(KR, m);
      // 统一实时渲染总线：线下开关立刻同步到请求快照与其它视图（只对这位角色）
      window.pbLive?.touch?.('presence', { roleId: rid, on: !!m[rid] });
      toast('已切换'); paint();
    });
  }

  async function add() {
    const pane=el('div',{class:'sy-form'});
    pane.innerHTML=`<label class="field"><span class="field__label">场景</span><input class="input" id="p-s" placeholder="雨天 / 深夜 / 通勤"></label>
      <label class="field"><span class="field__label">现场</span><textarea class="textarea" id="p-t" style="min-height:140px" placeholder="我们其实不在聊天框里…"></textarea></label>
      <div class="row" style="gap:10px"><button class="btn btn--primary" id="p-a" style="flex:1">收进场景记忆</button><button class="btn" id="p-b">返回</button></div>`;
    root.innerHTML='';root.append(pane);
    pane.querySelector('#p-a').addEventListener('click',async()=>{
      const s=pane.querySelector('#p-s').value.trim(),t=pane.querySelector('#p-t').value.trim();
      if(!t){toast('写点现场');return;}
      if(S?.memory)await S.memory.addScene(window.pbSystemCtx?.roleId||'',s||'日常',t,{offline:true});
      toast('已收进');paint();
    });
    pane.querySelector('#p-b').addEventListener('click',paint);
  }
  const onRepaint = () => { if (root.isConnected) paint(); };
  window.addEventListener('pb-live-repaint', onRepaint);
  root.addEventListener('__destroy', () => window.removeEventListener('pb-live-repaint', onRepaint), { once: true });
  await paint();
}
