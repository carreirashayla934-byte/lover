// js/auto-summary.js —— 用 API 自动总结一次对话
// 取当前会话最近消息 → completeChat 出结构化 JSON → 落进体系层各表 + 心声流。
// 没配 API / 请求失败 → 本地降级折句，绝不阻塞、绝不弹红错。
import { getConfig, chatReady, completeChat } from './api.js?v=20261226201403';
import * as store from './store.js?v=20261226201403';

const SYS = `你是「记忆整理助手」。读完一段聊天记录，只输出一个严格 JSON 对象，不要代码块、不要解释：
{"title":"8字以内的一篇手记标题","digest":"60字以内的第三人称视角剧情摘要（用角色名，不要写用户）","thought":"一句角色第一人称心声，不超过30字，不写'用户/系统/数值'","scene":"一个场景标签，如 深夜/雨天/通勤/生日","mood":"一个情绪词","tags":["2~3个关键词"]}
要求：digest 只复述真实发生过的内容，不许编造；thought 必须是没说出口的念头，不许抄聊天原文。`;

/** 从会话取最近 max 条，拼成带说话人的记录。 */
export async function gather(chatId = '', max = 40) {
  const all = (await store.getAll('messages')) || [];
  let rows = chatId ? all.filter(m => m.chatId === chatId) : all;
  rows = rows.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0)).slice(-max);
  if (!rows.length) return { rows: [], text: '' };
  const personas = (await store.getAll('personas')) || [];
  const chat = chatId ? (await store.get('chats', chatId)) : null;
  const pid = chat?.personaId || '';
  const who = personas.find(p => p.id === pid)?.name || 'TA';
  const text = rows.map(m => `${m.role === 'user' ? '我' : who}: ${String(m.content || '').slice(0, 200)}`).join('\n');
  return { rows, text, personaName: who, personaId: pid, chatId: chat?.id || chatId || '' };
}

function looseJson(raw) {
  const t = String(raw || '').replace(/```[a-z]*\s*([\s\S]*?)```/gi, '$1');
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(t.slice(a, b + 1)); } catch (_) { return null; }
}

/** 本地降级：走对方「摘要」口径的抽取式，不再写死一句模板。 */
function local(g) {
  const lines = g.text.split('\n').map(x => x.replace(/^[^:：]+[:：]\s*/, '')).filter(Boolean);
  const digest = window.pbSystem?.memory?.extractDigest?.(lines, 60) || lines.slice(-3).join('；').slice(0, 60) || '这一轮对话被收进了记忆。';
  const scene = /雨天|下雨|雨/.test(g.text) ? '雨天' : /凌晨|深夜|很晚|夜里/.test(g.text) ? '深夜'
    : /生日|纪念日|周年/.test(g.text) ? '纪念日' : /通勤|地铁|路上/.test(g.text) ? '通勤' : '日常';
  const mood = /想你|喜欢|心动|在意/.test(g.text) ? '心动' : /怕|紧张|不安|忐忑/.test(g.text) ? '忐忑' : '平静';
  const thought = mood === '心动' ? '我把那句又看了一遍，没敢回太快。'
    : mood === '忐忑' ? '嘴上应着，心里其实还没落稳。' : '聊完这句，屋里安静了一会儿。';
  const tags = [scene, mood, '对话'];
  return { title: `${scene}记`.slice(0, 12), digest, thought, scene, mood, tags };
}

/**
 * 跑一次自动总结。
 * 返回 { ok, source:'api'|'local', data, journalId, digestId, stickyId, pageId, thought }
 */
export async function runSummary(chatId = '', { signal } = {}) {
  const g = await gather(chatId);
  if (!g.rows.length) return { ok: false, reason: '这个会话还没有消息' };
  const S = window.pbSystem;
  let data = null, source = 'local', err = '';
  try {
    const cfg = await getConfig();
    if (chatReady(cfg)) {
      const raw = await completeChat([{ role: 'user', content: g.text }], { system: SYS, temperature: 0.25, maxTokens: 400 });
      const j = looseJson(raw);
      if (j && (j.digest || j.thought)) {
        data = {
          title: String(j.title || '').slice(0, 12) || '今天',
          digest: String(j.digest || '').slice(0, 120),
          thought: String(j.thought || '').slice(0, 40),
          scene: String(j.scene || '日常').slice(0, 12),
          mood: String(j.mood || '平静').slice(0, 12),
          tags: Array.isArray(j.tags) ? j.tags.slice(0, 4).map(String) : [],
        };
        source = 'api';
      } else err = '返回不是预期 JSON';
    } else err = '未配置 API';
  } catch (e) { err = String(e.message || e); }
  if (!data) { data = local(g); if (source === 'api') source = 'local'; }

  const out = { ok: true, source, data, error: err, chatId: g.chatId, personaId: g.personaId, personaName: g.personaName, count: g.rows.length };
  try {
    // ① 手记（新增 App 的数据表：复用 notes，打 source=auto 标）
    const jid = store.uid();
    await store.put('notes', { id: jid, title: data.title, body: data.digest,
      source: 'auto', scene: data.scene, mood: data.mood, tags: data.tags,
      chatId: g.chatId, createdAt: Date.now(), updatedAt: Date.now() });
    out.journalId = jid;
  } catch (_) {}
  try {
    // ② 记忆体系：摘要 + 场景记忆 + 便签墙 + 核心记忆构建
    if (S?.memory) {
      const d = await S.memory.writeDigest(g.personaId, '对话总结', [{ role: 'assistant', content: data.digest }]);
      out.digestId = d?.id || '';
      await S.memory.addScene(g.personaId, data.scene, data.digest, { mood: data.mood });
      await S.memory.addSticky(g.personaId, data.thought, { pinned: source === 'api' });
      await S.memory.buildCoreMemories(g.personaId, g.rows.map(m => ({ ...m, content: m.content })));
    }
  } catch (_) {}
  try {
    // ③ 查手机逐页心声（小红书 NOTE 页）
    if (S?.phone) {
      const p = await S.phone.writePage(g.personaId, 'note', `${data.digest}\n[感受]${data.thought}`, { from: 'auto-summary' });
      out.pageId = p?.id || '';
    }
  } catch (_) {}
  try {
    // ④ 心声流（现有 UI 不用改）
    window.pbAddThought?.('moments', data.thought, g.personaId, { kind: 'auto-summary', field: '[感受]' });
  } catch (_) {}
  out.thought = data.thought;
  window.dispatchEvent(new CustomEvent('sys-auto-summary', { detail: out }));
  return out;
}

export function initAutoSummary() {
  window.pbAutoSummary = { run: runSummary, gather };
}
