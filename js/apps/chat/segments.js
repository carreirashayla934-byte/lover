// 聊天：AI 分段气泡播放、翻译条、会话排序（从 chat.js 拆出）
import { el, escapeHtml } from '../../ui.js?v=20261228181807';
import * as store from '../../store.js?v=20261228181807';
import { splitBubbleLines } from '../../bubble-reply.js?v=20261228181807';
import { ensurePhoneCodes } from '../../phone-code.js?v=20261228181807';
import { scrollChatBottom, avatarHtml, fmtTime } from './view-base.js?v=20261228181807';
import { getChatPrefs } from '../../chat-prefs.js?v=20261228181807';
const normalizeSegments = (arr) => (Array.isArray(arr) ? arr : [arr]).flatMap(splitBubbleLines);
// ===== AI 气泡回复（按 Mio 逻辑）=====
// 全程只有一个「···」打字气泡（请求期间）；拿到全文后 AI 决定分几条，
// 第一条立即、之后每条间隔 520 + random(420) ms 逐条入库并弹出。
// 不再每条都弹三点，也不再本地按标点强行拆句。
export const SEG_TIMING = {
  betweenMin: 520, betweenRand: 420,  // Mio: 520 + Math.floor(Math.random()*420)
  animMs: 300,
};
export const segSleep = (ms, signal) => new Promise(resolve => {
  if (signal?.aborted) return resolve();
  const t = setTimeout(resolve, ms);
  if (signal) signal.addEventListener('abort', () => { clearTimeout(t); resolve(); }, { once: true });
});

// 双语翻译：气泡下方灰色小字 + 点击气泡切换原文/译文。
// 模式B：rec.translation 是中文译文；模式A：rec.originalContent 是用户原始中文。
// 两种小字都只在真实蓝色气泡聊天页渲染，黑白聊天设置 CSS 保持备用不动。
export function attachTranslationUI(node, rec) {
  const bub = node.querySelector('.msg-bubble-self, .msg-bubble-other');
  const col = bub?.parentElement;
  if (!bub || !col) return;
  // 灰字与气泡正文都过一遍规范：译文/原文若含换行也不撑出多行
  const oneLine = (v) => splitBubbleLines(v).join(' ');
  const foreign = oneLine(rec.content || '');
  const other = oneLine(rec.translation || rec.originalContent || '');
  if (!other) return;
  const small = el('div', { class: 'msg-translation', text: other });
  col.insertBefore(small, bub.nextSibling);
  bub.classList.add('has-trans');
  // 折叠中文译文：开着时译文先藏起来，点一下气泡才出现；再点才是原文/译文对调
  let collapsed = false;
  try { collapsed = !!getChatPrefs(rec.chatId).collapseBilingualTranslation; } catch (_) {}
  if (collapsed) { small.hidden = true; bub.classList.add('trans-folded'); }
  let flipped = false;
  bub.addEventListener('click', () => {
    if (small.hidden) { small.hidden = false; bub.classList.remove('trans-folded'); return; }
    flipped = !flipped;
    bub.textContent = flipped ? other : foreign;
    small.textContent = flipped ? foreign : other;
  });
}

// 造一条「对方」气泡行（带头像），与历史 bubble() 完全同构，深浅主题自动跟随
// ===== 会话顺序：按「添加先后」稳定排列，不受更新时间/IndexedDB 主键字典序影响 =====
// 以前用 (pinned, updatedAt) 排序：同毫秒创建、旧数据缺字段时会退化成 getAll 的
// 主键字典序（id 是随机 uid），表现为「新加的跑到最后一排 / 再加一个随机站位」。
// 现在每个会话带一个单调递增的 order（新加的最大 → 排最前），缺失时按
// createdAt → id 确定性兜底，任何一次重进都得到同一顺序。
export const chatOrder = (c) => Number(c?.order) || 0;
export const chatCreated = (c) => Number(c?.createdAt) || 0;
export function sortChats(list) {
  return [...list].sort((x, y) => {
    const pin = (Number(y.pinned) || 0) - (Number(x.pinned) || 0);
    if (pin) return pin;
    const o = chatOrder(y) - chatOrder(x);
    if (o) return o;
    const cr = chatCreated(y) - chatCreated(x);
    if (cr) return cr;
    return String(x.id || '').localeCompare(String(y.id || ''));
  });
}
// 老数据补 order：按创建时间确定性分配，写回库一次，之后不再变
export async function ensureChatOrder() {
  const all = await store.getAll('chats');
  let max = 0;
  for (const c of all) max = Math.max(max, chatOrder(c));
  const legacy = all.filter(c => !chatOrder(c)).sort((a, b) =>
    (chatCreated(a) - chatCreated(b)) || String(a.id || '').localeCompare(String(b.id || '')));
  if (!legacy.length) return;
  const patch = legacy.map(c => ({ ...c, order: ++max }));
  try { await store.putMany('chats', patch); } catch (_) {}
}

export function otherSegmentRow(text, chat, { withTime = false, createdAt = Date.now() } = {}) {
  const node = el('div', { class: 'msg-row-other app-seg-bubble' });
  node.innerHTML = `
    ${avatarHtml(chat.avatar, chat.title || 'AI', 'msg-avatar avatar')}
    <div class="msg-col">
      <div class="msg-bubble-other">${escapeHtml(splitBubbleLines(text).join(' '))}</div>
      ${withTime ? `<div class="msg-footer">${fmtTime(createdAt)}</div>` : ''}
    </div>`;
  return node;
}

