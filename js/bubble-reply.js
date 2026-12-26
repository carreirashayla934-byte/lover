// AI 气泡分段回复逻辑（独立模块，纯 JS，无 CSS 依赖）
// -----------------------------------------------------------------------------
// 收到 AI 回复后：本地正则清洗 → 按 "///" 拆分 → 逐条带延迟渲染为独立气泡。
// 动画全部用 Web Animations API（element.animate），不需要额外 CSS 文件。
// 数据全部走 store.js（项目铁律）；正则默认读现有 regexes 仓库（字段与 regexRules 兼容），
// 也支持调用方直接注入 regexRules 数组。
//
// 典型用法：
//   import { sendBubbleReply, WORLD_SEGMENT_RULE } from './bubble-reply.js?v=20261226201403';
//   await sendBubbleReply({
//     messages,            // 发给模型的完整上下文 [{role, content}]（含系统/世界书/人设）
//     scroller: document.querySelector('.chat-wrap'),  // 可滚动的消息容器
//     userBubble: lastUserBubbleNode,                  // 可选：刚插入的用户气泡，用于挂 loading
//     regexRules: [{id, pattern, replacement, enabled}],// 可选：覆盖默认正则来源
//     signal: abortCtrl.signal,                        // 可选：中断
//   });
// -----------------------------------------------------------------------------

import * as store from './store.js?v=20261226201403';

/**
 * 世界书指令：告诉 AI 用 /// 把回复拆成多条短句。
 * 把这段文本作为一条「蓝灯常驻」世界书条目注入即可（或直接拼进 system prompt）。
 */
export const WORLD_SEGMENT_RULE = `从此刻起，你的每一次回复都必须严格遵守以下规则：
1. 像真人发微信一样，把想说的话拆分成 2-7 条短句
2. 每一条短句必须单独占一行，并在行首加上 ///
3. 每条短句的字数控制在 30 字以下，口语化
4. 示例格式：
///你现在在干嘛呢？
///怎么半天不回我消息。`;

// Mio 风格分段指令：由 AI 自己决定分几条（不再本地按标点强行拆）。
// 只保留本项目具备的字段（thought / messages / reply），不引入站点没有的能力。
export const MIO_SEGMENT_RULE = `【输出格式最高优先级】无论上文任何关于「只输出消息本身 / 一次一到两句 / 不要写心理活动」的指令，最终回复都必须是下面这个严格 JSON；messages 数组里的每一条才是真正发出去的消息，内心活动只写进 thought 字段、不要写进 messages。在保持角色人设和自然对话的前提下，请一次性输出严格 JSON，不要 Markdown 代码块，格式为 {"thought":"角色此刻未说出口的内心想法（必填，不能为空）","messages":["第一条独立聊天消息","第二条独立聊天消息"],"reply":"兼容字段"}。messages 是角色按真实聊天节奏连续发送的消息数组：结合语境，适合分开发的内容就拆成 2-5 条短消息，每条只放一个自然聊天气泡；不要把几句话用换行或一大段塞进同一个气泡。只有确实一句就能说清时才只输出一条。不要机械地每次都拆成多条。reply 可作为 messages 的兼容备用字段。thought 是必填字段：每一次回复都必须写，不能省略、不能留空；写一两句简短的内心活动，要和这次的回复对得上。`;

/**
 * 全局唯一的「气泡文本 → 单行数组」规范口径。
 * 任何进入气泡的文本（实时回复、历史记录、主动来信、mock、用户输入、翻译灰字）
 * 都必须先过这里：/// 或任意换行（含单换行）都视为分条意图，行首 /// 标记剥掉。
 * 保证「一条气泡永远只有一行」，当轮渲染与刷新后历史、任何入口都一致。
 */
export function splitBubbleLines(text) {
  return String(text ?? '')
    // 模型违约时常见的三种「假换行」：只写 \r、Unicode 行分隔符、
    // 或把转义写成字面的反斜杠+n（JSON 里 \\n 解析后仍是两字符）。
    // 之前只认 \n，这些都会整段塞进一个气泡（pre-wrap 下显示成多行大泡），
    // 而刷新/重进按历史展开又变成多条 —— 同一次回复两种表现。这里一次收全。
    .replace(/\\n/g, '\n')
    .split(/\/{3}|[\r\n\u2028\u2029\u000b\u000c]+/)
    .map(s => s.replace(/^\s*\/\/\/\s*/, '').trim())
    .filter(Boolean);
}

