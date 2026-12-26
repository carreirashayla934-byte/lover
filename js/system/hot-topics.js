// 刷到真实热搜（2026-12-26）：TA 也会"刷手机"。从 60s API（开源 vikiboss/60s，允许跨域）拉微博 / B 站 / 知乎热榜，
// 两小时更新一次，存 kv 缓存；注入回复当背景，TA 按人设决定提不提。
// 每段对话可在聊天设置里关（soloSet:<chatId>:hotTopics，默认开）；接口地址可在 kv hotBase 改成自己部署的实例。
import * as store from '../store.js?v=20261226163537';

const TTL = 2 * 3600e3;
const SOURCES = [['weibo', '微博', 6], ['bili', 'B站', 3], ['zhihu', '知乎', 3]];
export const DEFAULT_BASE = 'https://60s.viki.moe';
export const base = () => String(store.kvGet('hotBase', '') || DEFAULT_BASE).replace(/\/+$/, '');
export const isOn = (chatId) => !!store.kvGet('soloSet:' + chatId + ':hotTopics', 1);
let inflight = null;

function parseText(t, n) {
  return String(t || '').split('\n').map(l => l.match(/^\s*\d+[.、]\s*(.+?)\s*$/)).filter(Boolean).map(m => m[1].length > 30 ? m[1].slice(0, 30).replace(/[，,、：:]?[^，,、：:]*$/, '') || m[1].slice(0, 30) : m[1]).slice(0, n);
}

export function cached() { return store.kvGet('hotCache', null); }

/** 拉一次（两小时内有缓存就直接用）；失败保留旧缓存 */
export async function refresh({ force = false } = {}) {
  const c = cached();
  if (!force && c && Date.now() - (c.at || 0) < TTL) return c;
  if (inflight) return inflight;
  inflight = (async () => {
    const items = {};
    await Promise.all(SOURCES.map(async ([id, , n]) => {
      try {
        const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 8000);
        const r = await fetch(`${base()}/v3/${id}?format=text`, { signal: ctl.signal });
        clearTimeout(to);
        if (r.ok) { const list = parseText(await r.text(), n); if (list.length) items[id] = list; }
      } catch (_) {}
    }));
    if (!Object.keys(items).length) return c;
    const rec = { at: Date.now(), items };
    store.kvSet('hotCache', rec);
    return rec;
  })().finally(() => { inflight = null; });
  return inflight;
}

/** 注入块：只读缓存（过期就后台刷新，这一轮先用旧的） */
export function hotBlock() {
  const c = cached();
  if (!c || Date.now() - (c.at || 0) > TTL) refresh().catch(() => {});
  if (!c || !c.items || Date.now() - (c.at || 0) > 24 * 3600e3) return '';
  const lines = SOURCES.filter(([id]) => c.items[id]?.length).map(([id, label]) => `- ${label}：${c.items[id].join('；')}`);
  if (!lines.length) return '';
  return '【你今天刷手机看到的热搜】（真实的，只当背景）\n' + lines.join('\n')
    + '\n（像真人一样：符合你的身份和兴趣、对方可能也关心的，才偶尔提一条或接话；不感兴趣的当没看见，别硬聊、别一次说好几条。）';
}

export async function hotBlockFor(personaId) {
  try {
    const chat = (((await store.getAll('chats')) || []).filter(c => c.personaId === personaId).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0]);
    if (chat && !isOn(chat.id)) return '';
  } catch (_) {}
  return hotBlock();
}
