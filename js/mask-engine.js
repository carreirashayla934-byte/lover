// 面具引擎：解析当前角色绑定的面具 → 构造 user 侧「我是谁」注入；AI 回复后本地正则清洗。
// 数据全部走 store。注入顺序由 chat.js 负责组装：预设→世界书→面具→聊天记录。
import * as store from './store.js?v=20261226163050';

/**
 * 解析当前生效的面具：优先当前角色(personaId)绑定的 maskId，其次全局 activeMaskId。
 * @returns {object|null} mask 记录
 */
export async function resolveActiveMask(personaId = '') {
  const masks = await store.getAll('masks');
  if (!masks.length) return null;
  let id = store.kvGet('activeMaskId', '') || '';
  if (personaId) {
    const personas = await store.getAll('personas');
    const p = personas.find(x => x.id === personaId);
    if (p && p.maskId) id = p.maskId;
  }
  return masks.find(m => m.id === id) || null;
}

/**
 * 构造 user 侧的面具上下文（告诉 AI「我是谁」）。无描述则返回空串。
 */
export async function buildMaskContext(personaId = '') {
  const mask = await resolveActiveMask(personaId);
  if (!mask) return '';
  const lines = ['【用户面具 · 我是谁】'];
  lines.push(`名字：${mask.name || '用户'}`);
  if (mask.age) lines.push(`年龄：${mask.age}`);
  if (mask.netName) lines.push(`网名：${mask.netName}`);
  const bg = (mask.bg || mask.description || '').trim();
  if (bg) lines.push(`性格背景：${bg}`);
  if (lines.length === 1) return '';
  return lines.join('\n');
}

/**
 * 对 AI 回复应用本地正则清洗（按创建的先后顺序执行启用的规则）。
 * 规则：{ pattern, flags, replacement, enabled }
 * 无效正则/异常自动跳过，不影响主流程。
 */
export async function applyRegexes(text) {
  if (typeof text !== 'string' || !text) return text;
  let out = text;
  let rules = [];
  try { rules = await store.getAll('regexes'); } catch (_) { return out; }
  rules
    .filter(r => r.enabled !== false && r.pattern)
    .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))
    .forEach(r => {
      try {
        const re = new RegExp(r.pattern, r.flags || 'g');
        out = out.replace(re, r.replacement || '');
      } catch (_) { /* 无效正则跳过 */ }
    });
  return out;
}
