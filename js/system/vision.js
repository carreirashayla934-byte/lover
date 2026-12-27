// 识图接口（2026-12-27）：发图时先用一个能看图的模型把图片描述成文字，存进这条消息的 extra.caption。
// 这样聊天模型不管能不能看图都知道图里是什么，几十轮以后也还记得。
// 可以填多个接口，按顺序试，前一个失败自动换下一个；Key 留空就用聊天的 Key（DeepSeek 用同一个 Key 时很方便）。
// kv visionApis: [{ id, name, baseUrl, apiKey, model, on }]；kv visionDescPrompt：描述用的提示词；总开关沿用 fhVision。
import * as store from '../store.js?v=20261228050416';
import { getConfig } from '../api.js?v=20261228050416';
import { el, escapeHtml, toast } from '../ui.js?v=20261228050416';

export const PRESETS = [
  { name: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-flash', tip: 'deepseek-flash 能看图；Key 留空用聊天的' },
  { name: '硅基流动', baseUrl: 'https://api.siliconflow.cn/v1', model: '', tip: '选一个名字里带 VL 的模型' },
  { name: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', tip: '' },
  { name: '其他', baseUrl: '', model: '', tip: '任何 OpenAI 兼容、支持图片输入的接口' },
];
export const DEFAULT_PROMPT = '用中文客观描述这张图片，给看不到图的人听：主体是谁/什么、在做什么、场景和环境、画面里的文字（原样写出）、整体氛围。80 到 150 字，只描述不评价，不要开场白。';

export const getApis = () => (store.kvGet('visionApis', []) || []).filter(Boolean);
export const setApis = (list) => store.kvSet('visionApis', list);
export const enabled = () => store.kvGet('fhVision', true) && getApis().some(a => a.on !== false && a.baseUrl && a.model);
const strip = (b) => String(b || '').trim().replace(/\/+$/, '').replace(/\/chat\/completions$/, '');

function blobToDataUrl(blob) { return new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.onerror = () => r(''); fr.readAsDataURL(blob); }); }

