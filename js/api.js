// 模型 API 封装：OpenAI 兼容 /v1/chat/completions，支持流式输出与中断。
// 配置从 store.kv 读取：baseUrl / apiKey / model / temperature。

import { kvGet, kvAll } from './store.js?v=20261226124500';

export const API_DEFAULTS = {
  baseUrl: 'https://api.openai.com/v1',
  apiKey: '',
  model: 'gpt-4o-mini',
  temperature: 0.7,
  // 基础指令保持中性：不要在这里声称"你是助手"，否则会和下面的角色扮演
  // 沉浸指令 / 【人设】冲突，导致 AI 不知道自己该以助手还是角色身份回答。
  // 真正的角色身份由 buildSystemPrompt 的【人设】块给出。
  systemPrompt: '用自然、口语化的中文回复，像真人聊天一样，简短贴合语境。',
};

export async function getConfig(world = null) {
  const all = await kvAll();
  // 过滤内部统计键（tk: 前缀），别污染配置对象
  for (const k of Object.keys(all)) if (k.startsWith('tk:')) delete all[k];
  const cfg = { ...API_DEFAULTS, ...all };

  // 预设：把激活预设的生成参数叠加到配置（低于用户在设置里的显式配置，
  // 但高于内置默认值），并取出可安全注入的 system 片段。
  let presetPrompt = '';
  try {
    const preset = await import('./preset.js?v=20261226124500');
    if (preset.isOn()) {
      const active = await preset.getActive();
      const params = preset.generateParams(active);
      // 预设参数作为兜底：只在用户没有显式配过该项时生效
      for (const [k, v] of Object.entries(params)) {
        if (cfg[k] === undefined || cfg[k] === API_DEFAULTS[k]) cfg[k] = v;
      }
      // {{char}} = 当前激活的 AI 角色（必须与 buildSystemPrompt 的【人设】同源，
      // 否则会出现「你现在是X」与「【人设】Y」自相矛盾，AI 不知道自己是谁）。
      // {{user}} = 用户自己（名片名）。
      let activeCharName = '';
      try {
        const { getAll } = await import('./store.js?v=20261226124500');
        const personas = await getAll('personas');
        const ap = (world && world.roleId && personas.find(p => p.id === world.roleId)) || personas.find(p => p.active) || null;
        activeCharName = (ap && (ap.name || (ap.fields && ap.fields.cnName))) || '';
      } catch (_) {}
      presetPrompt = preset.injectionPrompt(active, {
        char: activeCharName || '',
        user: (all.namecard && all.namecard.name) || '',
      });
      cfg._presetName = active && active.name;
    }
  } catch (_) {}

  // 人设卡：当前激活人设作为 system prompt（来自 persona 模块）
  // world = { before, after }：世界书分段在人设两侧精确注入
  try {
    const { buildSystemPrompt } = await import('./apps/persona.js?v=20261226124500');
    // 预设片段作为基础 system 的一部分，再让人设/世界书在两侧注入
    const base = [all.systemPrompt || API_DEFAULTS.systemPrompt, presetPrompt].filter(Boolean).join('\n\n');
    cfg.systemPrompt = await buildSystemPrompt(base, world);
  } catch (_) {}
  return cfg;
}

export async function setConfig(patch) {
  const { kvSet } = await import('./store.js?v=20261226124500');
  for (const [k, v] of Object.entries(patch)) await kvSet(k, v);
}

export function chatReady(cfg) {
  return Boolean(cfg.apiKey && cfg.baseUrl && cfg.model);
}

// 拼接完整端点：兼容用户填 baseUrl 带 /v1 或不带
function endpoint(baseUrl) {
  const b = baseUrl.replace(/\/+$/, '');
  return /\/chat\/completions$/.test(b) ? b : `${b.replace(/\/v1$/, '')}/v1/chat/completions`;
}

/**
 * 非流式对话（用于记忆总结 / 结构化输出）。返回完整文本。
 * 复用全局配置（baseUrl/apiKey/model），可传 temperature 覆盖。
 */
