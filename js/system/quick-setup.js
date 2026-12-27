// 首次引导：三步把聊天接口配好（2026-12-26）。
// ① 选服务商（只预填地址，模型从接口的 /models 实时拉，不写死）② 填 Key、选模型、发一句「你好」测通 ③ 去建第一个角色。
// 第一次解锁、接口还没配好时自动弹一次（kv quickSetupShown）；聊天页「还没配置 API」提示里也能打开。
import * as store from '../store.js?v=20261227165922';
import { getConfig, chatReady } from '../api.js?v=20261227165922';
import { el, escapeHtml, toast } from '../ui.js?v=20261227165922';

const VENDORS = [
  { id: 'deepseek', name: 'DeepSeek', base: 'https://api.deepseek.com/v1', tip: '国内直连，便宜，中文好' },
  { id: 'siliconflow', name: '硅基流动', base: 'https://api.siliconflow.cn/v1', tip: '国内直连，模型多' },
  { id: 'openai', name: 'OpenAI', base: 'https://api.openai.com/v1', tip: '需要能访问 OpenAI' },
  { id: 'custom', name: '其他 / 中转', base: '', tip: '任何 OpenAI 兼容的地址' },
];
const strip = (b) => String(b || '').trim().replace(/\/+$/, '').replace(/\/chat\/completions$/, '');
const withV1 = (b) => /\/v\d+$/.test(strip(b)) ? strip(b) : strip(b) + '/v1';

async function listModels(base, key) {
  const r = await fetch(withV1(base) + '/models', { headers: { Authorization: 'Bearer ' + key } });
  if (!r.ok) throw new Error(r.status === 401 ? 'Key 不对' : '拉模型列表失败（' + r.status + '）');
  const j = await r.json();
  return (j.data || j.models || []).map(m => m.id || m.name).filter(Boolean).sort();
}
async function ping(base, key, model) {
  const r = await fetch(withV1(base) + '/chat/completions', { method: 'POST', headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, messages: [{ role: 'user', content: '你好，用一句话回我' }], max_tokens: 40 }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j?.error?.message || ('HTTP ' + r.status));
  return String(j?.choices?.[0]?.message?.content || '').trim();
}

