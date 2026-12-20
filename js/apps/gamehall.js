// 游戏大厅 App —— 对方 game-hall / game-engine 口径：内置游戏、状态、评论、开局与回合。
import { el, icon } from '../ui.js?v=20261220175500';
import { fmt, esc, addBtn, sec, line, chip, toast } from './sys-common.js?v=20261220175500';
import { uid, now, kvGet, kvSet, put, all, del, cleanText, emit } from '../system/base.js?v=20261220175500';
export const id = 'gamehall'; export const name = '游戏厅'; export const iconName = 'bolt';
const BUILTIN = [
  { id: 'gh_dice', name: '掷骰子', desc: '比大小，一句定输赢', rounds: 1 },
  { id: 'gh_guess', name: '猜数', desc: '我心里想一个 1–100 的数', rounds: 7 },
  { id: 'gh_story', name: '接故事', desc: '一人一句，把故事接下去', rounds: 6 },
];
export async function render(root, ctx) {
  root.classList.add('app-gamehall');
  async function paint() {
    let games = (await all('gameHallGames')) || [];
    if (!games.length) { for (const g of BUILTIN) await put('gameHallGames', { ...g, state: 'idle', turn: 0, createdAt: now() }); games = (await all('gameHallGames')) || []; }
    const comments = ((await all('gameHallComments'))||[]).sort((a,b)=>(b.createdAt||0)-(a.createdAt||0)).slice(0,8);
    root.innerHTML = `${sec('游戏大厅', '内置小游戏，回合与状态本地留存')}
      ${line('内置游戏', games.length)}
      <div class="sy-grid">${games.map(g=>`<div class="sy-card">
        <div class="yyk-plug__h"><b>${esc(g.name)}</b>${chip(g.state==='playing'?'进行中':'未开局')}</div><p>${esc(g.desc)}</p>
        <div class="sy-card__m">第 ${g.turn||0}/${g.rounds||1} 回合</div>
        <div class="sy-card__ops"><button data-start="${esc(g.id)}">${g.state==='playing'?'走一回合':'开局'}</button><button data-cmt="${esc(g.id)}">留言</button></div>
      </div>`).join('')}</div>
      ${sec('大厅留言')}${comments.map(c=>`<div class="yyk-log"><b>${esc(c.author||'我')}</b><p>${esc(c.text)}</p><small>${fmt(c.createdAt)}</small></div>`).join('') || '<div class="sy-hint">还没有留言</div>'}`;
    root.querySelectorAll('[data-start]').forEach(b=>b.addEventListener('click',()=>turn(b.dataset.start)));
    root.querySelectorAll('[data-cmt]').forEach(b=>b.addEventListener('click',()=>comment(b.dataset.cmt)));
  }
  async function turn(id) {
    const g = ((await all('gameHallGames'))||[]).find(x=>x.id===id); if(!g) return;
    const next = { ...g, state: 'playing', turn: (g.turn||0)+1, updatedAt: now() };
    await put('gameHallGames', next);
    let text = '';
    if (id === 'gh_dice') text = `第 ${next.turn} 回合：我掷出 ${1+Math.floor(Math.random()*6)}，角色掷出 ${1+Math.floor(Math.random()*6)}。`;
    else if (id === 'gh_guess') text = `第 ${next.turn} 回合：${1+Math.floor(Math.random()*100)} 这个数${Math.random()>.5?'偏大':'偏小'}。`;
    else {
      const sys = '【接故事】只输出一句 30 字以内、第一人称的下一句，不要复述前文与规则。';
      try { const { generateForApp } = await import('../system/app-engine.js?v=20261220175500');
        text = (await generateForApp({ system: sys, userText: '接一句', expect: 'text' })).raw || '窗外的雨忽然停了。'; } catch (_) { text = '窗外的雨忽然停了。'; }
    }
    if (next.turn >= (g.rounds||1)) next.state = 'done';
    await put('gameHallGames', next);
    await put('gameHallComments', { id: uid('ghc'), gameId: id, author: '角色', text: cleanText(text).slice(0,120), createdAt: now() });
    emit('yyk-game-turn', next); toast(text); paint();
  }
  async function comment(id) {
    const t = prompt('留一句'); if (!t) return;
    await put('gameHallComments', { id: uid('ghc'), gameId: id, author: '我', text: cleanText(t).slice(0,120), createdAt: now() });
    paint();
  }
  await paint();
}