export async function completeChat(messages, { temperature = 0.3, maxTokens = 1200, system } = {}) {
  const cfg = await getConfig();
  if (!chatReady(cfg)) throw new Error('请先在「设置」里配置 API Key、地址和模型');
  const payload = {
    model: cfg.model,
    messages: [{ role: 'system', content: system || '你是记忆整理助手，只输出用户要求的结构化内容。' }, ...messages],
    temperature: Number(temperature),
    max_tokens: maxTokens,
    stream: false,
  };
  let res;
  try {
    res = await fetch(endpoint(cfg.baseUrl), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${cfg.apiKey}` },
      body: JSON.stringify(payload),
    });
  } catch (_) { throw new Error('连接失败：请检查网络与 API 地址'); }
  if (!res.ok) {
    let detail = '';
    try { detail = (await res.text()).slice(0, 200); } catch (_) {}
    throw new Error(`API 返回 ${res.status}${detail ? '：' + detail : ''}`);
  }
  const data = await res.json();
  // 抓 usage：部分端点在非流式响应里返回
  const u = data?.usage;
  if (u && (u.prompt_tokens || u.completion_tokens)) {
    try { await recordUsage(cfg.model, u.prompt_tokens || 0, u.completion_tokens || 0, '', cachedOf(u)); } catch (_) {}
  }
  return data.choices?.[0]?.message?.content || '';
}

/**
 * 非流式一次性取全文（Mio 的 AI 回复链路）：复用 getConfig(world) 的世界书/人设/预设注入，
 * 返回完整文本。配置、端点、用量统计与 streamChat 完全一致，只是 stream:false。
 */
export async function completeChatOnce(messages, signal, world = null) {
  const cfg = await getConfig(world);
  if (!chatReady(cfg)) throw new Error('请先在「设置」里配置 API Key、地址和模型');
  const payload = {
    model: cfg.model,
    messages: [{ role: 'system', content: cfg.systemPrompt }, ...messages],
    temperature: Number(cfg.temperature) || 0.7,
    stream: false,
  };
  let res;
  try {
    res = await fetch(endpoint(cfg.baseUrl), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${cfg.apiKey}` },
      body: JSON.stringify(payload),
      signal,
    });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new Error('连接失败：请检查网络与 API 地址');
  }
  if (!res.ok) {
    let detail = '';
    try { detail = (await res.text()).slice(0, 300); } catch (_) {}
    throw new Error(`API 返回 ${res.status}${detail ? '：' + detail : ''}`);
  }
  const data = await res.json();
  const u = data?.usage;
  if (u && (u.prompt_tokens || u.completion_tokens)) {
    try { await recordUsage(cfg.model, u.prompt_tokens || 0, u.completion_tokens || 0, '', cachedOf(u)); } catch (_) {}
  }
  return data.choices?.[0]?.message?.content || '';
}

/**
 * 流式对话。逐 token 回调 onToken(text)；返回完整文本。
 * @param {Array<{role,content}>} messages
 * @param {(text:string)=>void} onToken
 * @param {AbortSignal} signal
 */