export function openQuickSetup(ctx) {
  const host = document.getElementById('screen') || document.body;
  host.querySelector('.qs-mask')?.remove();
  const mask = el('div', { class: 'qs-mask' });
  const card = el('div', { class: 'qs-card' });
  mask.append(card); host.append(mask);
  window.pbMotion?.depthOpen?.();
  let shut = false;
  const close = () => { if (shut) return; shut = true; window.pbMotion?.depthClose?.(); mask.classList.add('is-out'); setTimeout(() => mask.remove(), 260); };
  let vendor = VENDORS[0], key = '', base = vendor.base, model = '';

  const step1 = () => {
    card.innerHTML = `<div class="qs-step">1 / 3</div><div class="qs-h">先接上聊天用的 AI</div>
      <div class="qs-sub">小手机里的角色靠你自己的模型接口说话。选一家：</div>
      <div class="qs-list">${VENDORS.map(v => `<button class="qs-opt${v.id === vendor.id ? ' on' : ''}" data-v="${v.id}"><b>${v.name}</b><span>${v.tip}</span></button>`).join('')}</div>
      <div class="qs-btns"><button class="qs-ghost" data-x>以后再说</button><button class="qs-primary" data-next>下一步</button></div>`;
    card.querySelectorAll('[data-v]').forEach(b => b.addEventListener('click', () => { vendor = VENDORS.find(v => v.id === b.dataset.v); base = vendor.base || base; step1(); }));
    card.querySelector('[data-x]').addEventListener('click', close);
    card.querySelector('[data-next]').addEventListener('click', step2);
  };
  const step2 = () => {
    card.innerHTML = `<div class="qs-step">2 / 3</div><div class="qs-h">填 Key，选模型</div>
      <div class="qs-sub">Key 在 ${escapeHtml(vendor.name)} 官网的控制台里创建，只存在这台设备上。</div>
      <input class="qs-input" data-base placeholder="接口地址，例如 https://…/v1" value="${escapeHtml(base)}" autocapitalize="off" ${vendor.id === 'custom' ? '' : 'hidden'}>
      <input class="qs-input" data-key type="password" placeholder="API Key（sk-…）" value="${escapeHtml(key)}" autocapitalize="off">
      <button class="qs-ghost qs-wide" data-load>拉取模型列表</button>
      <select class="qs-input" data-model hidden></select>
      <div class="qs-out" data-out></div>
      <div class="qs-btns"><button class="qs-ghost" data-back>上一步</button><button class="qs-primary" data-test disabled>测试并保存</button></div>`;
    const $ = (s) => card.querySelector(s);
    const out = $('[data-out]'), sel = $('[data-model]'), test = $('[data-test]');
    $('[data-back]').addEventListener('click', step1);
    $('[data-load]').addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      key = $('[data-key]').value.trim(); base = $('[data-base]').value.trim() || base;
      if (!key || !base) { toast('先填 Key' + (vendor.id === 'custom' ? '和地址' : '')); return; }
      btn.textContent = '拉取中…';
      try {
        const ms = await listModels(base, key);
        if (!ms.length) throw new Error('这个接口没返回模型');
        const pref = ms.find(m => /deepseek-chat|deepseek-v|qwen.*instruct|gpt-4o-mini|gpt-4\.1-mini/i.test(m)) || ms[0];
        sel.innerHTML = ms.map(m => `<option${m === pref ? ' selected' : ''}>${escapeHtml(m)}</option>`).join('');
        sel.hidden = false; test.disabled = false; out.textContent = `找到 ${ms.length} 个模型`;
        btn.textContent = '重新拉取';
      } catch (err) { out.textContent = '没拉到：' + (err.message || err) + '。也可以直接手填模型名。'; btn.textContent = '拉取模型列表';
        sel.outerHTML = '<input class="qs-input" data-model placeholder="模型名">'; test.disabled = false; }
    });
    test.addEventListener('click', async () => {
      key = $('[data-key]').value.trim(); base = $('[data-base]').value.trim() || base; model = String(card.querySelector('[data-model]').value || '').trim();
      if (!model) { toast('选一个模型'); return; }
      test.disabled = true; test.textContent = '测试中…';
      try {
        const said = await ping(base, key, model);
        await store.kvSet('baseUrl', withV1(base)); await store.kvSet('apiKey', key); await store.kvSet('model', model);
        try { window.dispatchEvent(new CustomEvent('api-config-changed')); } catch (_) {}
        step3(said);
      } catch (err) { out.textContent = '没通：' + (err.message || err); test.disabled = false; test.textContent = '测试并保存'; }
    });
  };
  const step3 = (said) => {
    card.innerHTML = `<div class="qs-step">3 / 3</div><div class="qs-h">接好了</div>
      <div class="qs-sub">模型回了你一句：</div><div class="qs-said">${escapeHtml(said || '（空）')}</div>
      <div class="qs-sub">下一步去「人设卡」建你的第一个角色，再在讯息里加 TA 为联系人。</div>
      <div class="qs-btns"><button class="qs-ghost" data-x>先逛逛</button><button class="qs-primary" data-go>去建角色</button></div>`;
    card.querySelector('[data-x]').addEventListener('click', close);
    card.querySelector('[data-go]').addEventListener('click', () => { close(); ctx?.openApp?.('persona'); });
  };
  step1();
}

/** 第一次解锁后、接口没配好就自动弹一次 */
export async function maybeAutoOpen(ctx) {
  if (store.kvGet('quickSetupShown', false)) return;
  if (chatReady(await getConfig())) { store.kvSet('quickSetupShown', true); return; }
  const ls = document.getElementById('lockscreen');
  const wait = () => new Promise(res => { const t = setInterval(() => { if (!ls || ls.classList.contains('is-unlocked') || ls.style.display === 'none') { clearInterval(t); res(); } }, 500); });
  await wait();
  setTimeout(() => { store.kvSet('quickSetupShown', true); openQuickSetup(ctx); }, 900);
}
