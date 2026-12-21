// 黑市剧场 App —— 对方 black-market-* 口径：影子币/每日签到/购买剧场/开场/场景消息/投影/总结。
import { el, icon } from '../ui.js?v=20261222034500';
import { fmt, esc, addBtn, sec, line, chip, toast, SYS } from './sys-common.js?v=20261222034500';
import { uid, now, kvGet, kvSet, put, all, del, cleanText, emit } from '../system/base.js?v=20261222034500';
export const id = 'blackmarket'; export const name = '黑市'; export const iconName = 'mask';
const INITIAL = 120, DAILY = 30, MAX_PRICE = 200;
const BUILTIN = [
  { id: 'bm_rain', name: '雨夜天台', rarity: 'rare', price: 40, desc: '一场只属于两个人的雨，和没说出口的那句话。' },
  { id: 'bm_lift', name: '故障电梯', rarity: 'common', price: 20, desc: '停在十七楼，灯灭了一半。' },
  { id: 'bm_train', name: '末班列车', rarity: 'legend', price: 80, desc: '车厢空着，广播说终点站还没定。' },
];
const wallet = () => ({ credits: kvGet('yykBmCredits', INITIAL), lastCheckIn: kvGet('yykBmLastCheckIn', 0), owned: kvGet('yykBmOwned', []) });
const saveWallet = (w) => { kvSet('yykBmCredits', w.credits); kvSet('yykBmLastCheckIn', w.lastCheckIn); kvSet('yykBmOwned', w.owned); };
export async function render(root, ctx) {
  root.classList.add('app-blackmarket');
  async function paint() {
    const w = wallet();
    let rows = (await all('blackMarketTheaters')) || [];
    if (!rows.length) { for (const b of BUILTIN) await put('blackMarketTheaters', { ...b, source: 'builtin', createdAt: now() }); rows = (await all('blackMarketTheaters')) || []; }
    const scenes = ((await all('blackMarketScenes')) || []).sort((a,b)=>(b.createdAt||0)-(a.createdAt||0));
    root.innerHTML = `${sec('黑市剧场', '影子币买一场戏，开场后角色按剧场设定陪你演一段')}
      ${line('影子币', w.credits)}${line('已购剧场', w.owned.length)}${line('每日签到', '+' + DAILY)}
      <div class="yyk-plug__bar"><button id="bm-check">签到</button><button id="bm-open">选一场开场</button></div>
      ${sec('剧场目录')}<div class="sy-grid">${rows.map(t=>`<div class="sy-card">
        <div class="yyk-plug__h"><b>${esc(t.name)}</b>${chip(esc(t.rarity))}${chip(t.price + ' 币')}</div><p>${esc(t.desc)}</p>
        <div class="sy-card__ops"><button data-buy="${esc(t.id)}">${w.owned.includes(t.id)?'已拥有 · 再开场':'购买'}</button></div>
      </div>`).join('')}</div>
      ${sec('场景会话')}${scenes.slice(0,6).map(s=>`<div class="yyk-log"><b>${esc(s.title||'剧场')}</b><p>${esc(s.summary||'…')}</p><small>${fmt(s.createdAt)}</small></div>`).join('') || '<div class="sy-hint">还没开过场</div>'}`;
    root.querySelector('#bm-check')?.addEventListener('click',()=>{
      const w=wallet(), d=new Date().toDateString();
      if(new Date(w.lastCheckIn||0).toDateString()===d){toast('今天签过了');return;}
      w.credits+=DAILY;w.lastCheckIn=Date.now();saveWallet(w);toast('签到 +'+DAILY+' 影子币');paint();
    });
    root.querySelector('#bm-open')?.addEventListener('click',()=>{ const id=w.owned[0]||rows[0]?.id; if(id) start(id); });
    root.querySelectorAll('[data-buy]').forEach(b=>b.addEventListener('click',()=>buy(b.dataset.buy)));
  }
  async function buy(id) {
    const w = wallet(), t = ((await all('blackMarketTheaters'))||[]).find(x=>x.id===id); if(!t) return;
    if (w.credits < t.price) { toast('影子币不够', 2400, 'error'); return; }
    if (!w.owned.includes(id)) { w.credits -= Math.min(t.price, MAX_PRICE); w.owned.push(id); saveWallet(w); }
    await start(id);
  }
  async function start(id) {
    const t = ((await all('blackMarketTheaters'))||[]).find(x=>x.id===id); if(!t) return;
    const s = { id: uid('bms'), theaterId: id, title: t.name, status: 'active', messages: [], summary: '', createdAt: now() };
    await put('blackMarketScenes', s);
    const sys = ['【黑市场景生成】','你在剧场里扮演角色本人，第一人称、不复述系统设定。',
      `剧场：${t.name}。${t.desc}`, '输出一段开场白 + 一句只有自己知道的心声，不超过 120 字。'].join('\n');
    let raw = '';
    try {
      const { generateForApp } = await import('../system/app-engine.js?v=20261222034500');
      raw = (await generateForApp({ system: sys, userText: '开场', expect: 'text' })).raw;
    } catch (_) {}
    s.messages.push({ role: 'assistant', text: cleanText(raw) || '灯灭了一半，我先听见了自己的呼吸。', at: now() });
    await put('blackMarketScenes', s);
    emit('yyk-bm-scene', s);
    toast('已开场：' + t.name); paint();
  }
  await paint();
}