export async function streamChat(messages, onToken = () => {}, signal, world = null) {
  const cfg = await getConfig(world);
  if (!chatReady(cfg)) throw new Error('请先在「设置」里配置 API Key、地址和模型');

  const payload = {
    model: cfg.model,
    messages: [{ role: 'system', content: cfg.systemPrompt }, ...messages],
    temperature: Number(cfg.temperature) || 0.7,
    stream: true,
    // 请求流式 usage（OpenAI 兼容；不支持的端点会忽略，不影响输出）
    stream_options: { include_usage: true },
  };
  // 预设里的 OpenAI 兼容采样参数：只在有效数值时透传，兼容不支持的端点
  const passthrough = { top_p: cfg.top_p, top_k: cfg.top_k, frequency_penalty: cfg.frequency_penalty, presence_penalty: cfg.presence_penalty, repetition_penalty: cfg.repetition_penalty, max_tokens: cfg.openai_max_tokens };
  for (const [k, v] of Object.entries(passthrough)) {
    const n = Number(v);
    if (v !== undefined && v !== null && v !== '' && Number.isFinite(n)) payload[k] = n;
  }

  let res;
  try {
    res = await fetch(endpoint(cfg.baseUrl), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify(payload),
      signal,
    });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new Error('连接失败：请检查网络与 API 地址');
  }

  if (!res.ok) {
    let detail = '';
    try { detail = (await res.text()).slice(0, 300); } catch (_) {}
    throw new Error(`API 返回 ${res.status}${detail ? '：' + detail : ''}`);
  }

  // 部分端点仍返回非流式 JSON，做兼容
  const contentType = res.headers.get('content-type') || '';
  if (!res.body || !contentType.includes('text/event-stream')) {
    const data = await res.json();
    const text = data.choices?.[0]?.message?.content || '';
    if (text) onToken(text);
    const u = data?.usage;
    if (u && (u.prompt_tokens || u.completion_tokens)) {
      try { await recordUsage(cfg.model, u.prompt_tokens || 0, u.completion_tokens || 0, '', cachedOf(u)); } catch (_) {}
    }
    return text;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let full = '';
  let lastUsage = null;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || !trimmed.startsWith('data:')) continue;
      const data = trimmed.slice(5).trim();
      if (data === '[DONE]') continue;
      try {
        const json = JSON.parse(data);
        const delta = json.choices?.[0]?.delta?.content || '';
        if (delta) { full += delta; onToken(delta); }
        // 流式最后一个分片常带 usage（choices 为空、usage 有值）
        const u = json.usage;
        if (u && (u.prompt_tokens || u.completion_tokens)) {
          lastUsage = u;
        }
      } catch (_) { /* 忽略不完整分片 */ }
    }
  }
  if (lastUsage) {
    try { await recordUsage(cfg.model, lastUsage.prompt_tokens || 0, lastUsage.completion_tokens || 0, '', cachedOf(lastUsage)); } catch (_) {}
  }
  return full;
}

/* ============================================================
   Token 用量统计：抓 API 返回的 usage 累计到本地（tk:usage）。
   仅统计真实返回的 prompt/completion tokens；端点不返回 usage 时不计数。
   ============================================================ */
const USAGE_KEY = 'tk:usage';

// 参考单价（USD / 1M tokens）：仅供粗略估算，实际以服务商账单为准。
// 匹配规则：先精确，再前缀（兼容 -2024xx 等带日期后缀的模型名）。
export const MODEL_PRICES = [
  { match: 'gpt-4o-mini',        input: 0.15,  output: 0.60,  label: 'GPT-4o mini' },
  { match: 'gpt-4.1-mini',       input: 0.40,  output: 1.60,  label: 'GPT-4.1 mini' },
  { match: 'gpt-4.1-nano',       input: 0.10,  output: 0.40,  label: 'GPT-4.1 nano' },
  { match: 'gpt-4.1',            input: 2.00,  output: 8.00,  label: 'GPT-4.1' },
  { match: 'gpt-4o',             input: 2.50,  output: 10.00, label: 'GPT-4o' },
  { match: 'gpt-4-turbo',        input: 10.00, output: 30.00, label: 'GPT-4 Turbo' },
  { match: 'gpt-3.5',            input: 0.50,  output: 1.50,  label: 'GPT-3.5' },
  { match: 'o3-mini',            input: 1.10,  output: 4.40,  label: 'o3-mini' },
  { match: 'o1-mini',            input: 1.10,  output: 4.40,  label: 'o1-mini' },
  { match: 'o1',                 input: 15.00, output: 60.00, label: 'o1' },
  { match: 'deepseek-reasoner',  input: 0.55,  output: 2.19,  label: 'DeepSeek R1' },
  { match: 'deepseek-chat',      input: 0.27,  output: 1.10,  label: 'DeepSeek V3' },
  { match: 'qwen-plus',          input: 0.40,  output: 1.20,  label: '通义千问 Plus' },
  { match: 'qwen-turbo',         input: 0.10,  output: 0.30,  label: '通义千问 Turbo' },
  { match: 'glm-4-flash',        input: 0,     output: 0,     label: 'GLM-4 Flash' },
  { match: 'moonshot-v1-8k',     input: 1.20,  output: 1.20,  label: 'Moonshot 8K' },
];