// 打字气泡（三点跳动），与现有 typing-dots 样式复用
export function typingRow(chat) {
  const node = el('div', { class: 'msg-row-other app-seg-typing' });
  node.innerHTML = `
    ${avatarHtml(chat.avatar, chat.title || 'AI', 'msg-avatar avatar')}
    <div class="msg-col"><div class="msg-bubble-other"><span class="typing-dots"><i class="dot"></i><i class="dot"></i><i class="dot"></i></span></div></div>`;
  return node;
}

// 智能贴底：统一走 scrollChatBottom（rAF 节流，瞬时到位）。
// 保留 smooth 参数只为兼容旧调用点，不再用它做连续平滑滚动。
export function segScroll(wrap, _smooth = true) {
  scrollChatBottom(wrap);
}

// 弹性滑入：translate3d 走合成层 + 轻微 scale 回弹 + 弹簧曲线。
// fill:'forwards' + 结束立即 cancel 释放合成层（气泡多了不掉帧）。
// 动画只碰 transform/opacity（合成属性），不触发 layout/paint → 滑动更跟手。
export function animateIn(node) {
  if (typeof node.animate !== 'function') return;
  const anim = node.animate(
    [
      { transform: 'translate3d(0,18px,0) scale(.96)', opacity: 0 },
      { transform: 'translate3d(0,0,0) scale(1)', opacity: 1 },
    ],
    { duration: SEG_TIMING.animMs, easing: 'cubic-bezier(.34, 1.4, .64, 1)', fill: 'forwards' },
  );
  const clear = () => { try { anim.cancel(); } catch (_) {} };
  if (anim.finished && typeof anim.finished.then === 'function') anim.finished.then(clear, clear);
  else setTimeout(clear, SEG_TIMING.animMs + 40);
}

// Mio 逐条播放：第一条立即，之后每条间隔 520+rand(420)ms。
// 每条都是一条真实消息：append → 滑入 → 贴底（新增消息才贴底）→ await onSegment 逐条入库。
export async function playSegments(segments, wrap, chat, { signal, onSegment } = {}) {
  // 渲染边界再兜一层：任何调用方传来的文本都拆成单行，杜绝多行气泡。
  // onSegment 第三参数给出规范化后的文本，入库不依赖外部数组索引。
  const list = normalizeSegments(segments);
  const lines = list.length ? list : ['（无回复）'];
  const nodes = [];
  for (let i = 0; i < lines.length; i++) {
    if (signal?.aborted) break;
    if (i > 0) await segSleep(SEG_TIMING.betweenMin + Math.floor(Math.random() * SEG_TIMING.betweenRand), signal);
    if (signal?.aborted) break;
    const node = otherSegmentRow(lines[i], chat, { withTime: true, createdAt: Date.now() });
    wrap.append(node);
    animateIn(node);
    nodes.push(node);
    scrollChatBottom(wrap, { force: true });
    // onSegment 可以返回替换节点（如线下动作拆成居中灰字 + 气泡）
    const rep = await onSegment?.(node, i, lines[i]);
    if (rep && rep !== node && node.isConnected) { node.replaceWith(rep); nodes[nodes.length - 1] = rep; scrollChatBottom(wrap, { force: true }); }
  }
  return nodes;
}

// 一次性清掉历史遗留的「测试助手 / mock 会话」及其消息（旧数据也清，不再留 seed）。
// 现在新建会话一律走「联系人 → 虚拟电话码配对」，不再凭空造人。
// 测试角色「崔过雪」已删除（用户 2026-12-20）：不再自动造人。
// 老档案里如果还留着那个种子角色（名字 + 简介都对得上），清掉它和它的会话、消息。
export async function purgeSeedCompanion() {
  if (store.kvGet('pcSeedCompanionPurged', false)) return;
  try {
    const ps = await store.getAll('personas');
    const seeds = ps.filter(x => x.name === '崔过雪' && x.description === '话少，但会记住你说过的每一句');
    if (seeds.length) {
      const ids = new Set(seeds.map(x => x.id));
      const chats = (await store.getAll('chats')).filter(c => ids.has(c.personaId));
      const cids = new Set(chats.map(c => c.id));
      for (const m of (await store.getAll('messages')).filter(m => cids.has(m.chatId))) await store.del('messages', m.id);
      for (const c of chats) await store.del('chats', c.id);
      for (const x of seeds) await store.del('personas', x.id);
      try { window.dispatchEvent(new Event('persona-changed')); } catch (_) {}
    }
    await store.kvSet('pcSeedCompanionPurged', true);
  } catch (_) {}
}

export async function purgeTestChats() {
  try {
    await ensurePhoneCodes();   // 老档案补上电话码
    const chats = await store.getAll('chats');
    // 现在每条真实会话都由「人设 + 虚拟电话码」配对产生，必带 personaId；
    // 没有绑定人设的（含凭空造出来的 Vale 这类假人）一并清掉。
    const doomed = chats.filter(c => c.id === 'mock-test-chat' || c.mock || c.title === '测试助手' || !c.personaId);
    if (!doomed.length) return;
    const msgs = await store.getAll('messages');
    for (const m of msgs.filter(m => doomed.some(c => c.id === m.chatId))) await store.del('messages', m.id);
    for (const c of doomed) await store.del('chats', c.id);
    store.kvSet('mockChatSeeded', false);
  } catch (_) {}
}

