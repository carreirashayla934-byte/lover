// 共画 App —— 对方 chat-drawing 口径：笔触是数据、轮流共画、每轮一个创作意图、角色评论。
import { el, icon } from '../ui.js?v=20261220130000';
import { fmt, esc, addBtn, sec, line, chip, toast, SYS } from './sys-common.js?v=20261220130000';
export const id = 'drawing'; export const name = '共画'; export const iconName = 'edit';
export async function render(root, ctx) {
  root.classList.add('app-drawing');
  const D = SYS()?.drawing; if (!D) { root.innerHTML = sec('共画') + '<div class="sy-hint">体系层未就绪</div>'; return; }
  const rid = () => window.pbSystemCtx?.roleId || '';
  addBtn(root, 'plus', '新建画板', async () => { await D.createBoard({ characterId: rid(), title: '我们的画板' }); paint(); });
  let cur = '';
  async function paint() {
    const boards = await D.listBoards();
    if (!boards.some(b => b.id === cur)) cur = boards[0]?.id || '';
    const b = boards.find(x => x.id === cur);
    root.innerHTML = `${sec('共同画板', '你落一笔，角色添一个想法；笔触是数据，不是模型吐出来的 SVG')}
      <div class="yyk-tabs">${boards.map(x => `<button data-b="${esc(x.id)}" class="${x.id===cur?'on':''}">${esc(x.title)}</button>`).join('')}</div>
      ${b ? `${line('模式', b.mode === 'together' ? '轮流共画' : '单人旁观')}${line('轮次', b.round || 0)}${line('笔触', (b.strokes||[]).length)}
        <div class="yyk-board" id="yyk-board"><svg viewBox="0 0 600 800" id="yyk-svg"></svg></div>
        <div class="yyk-plug__bar"><button id="dr-stroke">我落一笔</button><button id="dr-turn">让角色添一轮</button><button id="dr-snap">导出快照</button></div>
        ${sec('角色评论')}${(b.comments||[]).slice(-6).map(c=>`<div class="yyk-log"><b>${esc(c.name||'角色')}</b><p>${esc(c.text)}</p><small>${fmt(c.createdAt)}</small></div>`).join('') || '<div class="sy-hint">还没有评论</div>'}`
        : '<div class="sy-hint">还没有画板，点右上 + 新建</div>'}`;
    root.querySelectorAll('[data-b]').forEach(x => x.addEventListener('click', () => { cur = x.dataset.b; paint(); }));
    if (!b) return;
    draw(b);
    root.querySelector('#dr-stroke')?.addEventListener('click', async () => {
      await D.appendStrokes(cur, '我', [{ color: '#191919', width: 4, brush: 'pen',
        points: [[80, 120, 0],[180, 160, 1],[260, 130, 2],[320, 200, 3]], intent: '随手起个形' }]); paint();
    });
    root.querySelector('#dr-turn')?.addEventListener('click', async () => {
      toast('角色在想…'); const r = await D.runDrawingTurn(cur);
      toast(r.ai ? ('添了 ' + r.added + ' 笔' + (r.comment ? '，还说了句话' : '')) : '未配 API，本轮留白', 2400); paint();
    });
    root.querySelector('#dr-snap')?.addEventListener('click', async () => {
      const s = await D.drawingSnapshot(cur); toast('快照 ' + (s?.strokes?.length || 0) + ' 笔');
    });
  }
  function draw(b) {
    const svg = root.querySelector('#yyk-svg'); if (!svg) return;
    svg.innerHTML = (b.strokes || []).map(s => {
      const d = (s.points || []).map((p, i) => (i ? 'L' : 'M') + p[0] + ' ' + p[1]).join(' ');
      return `<path d="${d}" fill="none" stroke="${esc(s.color)}" stroke-width="${s.width}" stroke-linecap="round" stroke-linejoin="round" opacity="${s.opacity || 1}"/>`;
    }).join('');
  }
  await paint();
}