// Mio parseAI 的容错解析（去掉站点没有的禁词/表情包过滤）：
// 去代码块 → 整段 JSON → 截首尾花括号 → 从半截 JSON 捞 messages/thought → 纯文本兜底。
export function parseAIReply(raw) {
  const src = String(raw || '');
  const t = src.replace(/^\s*```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '').trim();
  let data = null;
  const tryParse = (s) => { try { return JSON.parse(s); } catch (_) { return null; } };
  data = tryParse(t);
  if (!data || typeof data !== 'object') {
    const a = t.indexOf('{'), b = t.lastIndexOf('}');
    if (a >= 0 && b > a) data = tryParse(t.slice(a, b + 1));
  }
  let salvaged = null;
  if (!data || typeof data !== 'object') {
    const m = t.match(/"messages"\s*:\s*\[([\s\S]*?)(\]|$)/);
    if (m && !/\{/.test(m[1])) {
      const arr = [...m[1].matchAll(/"((?:[^"\\]|\\.)*)"/g)].map(x => {
        try { return JSON.parse('"' + x[1] + '"'); } catch (_) { return x[1]; }
      }).filter(Boolean);
      if (arr.length) {
        const th = t.match(/"thought"\s*:\s*"((?:[^"\\]|\\.)*)"/);
        salvaged = { messages: arr, thought: th ? th[1] : '' };
      }
    }
    data = salvaged || { reply: src, thought: '' };
  }

  let replies = [];
  if (Array.isArray(data.messages)) {
    for (const x of data.messages) {
      const isO = x && typeof x === 'object';
      const tx = String(isO ? (x.text || x.content || x.reply || '') : (x || '')).trim();
      if (!tx) continue;
      // 模型有时把几句话用换行塞进同一个数组元素：换行是显式的分条意图。
      replies.push(...splitBubbleLines(tx));
    }
  }
  if (!replies.length) {
    const out = String(data.reply || src).trim();
    // 纯文本兜底（模型没按 JSON 输出）：单换行也按行拆，不再只认空行。
    // 否则「嗯\n发了\n然后呢」会被渲染成一个三行大气泡，刷新后却又变成三条。
    replies = splitBubbleLines(out);
    // 仍是整段一行时，长段按标点/空格贪心合并拆句，不能塞成一个大气泡。
    // 只在违约路径生效，主链路仍由 AI 在 messages 里自己决定分几条。
    if (replies.length === 1) {
      const punct = out.match(/[^。！？!?]+[。！？!?]?/g) || [];
      if (out.length > 60 || punct.length >= 3) {
        let units = punct.length >= 3 ? punct : out.split(/[,，、;；]+/);
        // 微信口语常无句末标点、只用空格断句（如「乖宝 姐姐其实一直没告诉你 …」）
        if (units.length < 2) units = out.split(/\s+/);
        units = units.map(x => x.trim()).filter(Boolean);
        if (units.length >= 2) {
          const grouped = [];
          let cur = '';
          for (const u of units) {
            if (cur && (cur.length + u.length + 1 > 28)) { grouped.push(cur); cur = u; }
            else cur = cur ? cur + ' ' + u : u;
          }
          if (cur) grouped.push(cur);
          // 最多 5 条，超出的并回最后一条，避免机械拆太碎
          if (grouped.length > 5) grouped.splice(4, grouped.length - 4, grouped.slice(4).join(' '));
          if (grouped.length >= 2) replies = grouped;
        }
      }
    }
    if (!replies.length) replies = [out];
  }
  // 出口兜底：无论走了哪条解析分支，保证每条都是单行、无 /// 标记
  replies = replies.flatMap(splitBubbleLines);
  return { messages: replies, thought: String(data.thought || '').trim() };
}

// 默认时序（毫秒）。调用方可通过 options.timing 覆盖，便于测试或调节手感。
const DEFAULT_TIMING = {
  typingMin: 1000, typingMax: 3000,   // 生成前的「正在输入」打字气泡时长
  delayMin: 600,  delayMax: 1500,     // 每条气泡之间的随机延迟（真人口吻节奏）
  thinkMin: 2000, thinkMax: 3000,     // 超过 3 条时随机穿插的「思考停顿」
  animMs: 300,                        // 滑入淡入动画时长
  thinkAfter: 3,                      // 从第几条之后考虑插入思考停顿
  thinkChance: 0.45,                  // 插入思考停顿的概率
};

const rand = (min, max) => min + Math.random() * (max - min);
const sleep = (ms, signal) => new Promise(resolve => {
  if (signal?.aborted) return resolve();
  const t = setTimeout(resolve, ms);
  if (signal) signal.addEventListener('abort', () => { clearTimeout(t); resolve(); }, { once: true });
});

// ---------- 1. 读取配置（走 store.kv，与设置页约定一致） ----------
export function resolveConfig(override = {}) {
  const g = (k, d) => (override[k] !== undefined ? override[k] : (store.kvGet ? store.kvGet(k, d) : d));
  return {
    baseUrl: g('baseUrl', 'https://api.openai.com/v1'),
    apiKey: g('apiKey', ''),
    model: g('model', 'gpt-4o-mini'),
    temperature: g('temperature', 0.7),
  };
}

function endpoint(baseUrl) {
  const b = String(baseUrl || '').replace(/\/+$/, '');
  return /\/chat\/completions$/.test(b) ? b : `${b.replace(/\/v1$/, '')}/v1/chat/completions`;
}

// ---------- 2. 正则后处理（本地，按顺序执行启用规则） ----------
// 兼容两种形状：
//   用户规格 regexRules: [{id, pattern, replacement, enabled}]
//   项目现有 regexes:   {id, groupId, name, pattern, flags, replacement, enabled, scope, createdAt}
// providedRules 为数组时按数组顺序执行；否则从 store 读 regexes 并按 createdAt 排序。
export async function cleanRegex(text, providedRules = null) {
  if (typeof text !== 'string' || !text) return text;
  let rules = providedRules;
  if (!Array.isArray(rules)) {
    try {
      rules = await store.getAll('regexes');
      rules = [...rules].sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    } catch (_) { rules = []; }
  }
  let out = text;
  for (const r of rules) {
    if (!r || r.enabled === false || !r.pattern) continue;
    try {
      const re = new RegExp(r.pattern, r.flags || 'g');
      out = out.replace(re, r.replacement ?? '');
    } catch (_) { /* 无效正则跳过，不影响主流程 */ }
  }
  return out;
}

// ---------- 3. 拆分为多条短句 ----------
// 优先级：① 有 /// 就按 /// 拆（AI 遵守分段指令时）；② 否则按换行拆；
// ③ 否则按中文句末标点智能拆句。真实模型常常不输出 ///（换模型/端点、指令被忽略），
// 若只认 /// 就会整段发一条——所以必须兜底，保证「像真人发微信一条条弹」始终生效。
// 单条时返回长度为 1 的数组（调用方无需特判）。
export function splitSegments(text) {
  // ①② 与全局规范共用同一口径：/// 或任意换行（含单换行）一律先拆成单行数组。
  const lines = splitBubbleLines(text);
  if (lines.length > 1) return lines;
  const src = lines[0] || '';
  if (!src) return [];

  // ③ 中文句末标点智能拆句：把「。！？~」等当成句界，短句合并、过长不硬切。
  //    只在整段较长时才拆，避免把一两句日常对话切得过碎。
  const pieces = src.split(/(?<=[。！？!?～~；;])/).map(s => s.trim()).filter(Boolean);
  if (pieces.length > 1) {
    // 句末标点天然是句子边界，逐句成条；仅把极短碎片（<2字）并入前一条，避免「嗯。」。
    const merged = [];
    for (const piece of pieces) {
      const bare = piece.replace(/[。！？!?～~；;，,]/g, '');
      if (bare.length < 2 && merged.length) merged[merged.length - 1] += piece;
      else merged.push(piece);
    }
    if (merged.length > 1) return merged;
  }

  // ④ 还没有句末标点，但有中文逗号：按逗号拆（长汇报型回复常见）。同样合并短片段。
  if (/[，,]/.test(src)) {
    const pieces = src.split(/(?<=[，,])/).map(s => s.trim()).filter(Boolean);
    const merged = [];
    let buf = '';
    for (const piece of pieces) {
      buf += piece;
      if (buf.replace(/[，,]/g, '').length >= 10) { merged.push(buf); buf = ''; }
    }
    if (buf.trim()) merged.push(buf);
    if (merged.length > 1) return merged;
  }

  // ⑤ 实在拆不动（完全无标点的连写）：原样单条返回，不硬切以免破坏语义
  return [src];
}

// ---------- 4. DOM / 动画工具（纯 JS） ----------
function baseBubbleStyle() {
  // 对方气泡：浅灰底黑字、左对齐。调用方可通过 options.bubbleClass 追加自己的样式类。
  return 'max-width:78%;padding:9px 13px;border-radius:18px;background:var(--bubble-other,#ececec);'
       + 'color:var(--bubble-other-ink,#1a1a1a);font-size:15px;line-height:1.45;'
       + 'word-break:break-word;box-shadow:0 1px 2px rgba(0,0,0,.05);align-self:flex-start;';
}

function makeBubble(text, opts) {
  const node = document.createElement('div');
  node.className = opts.bubbleClass || 'br-bubble br-bubble--other';
  node.textContent = text;
  node.setAttribute('style', baseBubbleStyle() + (opts.bubbleStyle || ''));
  return node;
}

function animateIn(node, ms) {
  if (typeof node.animate === 'function') {
    node.animate(
      [{ transform: 'translateY(20px)', opacity: 0 }, { transform: 'translateY(0)', opacity: 1 }],
      { duration: ms, easing: 'ease-out', fill: 'both' },
    );
  }
}

// 打字气泡：三个圆点跳动。返回 { node, stop }。
function makeTyping(opts) {
  const node = document.createElement('div');
  node.className = 'br-typing';
  node.setAttribute('style', 'display:flex;gap:4px;align-items:center;padding:10px 14px;'
    + 'border-radius:18px;background:var(--bubble-other,#ececec);align-self:flex-start;width:max-content;');
  const dots = [0, 1, 2].map(() => {
    const d = document.createElement('i');
    d.style.cssText = 'width:6px;height:6px;border-radius:50%;background:#8e8e93;display:block;';
    node.append(d);
    return d;
  });
  const anims = dots.map((d, i) => d.animate
    ? d.animate(
        [{ opacity: .35, transform: 'translateY(0)' }, { opacity: 1, transform: 'translateY(-4px)' }, { opacity: .35, transform: 'translateY(0)' }],
        { duration: 900, iterations: Infinity, delay: i * 150 },
      )
    : null);
  return { node, stop: () => anims.forEach(a => a && a.cancel()) };
}

// loading 转圈：挂在用户消息节点右侧。
function setLoading(userBubble, on) {
  if (!userBubble) return;
  let spin = userBubble.querySelector(':scope > .br-loading');
  if (on) {
    if (spin) return;
    spin = document.createElement('span');
    spin.className = 'br-loading';
    spin.textContent = '◌';
    spin.style.cssText = 'display:inline-block;margin-left:8px;font-size:16px;opacity:.7;';
    userBubble.append(spin);
    if (spin.animate) spin.animate([{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }],
      { duration: 800, iterations: Infinity, easing: 'linear' });
  } else if (spin) {
    spin.remove();
  }
}

// 距底部 <= 100px 才自动 smooth 滚动；用户正在上翻历史（>100px）时不强行拉回。
function maybeScroll(scroller, smooth = true) {
  if (!scroller) return;
  const dist = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
  if (dist <= 100) {
    try { scroller.scrollTo({ top: scroller.scrollHeight, behavior: smooth ? 'smooth' : 'auto' }); }
    catch (_) { scroller.scrollTop = scroller.scrollHeight; }
  }
}

// ---------- 5. 编排：逐条显示 ----------
// segments: 已清洗、已拆分的数组；返回被渲染出的气泡节点数组。
export async function playSegments(segments, { scroller, container, timing, signal, onSegment, bubbleClass, bubbleStyle } = {}) {
  const t = { ...DEFAULT_TIMING, ...(timing || {}) };
  const list = Array.isArray(segments) ? segments : [segments];
  const nodes = [];
  let thinkUsed = false;

  for (let i = 0; i < list.length; i++) {
    if (signal?.aborted) break;

    // 超过 3 条时，随机穿插一次 2-3s 的「思考停顿」（再次出现打字气泡）
    if (i >= t.thinkAfter && !thinkUsed && Math.random() < t.thinkChance) {
      thinkUsed = true;
      const pause = makeTyping();
      container.append(pause.node);
      maybeScroll(scroller);
      await sleep(rand(t.thinkMin, t.thinkMax), signal);
      pause.stop();
      pause.node.remove();
      if (signal?.aborted) break;
    }

    if (i > 0) await sleep(rand(t.delayMin, t.delayMax), signal);
    if (signal?.aborted) break;

    const node = makeBubble(list[i], { bubbleClass, bubbleStyle });
    container.append(node);
    animateIn(node, t.animMs);
    nodes.push(node);
    maybeScroll(scroller);
    onSegment?.(node, i);
  }
  return nodes;
}

// ---------- 6. 主流程：请求 → 清洗 → 拆分 → 播放 ----------
// 失败时在用户气泡旁显示「回复失败，点击重试」，点击即重试。
export async function sendBubbleReply(options = {}) {
  const {
    messages = [],
    container,
    scroller = container,
    userBubble = null,
    regexRules = null,
    config: cfgOverride = {},
    timing = {},
    signal = null,
    maxRetries = 2,
    onStatus = () => {},
    onDone = () => {},
  } = options;

  if (!container) throw new Error('sendBubbleReply 需要 container 参数');

  let attempts = 0;
  const fail = (msg) => {
    setLoading(userBubble, false);
    onStatus('error', msg);
    let btn = container.querySelector(':scope > .br-retry');
    if (!btn) {
      btn = document.createElement('button');
      btn.className = 'br-retry';
      btn.type = 'button';
      btn.style.cssText = 'align-self:flex-start;border:0;background:none;color:#d33;font-size:13px;padding:6px 0;cursor:pointer;';
      container.append(btn);
    }
    btn.textContent = '回复失败，点击重试';
    btn.onclick = () => { btn.remove(); sendBubbleReply(options); };
  };

  while (attempts <= maxRetries) {
    attempts++;
    onStatus('sending');
    setLoading(userBubble, true);
    try {
      const cfg = resolveConfig(cfgOverride);
      if (!cfg.apiKey || !cfg.baseUrl || !cfg.model) throw new Error('请先在设置里配置 API 地址 / Key / 模型');

      const res = await fetch(endpoint(cfg.baseUrl), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.apiKey}` },
        body: JSON.stringify({
          model: cfg.model,
          messages,
          temperature: Number(cfg.temperature),
          stream: false,
        }),
        signal,
      });
      if (!res.ok) throw new Error(`API ${res.status}`);
      const data = await res.json();
      const raw = data?.choices?.[0]?.message?.content || '';
      if (!raw) throw new Error('回复为空');

      onStatus('generating');
      setLoading(userBubble, false);

      // 生成前的「正在输入」打字气泡（1-3s）
      const t = { ...DEFAULT_TIMING, ...(timing || {}) };
      const typing = makeTyping();
      container.append(typing.node);
      maybeScroll(scroller);
      await sleep(rand(t.typingMin, t.typingMax), signal);
      typing.stop();
      typing.node.remove();
      if (signal?.aborted) return [];

      // 正则清洗 → 拆分 → 逐条播放（首条立即，后续随机延迟）
      const cleaned = await cleanRegex(raw, regexRules);
      const segments = splitSegments(cleaned);
      onStatus('playing');
      const nodes = await playSegments(segments, { scroller, container, timing, signal, ...options });
      onStatus('done');
      onDone?.(nodes, segments);
      return nodes;
    } catch (err) {
      if (signal?.aborted) return [];
      if (attempts > maxRetries) {
        fail(err?.message || '网络错误');
        return [];
      }
      await sleep(400, signal); // 短暂退避后自动重试
    }
  }
  return [];
}

// 便捷：把世界书指令拼进 system prompt（若不想走世界书 App）
export function withSegmentRule(systemPrompt = '') {
  return `${systemPrompt || ''}\n\n${WORLD_SEGMENT_RULE}`.trim();
}
