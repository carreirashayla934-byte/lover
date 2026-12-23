// 向量记忆接口（单开）：独立于主聊天模型的 Embedding API。
// 配置存 kv，键名用 vec* 前缀，和主模型 apiKey/baseUrl/model 完全隔离。
// 走 OpenAI 兼容 /v1/embeddings；只在接口真实返回 usage 时计入 token 统计。

import { kvGet, kvSet, kvAll } from './store.js?v=20261223181500';

export const VEC_DEFAULTS = {
  vecBaseUrl: 'https://api.openai.com/v1',
  vecApiKey: '',
  vecModel: 'text-embedding-3-small',
  vecDim: 0,          // 0 = 用模型默认维度；>0 则传 dimensions（部分端点支持）
  vecOn: false,       // 是否启用向量语义检索
};

export async function getVecConfig() {
  const all = await kvAll();
  const out = { ...VEC_DEFAULTS };
  for (const k of Object.keys(VEC_DEFAULTS)) if (k in all) out[k] = all[k];
  return out;
}

export async function setVecConfig(patch) {
  for (const [k, v] of Object.entries(patch)) {
    if (k in VEC_DEFAULTS) await kvSet(k, v);
  }
}

export function vecReady(cfg) {
  return Boolean(cfg.vecApiKey && cfg.vecBaseUrl && cfg.vecModel);
}

// 拼 embeddings 端点：兼容 baseUrl 带 /v1 或不带
function embedEndpoint(baseUrl) {
  const b = String(baseUrl || '').replace(/\/+$/, '');
  return /\/embeddings$/.test(b) ? b : `${b.replace(/\/v1$/, '')}/v1/embeddings`;
}

function embedPayload(cfg, input) {
  const p = { model: cfg.vecModel, input };
  const dim = Number(cfg.vecDim);
  if (dim > 0) p.dimensions = dim;
  return p;
}

/**
 * 批量取文本向量。texts: string[]（或单条 string）。返回 number[][]（与输入顺序一致）。
 */
export async function embedTexts(texts, signal) {
  const cfg = await getVecConfig();
  if (!vecReady(cfg)) throw new Error('请先在「设置 → 向量记忆接口」填好地址、Key 和模型');
  const arr = Array.isArray(texts) ? texts : [texts];
  if (!arr.length) return [];
  let res;
  try {
    res = await fetch(embedEndpoint(cfg.vecBaseUrl), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${cfg.vecApiKey}` },
      body: JSON.stringify(embedPayload(cfg, arr)),
      signal,
    });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new Error('向量接口连接失败：请检查网络与地址');
  }
  if (!res.ok) {
    let detail = '';
    try { detail = (await res.text()).slice(0, 200); } catch (_) {}
    throw new Error(`向量接口返回 ${res.status}${detail ? '：' + detail : ''}`);
  }
  const data = await res.json();
  const rows = Array.isArray(data?.data) ? [...data.data] : [];
  rows.sort((a, b) => (a?.index ?? 0) - (b?.index ?? 0));
  const vecs = rows.map(r => Array.isArray(r?.embedding) ? r.embedding : null);
  // 用量统计：embedding 只有 prompt tokens
  const u = data?.usage;
  if (u && u.prompt_tokens) {
    try {
      const { recordUsage } = await import('./api.js?v=20261223181500');
      await recordUsage(`embed:${cfg.vecModel}`, u.prompt_tokens || 0, 0);
    } catch (_) {}
  }
  return vecs;
}

export async function embedOne(text, signal) {
  const v = await embedTexts([text], signal);
  return v[0] || null;
}

// 余弦相似度
export function cosineSim(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || !a.length || a.length !== b.length) return 0;
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) {
    const x = Number(a[i]) || 0, y = Number(b[i]) || 0;
    dot += x * y; na += x * x; nb += y * y;
  }
  if (!na || !nb) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

// 最小可用测试：取一条极短文本的向量，返回维度信息
export async function testVector() {
  const t0 = Date.now();
  const vec = await embedOne('向量记忆连接测试');
  if (!vec || !vec.length) throw new Error('接口未返回向量，请检查模型是否为 Embedding 模型');
  return { dim: vec.length, ms: Date.now() - t0 };
}