export function resolvePrice(model = '') {
  const m = String(model || '').toLowerCase();
  // 长的先匹配（如 gpt-4o-mini 优先于 gpt-4o）
  const sorted = [...MODEL_PRICES].sort((a, b) => b.match.length - a.match.length);
  const hit = sorted.find(p => m === p.match || m.startsWith(p.match));
  return hit || null;
}

export function estimateCost(model, prompt = 0, completion = 0) {
  const price = resolvePrice(model);
  if (!price) return null;
  const usd = (prompt / 1e6) * price.input + (completion / 1e6) * price.output;
  return { usd, price };
}

export async function getUsageStats() {
  const { kvGet } = await import('./store.js?v=20261226124500');
  const raw = kvGet(USAGE_KEY, null);
  if (!raw || typeof raw !== 'object') {
    return { total: { prompt: 0, completion: 0, calls: 0 }, byModel: {}, updatedAt: 0 };
  }
  return {
    total: raw.total || { prompt: 0, completion: 0, calls: 0 },
    byModel: raw.byModel || {},
    updatedAt: raw.updatedAt || 0,
  };
}

// 每次请求是哪个功能花的：看调用栈里的文件名（V8 异步栈会带上 await 它的调用方）
const FEATURE_MAP = [
  [/group\/|gengine/, '群聊'], [/vector-api|semantic/, '向量记忆'], [/memory-system|memory-engine|apps\/memory/, '记忆总结'],
  [/inner-system|thought|inner/, '心声'], [/translate/, '翻译'], [/proactive|anxiety/, '主动消息'],
  [/apps\/call|voice-call|call-screen/, '通话'], [/moments|echo/, '朋友圈'], [/diary|journal|calendar/, '日记日程'],
  [/apps\/chat|chat\//, '聊天回复'], [/yyk|app-engine|apps\//, '小 App'],
];
export function featureOfStack(stack = '') {
  const s = String(stack || '').split('\n').slice(2).join('\n');
  // 取最早出现的匹配（离请求最近的调用方）
  let best = null, at = Infinity;
  for (const [re, name] of FEATURE_MAP) { const m = s.search(re); if (m >= 0 && m < at) { at = m; best = name; } }
  return best || '其它';
}
const LOG_KEY = 'tokenUsageLog';
export async function getUsageLog() {
  const { kvGet } = await import('./store.js?v=20261226124500');
  const v = kvGet(LOG_KEY, []);
  return Array.isArray(v) ? v : [];
}

// 命中缓存的输入 token：OpenAI 系 prompt_tokens_details.cached_tokens，DeepSeek prompt_cache_hit_tokens
function cachedOf(u) { return Number(u?.prompt_tokens_details?.cached_tokens || u?.prompt_cache_hit_tokens || 0) || 0; }
export async function recordUsage(model, prompt, completion, feature = '', cached = 0) {
  const { kvGet, kvSet } = await import('./store.js?v=20261226124500');
  try {
    const f = feature || featureOfStack(new Error().stack);
    const log = kvGet(LOG_KEY, []);
    const arr = Array.isArray(log) ? log : [];
    arr.unshift({ t: Date.now(), model: String(model || ''), p: prompt || 0, c: completion || 0, f, h: cached || 0 });
    await kvSet(LOG_KEY, arr.slice(0, 300));
  } catch (_) {}
  const key = String(model || 'unknown');
  const stats = await getUsageStats();
  stats.total.prompt += prompt || 0;
  stats.total.completion += completion || 0;
  stats.total.calls += 1;
  const bm = stats.byModel[key] || { prompt: 0, completion: 0, calls: 0 };
  bm.prompt += prompt || 0;
  bm.completion += completion || 0;
  bm.calls += 1;
  stats.byModel[key] = bm;
  stats.updatedAt = Date.now();
  await kvSet(USAGE_KEY, stats);
  return stats;
}

export async function clearUsageStats() {
  const { kvSet } = await import('./store.js?v=20261226124500');
  await kvSet(USAGE_KEY, { total: { prompt: 0, completion: 0, calls: 0 }, byModel: {}, updatedAt: 0 });
  await kvSet(LOG_KEY, []);
}