async function callOne(api, dataUrl, prompt) {
  const key = api.apiKey || (await getConfig()).apiKey;
  if (!key) throw new Error('没有 Key');
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 45000);
  try {
    const r = await fetch(strip(api.baseUrl) + '/chat/completions', { method: 'POST', signal: ctl.signal,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify({ model: api.model, max_tokens: 1500, temperature: 0.3,
        messages: [{ role: 'user', content: [{ type: 'text', text: prompt }, { type: 'image_url', image_url: { url: dataUrl } }] }] }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j?.error?.message || ('HTTP ' + r.status));
    const txt = String(j?.choices?.[0]?.message?.content || '').trim();
    if (!txt) throw new Error('返回是空的');
    return txt.replace(/\s+/g, ' ').slice(0, 400);
  } finally { clearTimeout(t); }
}

/** 按顺序试每个开着的接口；返回 { text, by } 或抛出最后一个错误 */
export async function describe(blob, { only = null } = {}) {
  const list = only ? [only] : getApis().filter(a => a.on !== false && a.baseUrl && a.model);
  if (!list.length) throw new Error('还没填识图接口');
  const dataUrl = await blobToDataUrl(blob);
  const prompt = store.kvGet('visionDescPrompt', '') || DEFAULT_PROMPT;
  let last;
  for (const a of list) {
    try { return { text: await callOne(a, dataUrl, prompt), by: a.name || a.model }; } catch (e) { last = e; console.warn('[vision]', a.name, e?.message || e); }
  }
  throw last || new Error('识图失败');
}

// 正在描述的图片：回复前等一下，免得 TA 回话时还不知道图里是什么
const pending = new Map();   // msgId → Promise
export function captionMessage(rec, blob) {
  if (!enabled() || !rec || !blob) return null;
  const p = (async () => {
    try {
      const { text, by } = await describe(blob);
      rec.extra = { ...(rec.extra || {}), caption: text, captionBy: by };
      const cur = await store.get('messages', rec.id).catch(() => null);
      if (cur) await store.put('messages', { ...cur, extra: { ...(cur.extra || {}), caption: text, captionBy: by } });
      window.dispatchEvent(new CustomEvent('chat-message-changed', { detail: { chatId: rec.chatId } }));
    } catch (e) { toast('识图没成功：' + (e?.message || e)); }
    finally { pending.delete(rec.id); }
  })();
  pending.set(rec.id, p);
  return p;
}
export async function waitPending(ms = 20000) {
  if (!pending.size) return;
  await Promise.race([Promise.allSettled([...pending.values()]), new Promise(r => setTimeout(r, ms))]);
}

// ---------- 设置界面（总设置「图片识别」和功能中心共用） ----------
export function renderSettings(host) {
  const box = el('div', { class: 'vz' });
  host.append(box);
  const draw = () => {
    const list = getApis();
    box.innerHTML = `<h4 class="vz-h">识图接口 <span>按顺序试，失败自动换下一个</span></h4>
      ${list.length ? list.map((a, i) => `<div class="vz-item" data-i="${i}">
        <label class="vz-row"><input type="checkbox" data-on ${a.on !== false ? 'checked' : ''}><b>${escapeHtml(a.name || '接口')}</b><span>${escapeHtml(a.model || '没填模型')}</span></label>
        <input class="fh-input" data-f="baseUrl" placeholder="接口地址 https://…/v1" value="${escapeHtml(a.baseUrl || '')}" autocapitalize="off">
        <input class="fh-input" data-f="apiKey" type="password" placeholder="Key（留空 = 用聊天的 Key）" value="${escapeHtml(a.apiKey || '')}" autocapitalize="off">
        <div class="vz-line"><input class="fh-input" data-f="model" placeholder="模型名" value="${escapeHtml(a.model || '')}" autocapitalize="off" list="vz-ml-${i}"><datalist id="vz-ml-${i}"></datalist><button class="fh-btn fh-btn--ghost" data-models>拉模型</button></div>
        <div class="vz-line"><button class="fh-btn fh-btn--ghost" data-up ${i ? '' : 'disabled'}>上移</button><button class="fh-btn fh-btn--ghost" data-test>测试</button><button class="fh-btn fh-btn--ghost" data-del>删除</button></div>
        <div class="vz-out" data-out></div></div>`).join('') : '<p class="fh-hint">还没有识图接口。不填的话，图片只会原样交给聊天模型（要在聊天设置里打开「传入最近图片数」，且模型能看图）。</p>'}
      <div class="vz-add">${PRESETS.map((p, k) => `<button class="fh-btn fh-btn--ghost" data-add="${k}">＋ ${p.name}</button>`).join('')}</div>
      <label class="fh-sec" style="display:block"><h4>描述提示词</h4><textarea class="fh-input" data-prompt rows="3" placeholder="${escapeHtml(DEFAULT_PROMPT)}">${escapeHtml(store.kvGet('visionDescPrompt', '') || '')}</textarea></label>`;
    const save = (i, patch) => { const l = getApis(); l[i] = { ...l[i], ...patch }; setApis(l); };
    box.querySelectorAll('.vz-item').forEach(it => {
      const i = Number(it.dataset.i);
      it.querySelector('[data-on]').addEventListener('change', e => save(i, { on: e.target.checked }));
      it.querySelectorAll('[data-f]').forEach(inp => inp.addEventListener('change', () => save(i, { [inp.dataset.f]: inp.value.trim() })));
      it.querySelector('[data-del]').addEventListener('click', () => { const l = getApis(); l.splice(i, 1); setApis(l); draw(); });
      it.querySelector('[data-up]').addEventListener('click', () => { const l = getApis(); [l[i - 1], l[i]] = [l[i], l[i - 1]]; setApis(l); draw(); });
      it.querySelector('[data-models]').addEventListener('click', async (e) => {
        const btn = e.currentTarget, out = it.querySelector('[data-out]'); const a = getApis()[i];
        btn.textContent = '…';
        try {
          const key = a.apiKey || (await getConfig()).apiKey;
          const r = await fetch(strip(a.baseUrl) + '/models', { headers: { Authorization: 'Bearer ' + key } });
          const j = await r.json(); const ms = (j.data || []).map(m => m.id).filter(Boolean);
          const vl = ms.filter(m => /vl|vision|flash|4o|omni|gemini|glm-4v|qvq/i.test(m));
          it.querySelector('datalist').innerHTML = [...vl, ...ms.filter(m => !vl.includes(m))].map(m => `<option value="${escapeHtml(m)}">`).join('');
          out.textContent = `找到 ${ms.length} 个模型${vl.length ? '，可能能看图的：' + vl.slice(0, 6).join('、') : ''}。点模型框选择。`;
        } catch (err) { out.textContent = '没拉到：' + (err?.message || err); }
        btn.textContent = '拉模型';
      });
      it.querySelector('[data-test]').addEventListener('click', async (e) => {
        const btn = e.currentTarget, out = it.querySelector('[data-out]');
        btn.disabled = true; out.textContent = '测试中…';
        try {
          const c = document.createElement('canvas'); c.width = 240; c.height = 120; const g = c.getContext('2d');
          g.fillStyle = '#ffd84d'; g.fillRect(0, 0, 240, 120); g.fillStyle = '#e0245e'; g.beginPath(); g.arc(60, 60, 36, 0, 7); g.fill();
          g.fillStyle = '#111'; g.font = 'bold 28px sans-serif'; g.fillText('你好 123', 110, 70);
          const blob = await new Promise(r => c.toBlob(r, 'image/png'));
          const { text } = await describe(blob, { only: getApis()[i] });
          out.textContent = '通了：' + text;
        } catch (err) { out.textContent = '没通：' + (err?.message || err); }
        btn.disabled = false;
      });
    });
    box.querySelectorAll('[data-add]').forEach(b => b.addEventListener('click', () => {
      const p = PRESETS[Number(b.dataset.add)];
      setApis([...getApis(), { id: store.uid(), name: p.name, baseUrl: p.baseUrl, apiKey: '', model: p.model, on: true }]);
      if (p.tip) toast(p.tip);
      draw();
    }));
    box.querySelector('[data-prompt]').addEventListener('change', e => store.kvSet('visionDescPrompt', e.target.value.trim()));
  };
  draw();
}
