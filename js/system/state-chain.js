// js/system/state-chain.js —— ① 状态链层
// 对方口径：parseStateValues → mergeStateValues（本轮没输出的字段继承上一轮）
// → currentStateByCharacter（按角色维护）→ {{state}} 注入下一轮提示词。
import { cleanText, clamp, put, byIndex, kvGet, kvSet, uid, now, emit } from './base.js?v=20261224031500';

/** 解析 [好感度:62] / [占有欲:41] / 全角冒号 / 带空格标签；排除 [20:33] 时间戳与富媒体名。 */
const EXCLUDE = /^(红包|转账|照片|位置|表情包|引用|语音|音乐|视频|文件|链接|时间戳|时间)$/;
export function parseStateValues(text) {
  const out = [];
  const t = cleanText(text);
  const re = /[\[【]\s*([^\]】:：]{1,12})\s*[:：]\s*(\d{1,3})\s*[\]】]/g;
  let m;
  while ((m = re.exec(t))) {
    const name = m[1].trim();
    // 纯数字名一律排除：[20:33] 这类时间戳 / 纯数字富媒体编号
    if (!name || EXCLUDE.test(name) || /^\d{1,3}$/.test(name)) continue;
    out.push({ name, value: clamp(m[2]) });
  }
  // 同名取最后一次
  const last = {}; out.forEach(x => { last[x.name] = x.value; });
  return Object.entries(last).map(([name, value]) => ({ name, value }));
}

/** 未输出字段继承上一轮。fresh 只含本轮真出的字段。 */
export function mergeStateValues(previous = [], current = []) {
  const map = new Map((previous || []).map(x => [x.name, x.value]));
  current.forEach(x => map.set(x.name, clamp(x.value)));
  return { fresh: current.map(x => ({ ...x })), values: [...map].map(([name, value]) => ({ name, value })) };
}

export async function getChain(roleId, sessionId = '') {
  if (!roleId) return [];
  const rows = await byIndex('stateChains', 'roleId', roleId);
  const hit = rows.filter(r => !sessionId || r.sessionId === sessionId).sort((a, b) => b.updatedAt - a.updatedAt)[0];
  return hit?.values || [];
}

/** 本轮落链，返回 { fresh, values, prompt }。 */
export async function commitRound(roleId, sessionId, raw) {
  const prev = await getChain(roleId, sessionId);
  const { fresh, values } = mergeStateValues(prev, parseStateValues(raw));
  const id = `chain_${roleId}_${sessionId || 'default'}`;
  await put('stateChains', { id, roleId, sessionId, values, fresh, updatedAt: now() });
  const prompt = buildStatePrompt(values);
  // 单向投影回旧 kv 通道：现有「状态链」tab 与 buildStatePrompt 无需改 UI 就能读到新体系数据
  try {
    const map = kvGet('innerStateChains', {}) || {};
    map[roleId] = values;
    kvSet('innerStateChains', map);
  } catch (_) {}
  emit('sys-state-chain', { roleId, sessionId, fresh, values });
  return { fresh, values, prompt };
}

export function buildStatePrompt(values = []) {
  return values.length ? values.map(x => `${x.name}:${Math.round(x.value)}`).join('、') : '（暂无状态记录）';
}
