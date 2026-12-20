// 通话：拨号盘 + 通话记录（本地模拟，存 kv）。
import { el, icon, toast, escapeHtml } from '../ui.js?v=20261220155000';
import * as store from '../store.js?v=20261220155000';

export const id = 'call';
export const name = '通话';
export const iconName = 'phone';

const KEYS = ['1','2','3','4','5','6','7','8','9','*','0','#'];

export async function render(root, ctx) {
  root.classList.add('app-call');
  const logs = (await store.kvGet('callLogs', []));
  let num = '';

  root.innerHTML = `
    <div class="card card--flush" style="padding:0">
      <div class="call-screen-num" id="call-num">输入号码</div>
    </div>
    <div class="call-quick" id="call-quick"></div>
    <div class="call-pad" id="call-pad"></div>
    <div class="row" style="gap:10px;margin-top:18px">
      <button class="btn btn--primary" id="call-dial" style="flex:1">${icon('phone')} 拨打</button>
      <button class="btn btn--ghost" id="call-del">删除</button>
    </div>
    <div class="card" id="call-live" style="display:none;margin-top:14px;text-align:center;padding:18px">
      <div style="font-size:12px;opacity:.55;letter-spacing:1px">CALL IN PROGRESS</div>
      <div id="call-live-num" style="font-size:22px;font-weight:700;margin:8px 0"></div>
      <div id="call-live-t" class="tiny muted">00:00</div>
      <button class="btn" id="call-hang" style="margin-top:14px">挂断</button>
    </div>
    <div class="section-title">最近通话</div>
    <div class="card" id="call-logs"></div>`;

  const numEl = root.querySelector('#call-num');
  const pad = root.querySelector('#call-pad');
  const updateNum = () => { numEl.textContent = num || '输入号码'; };
  KEYS.forEach(k => {
    const b = el('button', { class: 'call-key', text: k });
    b.addEventListener('click', () => { num += k; updateNum(); });
    pad.append(b);
  });
  root.querySelector('#call-del').addEventListener('click', () => { num = num.slice(0, -1); updateNum(); });
  // 通话屏复用同一套 stateValues + innerMonologue（对方口径）：拨号后进入通话中屏，
  // 挂断时把当前状态快照与内心写进 callSessions，状态面板 / 日历 / 心声流读同一份。
  let live = null;
  const liveBox = root.querySelector('#call-live');
  const liveNum = root.querySelector('#call-live-num');
  const liveT = root.querySelector('#call-live-t');
  const tickT = () => {
    if (!live) return;
    const sec = Math.floor((Date.now() - live.at) / 1000);
    liveT.textContent = String(Math.floor(sec / 60)).padStart(2,'0') + ':' + String(sec % 60).padStart(2,'0');
    live.timer = setTimeout(tickT, 1000);
  };
  // 多 AI：拨的号码 = 哪个角色的电话码，就是打给谁；通话中以 live.roleId 为准
  const digits = (x) => String(x || '').replace(/\D/g, '');
  const roleByNum = async (n) => {
    try { const ps = (await store.getAll('personas')) || []; return ps.find(p => p.phoneCode && digits(p.phoneCode) === digits(n)) || null; } catch (_) { return null; }
  };
  const activeRole = async () => {
    if (live?.roleId) return live.roleId;
    try { const ps = (await store.getAll('personas')) || []; return (ps.find(p => p.active) || ps[0])?.id || ''; } catch (_) { return ''; }
  };
  const hangUp = async () => {
    if (!live) return;
    clearTimeout(live.timer);
    const sec = Math.floor((Date.now() - live.at) / 1000);
    const roleId = live.roleId || await activeRole();
    let values = [], mono = '';
    try {
      const CS = await import('../character-state.js?v=20261220155000');
      const st = await CS.getState(roleId);
      if (st) {
        values = [['好感度','affection'],['焦虑值','anxiety'],['占有欲','possession'],['性欲值','desire']]
          .map(([name, k]) => ({ name, value: Number(st[k]) || 0 }));
        mono = st.monologue || '';
      }
    } catch (_) {}
    if (!mono) mono = '挂断之后，屋里安静得有点过分。';
    try {
      const links = window.pbSystem?.links;
      await links?.commitCallSession?.(roleId, { stateValues: values, innerMonologue: mono,
        duration: sec, kind: 'voice' });
    } catch (_) {}
    // v12：按 yyk 源码的通话屏，挂断落 callSessions 并折一句 [内心] 进心声流
    try {
      const CS = await import('../system/call-screens.js?v=20261220155000');
      if (!CS.activeCall()) CS.startCall({ type: 'voice', roleId, initiator: 'user' });
      await CS.endCall({ innerMonologue: mono,
        stateText: values.map(v => v.name + ' ' + Math.round(v.value)).join(' · '), durationSec: sec });
    } catch (_) {}
    try { window.pbLive?.touch?.('call-end', { roleId, duration: sec }); } catch (_) {}
    toast(`通话结束 ${liveT.textContent} · 已记下挂断后的内心`);
    live = null; liveBox.style.display = 'none';
    renderLogs();
  };
  root.querySelector('#call-hang')?.addEventListener('click', hangUp);
  // 联系人快拨：Chats 里每个角色一颗胶囊，点一下填入 TA 的电话码
  (async () => {
    try {
      const { listRoster } = await import('../system/app-engine.js?v=20261220155000');
      const ppl = (await listRoster()).filter(p => p.phoneCode);
      const q = root.querySelector('#call-quick'); if (!q || !ppl.length) return;
      q.innerHTML = ppl.map(p => `<button data-num="${escapeHtml(digits(p.phoneCode))}">${icon('user')}<span>${escapeHtml(p.name || '')}</span></button>`).join('');
      q.querySelectorAll('[data-num]').forEach(b => b.addEventListener('click', () => { num = b.dataset.num; updateNum(); }));
    } catch (_) {}
  })();
  root.querySelector('#call-dial').addEventListener('click', async () => {
    if (!num) { toast('请先输入号码'); return; }
    if (live) { toast('已在通话中'); return; }
    logs.unshift({ num, at: Date.now() });
    if (logs.length > 20) logs.length = 20;
    await store.kvSet('callLogs', logs);
    window.pbAppThought?.('call', `拨了 ${num}`, '', { num });
    const callee = await roleByNum(num);
    try { const CS = await import('../system/call-screens.js?v=20261220155000');
      CS.startCall({ type: 'voice', roleId: callee?.id || await activeRole(), initiator: 'user' }); } catch (_) {}
    live = { num, at: Date.now(), timer: null, roleId: callee?.id || '' };
    liveNum.textContent = callee ? `${callee.name} · ${num}` : num; liveBox.style.display = ''; liveT.textContent = '00:00'; tickT();
    toast(`正在呼叫 ${num}`);
    num = ''; updateNum(); renderLogs();
  });

  async function renderLogs() {
    const box = root.querySelector('#call-logs');
    if (!box) return;
    let sessions = [];
    try { sessions = (await window.pbSystem?.links?.listCalls?.(await activeRole())) || []; } catch (_) {}
    const sessHtml = sessions.sort((a,b)=>(b.createdAt||0)-(a.createdAt||0)).slice(0,3).map(s => {
      const line = (s.stateValues || []).map(v => `${escapeHtml(v.name)} ${Math.round(v.value)}`).join(' · ');
      return `<div class="call-log"><div class="avatar">${icon('user')}</div><div style="flex:1"><div style="font-weight:600">通话 ${Math.round((s.duration||0)/60)} 分</div>
        <div class="tiny muted">${line}</div><div class="tiny">「${escapeHtml(s.innerMonologue || '')}」</div></div></div>`;
    }).join('');
    const logHtml = logs.map(l => `<div class="call-log"><div class="avatar">${icon('clock')}</div><div style="flex:1"><div style="font-weight:600">${escapeHtml(l.num)}</div><div class="tiny muted">${new Date(l.at).toLocaleString('zh-CN')}</div></div></div>`).join('');
    box.innerHTML = (sessHtml + logHtml) || '<div class="tiny muted">暂无通话记录</div>';
  }
  // 统一实时渲染总线：挂断/状态变更时实时刷新通话记录（状态值 + 内心）
  const onRepaint = () => { if (root.isConnected) renderLogs(); };
  window.addEventListener('pb-live-repaint', onRepaint);
  root.addEventListener('__destroy', () => window.removeEventListener('pb-live-repaint', onRepaint), { once: true });
  await renderLogs();
}
