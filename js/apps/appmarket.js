// 应用市场（2026-12-26 重做，原来是空壳）
// ① 内置 App 的「获取 / 移除」：移除 = 从桌面藏起来（数据不删），随时再获取回来；
// ② 自定义 App：粘贴一段 HTML（或导入 pocket-app/1 包）就是一个小 App，在沙盒 iframe 里跑，可以放到桌面；
//    宿主只开放三件事：toast、本 App 自己的存储、调用 AI（要勾权限）。
import { escapeHtml as esc, toast, confirmDialog, icon } from '../ui.js?v=20261226034500';
import * as store from '../store.js?v=20261226034500';
import { appIcon58 } from '../app-icons-58.js?v=20261226034500';

export const id = 'appmarket';
export const name = '应用市场';
export const iconName = 'grid';

const V = '20261226034500';
const HIDDEN = 'hiddenApps';
export const CORE = new Set(['chat', 'settings', 'appmarket', 'beautify', 'reminder', 'journal']);
const CATS = [
  ['陪伴', ['chat', 'call', 'letters', 'persona', 'namecard', 'memory', 'worldbook', 'presence', 'phoneinspect', 'outbox']],
  ['生活', ['calendar', 'reminder', 'notes', 'journal', 'album', 'music', 'wallet', 'shop', 'mapapp', 'stickywall', 'reading']],
  ['玩法', ['blackmarket', 'drawing', 'cocreate', 'storyapp', 'vnapp', 'gamehall', 'mixology', 'interview', 'xiaohongshu']],
  ['系统', ['settings', 'beautify', 'appmarket', 'plugins', 'screenfx', 'resourcehub', 'realitybridge']],
];
const DESC = {
  chat: '和每个角色单聊、群聊、回声', call: '语音和视频通话、通话记录', letters: '慢慢送到的信，TA 读完会回', persona: '角色的人设卡',
  namecard: '你自己的名片', memory: '角色记住的事', worldbook: '世界观和设定条目', presence: '线下见面模式', phoneinspect: '翻看 TA 的手机',
  outbox: '发件箱和推送', calendar: '你和 TA 的日程', reminder: '提醒事项', notes: '备忘录', journal: '手记，自动总结聊天',
  album: '相册', music: '一起听歌', wallet: '零钱、亲属卡、账单', shop: '购物和外卖', mapapp: '地图和足迹', stickywall: '便签墙',
  reading: '一起读书', blackmarket: '小剧场，和 TA 演一出戏', drawing: '共同画板', cocreate: '一起写东西', storyapp: '故事',
  vnapp: '视觉小说', gamehall: '游戏大厅', mixology: '调酒', interview: '采访 TA', xiaohongshu: '种草笔记',
  settings: '接口、通知、数据', beautify: '壁纸、图标、玻璃、动效', appmarket: '获取 App、做自己的 App', plugins: '聊天插件',
  screenfx: '全屏特效规则', resourcehub: '资源库', realitybridge: '现实联动',
};
const SAMPLE = `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{margin:0;font-family:-apple-system,sans-serif;background:#f2f3f5;color:#111;display:grid;place-items:center;min-height:100vh}
.c{background:#fff;border-radius:28px;padding:28px 24px;width:78%;text-align:center}h1{font-size:20px;margin:0 0 6px}p{color:#6b6b70;font-size:14px;line-height:1.6;min-height:44px}
button{height:46px;padding:0 26px;border:0;border-radius:23px;background:#111;color:#fff;font-size:15px}</style>
<div class="c"><h1>今日运势签</h1><p id="t">点一下，抽一支今天的签</p><button id="b">抽签</button></div>
<script>
const t=document.getElementById('t');
document.getElementById('b').onclick=async()=>{t.textContent='……';
  const r=await host.ai('用你自己的口吻给我抽一支今天的签：一句签文 + 一句你想对我说的话，40 字以内');
  t.textContent=r||'接口没配好，抽不了';host.set('last',t.textContent);};
host.get('last').then(v=>{if(v)t.textContent=v;});
</script>`;

export const hiddenList = () => store.kvGet(HIDDEN, []) || [];
const setHidden = (arr) => { store.kvSet(HIDDEN, arr); window.dispatchEvent(new CustomEvent('desktop-apps-changed')); };

export async function render(root, ctx = {}) {
  root.classList.add('app-market');
  const bar = root.parentElement?.querySelector('.appbar'); if (bar) bar.style.display = 'none';
  const { APPS } = await import('../registry.js?v=' + V);
  const C = await import('../system/custom-app.js?v=' + V);
  let tab = 'all';
  const ico = (aid) => { const a = APPS.find(x => x.id === aid); let sv = appIcon58(aid) || ''; if (!sv) { try { sv = icon(a?.iconName || aid) || ''; } catch (_) {} } return `<i class="am-ic">${sv || esc(String(a?.name || '?').slice(0, 1))}</i>`; };

  async function home() {
    const hid = new Set(hiddenList());
    const customs = await C.listCustomApps();
    const known = new Set(CATS.flatMap(c => c[1]));
    const extra = APPS.filter(a => !known.has(a.id)).map(a => a.id);
    const cats = extra.length ? [...CATS, ['其他', extra]] : CATS;
    const row = (aid) => {
      const a = APPS.find(x => x.id === aid); if (!a) return '';
      const on = !hid.has(aid);
      const btn = CORE.has(aid) ? '<span class="am-get ghost">常驻</span>'
        : on ? `<button class="am-get" data-open="${aid}">打开</button>` : `<button class="am-get dark" data-get="${aid}">获取</button>`;
      return `<div class="am-row" ${on && !CORE.has(aid) ? `data-long="${aid}"` : ''}>${ico(aid)}<span class="am-m"><b>${esc(a.name)}</b><small>${esc(DESC[aid] || '')}</small></span>${btn}</div>`;
    };
    const hiddenCount = APPS.filter(a => hid.has(a.id)).length;
    root.innerHTML = `<div class="am-home">
      <header class="am-top"><div><h1>应用市场</h1><small>App Store · ${APPS.length - hiddenCount} 个在桌面</small></div>
        <span class="am-topr"><button class="am-ib" data-a="desk" aria-label="回到桌面"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 11 12 4l8 7M6.5 9.5V20h11V9.5"/></svg></button></span></header>
      <section class="am-hero"><small>做你自己的 App</small><b>一段 HTML 就是一个小 App</b><p>在沙盒里运行，可以存东西、可以调用你配好的 AI，还能放到桌面上。</p>
        <span class="am-hero__btns"><button data-a="new">新建</button><button data-a="import">导入包</button></span></section>
      <div class="am-seg">${[['all', '全部'], ['mine', '我的 App' + (customs.length ? ' ' + customs.length : '')], ['hidden', '已移除' + (hiddenCount ? ' ' + hiddenCount : '')]].map(([k, t]) => `<button class="${tab === k ? 'on' : ''}" data-tab="${k}">${t}</button>`).join('')}</div>
      ${tab === 'mine' ? (customs.length ? `<div class="am-card">${customs.map(a => `<div class="am-row">${ico('plugins')}<span class="am-m"><b>${esc(a.name)}</b><small>${esc(a.desc || (a.permissions || []).map(p => C.PERMISSION_LABELS[p]).filter(Boolean).join(' · '))}</small></span><button class="am-get" data-more="${a.id}">···</button><button class="am-get dark" data-run="${a.id}">打开</button></div>`).join('')}</div>` : '<div class="am-empty">还没有自己的 App。点上面「新建」，有一个示例可以直接用。</div>')
      : tab === 'hidden' ? (hiddenCount ? `<div class="am-card">${APPS.filter(a => hid.has(a.id)).map(a => row(a.id)).join('')}</div>` : '<div class="am-empty">没有移除过的 App。在「全部」里长按一个 App 可以把它从桌面移除，数据不会删。</div>')
      : cats.map(([t, ids]) => `<div class="am-h"><b>${t}</b></div><div class="am-card">${ids.map(row).join('')}</div>`).join('') + '<p class="am-tip">长按一个 App 可以把它从桌面移除，数据不会删，随时在这里获取回来。</p>'}
    </div>`;
    root.querySelector('[data-a="desk"]').onclick = () => ctx.goHome?.();
    root.querySelector('[data-a="new"]').onclick = () => edit();
    root.querySelector('[data-a="import"]').onclick = importPkg;
    root.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { tab = b.dataset.tab; home(); });
    root.querySelectorAll('[data-open]').forEach(b => b.onclick = () => ctx.openApp ? ctx.openApp(b.dataset.open) : import('../router.js?v=' + V).then(r => r.openApp(b.dataset.open, ctx)));
    root.querySelectorAll('[data-get]').forEach(b => b.onclick = () => { setHidden(hiddenList().filter(x => x !== b.dataset.get)); toast('已放回桌面', 1800, 'success'); home(); });
    root.querySelectorAll('[data-run]').forEach(b => b.onclick = () => run(b.dataset.run));
    root.querySelectorAll('[data-more]').forEach(b => b.onclick = () => more(b.dataset.more));
    root.querySelectorAll('[data-long]').forEach(r => {
      let t = 0;
      const start = () => { t = setTimeout(async () => {
        const aid = r.dataset.long, a = APPS.find(x => x.id === aid);
        if (!await confirmDialog({ title: `从桌面移除「${a?.name}」？`, body: '只是不在桌面显示，里面的数据都还在。随时可以在应用市场获取回来。', confirmText: '移除', danger: true })) return;
        setHidden([...new Set([...hiddenList(), aid])]); home();
      }, 550); };
      const stop = () => clearTimeout(t);
      r.addEventListener('touchstart', start, { passive: true }); r.addEventListener('touchend', stop); r.addEventListener('touchmove', stop, { passive: true });
      r.addEventListener('mousedown', start); r.addEventListener('mouseup', stop); r.addEventListener('mouseleave', stop);
      r.addEventListener('contextmenu', (e) => e.preventDefault());
    });
  }

  // ---------- 新建 / 编辑 ----------
  async function edit(appId = '') {
    const cur = appId ? (await C.listCustomApps()).find(x => x.id === appId) : null;
    let perms = new Set(cur?.permissions || ['storage', 'ai']);
    root.innerHTML = `<div class="am-edit">
      <header class="am-nav"><button class="am-ib" data-a="back"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg></button><div><b>${cur ? '编辑 App' : '新建 App'}</b><small>pocket-app/1</small></div><span class="am-ib ghost"></span></header>
      <div class="am-card pad"><label class="am-f"><span>名字</span><input data-f="name" maxlength="12" value="${esc(cur?.name || '')}" placeholder="比如：今日运势签"></label>
        <label class="am-f"><span>一句话介绍</span><input data-f="desc" maxlength="30" value="${esc(cur?.desc || '')}" placeholder="可不填"></label>
        <div class="am-f"><span>权限</span><div class="am-chips">${['storage', 'ai'].map(p => `<button class="${perms.has(p) ? 'on' : ''}" data-perm="${p}">${C.PERMISSION_LABELS[p]}</button>`).join('')}</div></div></div>
      <div class="am-card pad"><div class="am-f"><span>HTML</span>${cur ? '' : '<button class="am-mini" data-a="sample">填入示例</button>'}</div>
        <textarea class="am-code" data-f="html" spellcheck="false" placeholder="&lt;div&gt;Hello&lt;/div&gt;">${esc(cur?.html || cur?.entry || '')}</textarea>
        <p class="am-tip">脚本里可以用：host.toast(文字)、host.get(键) / host.set(键, 值)（本 App 自己的存储）、host.ai(提示)（用当前角色和你的接口回一段话）、host.close()。</p></div>
      <button class="am-go" data-a="save">保存</button>
    </div>`;
    const f = (k) => root.querySelector(`[data-f="${k}"]`);
    root.querySelector('[data-a="back"]').onclick = () => { tab = 'mine'; home(); };
    root.querySelector('[data-a="sample"]')?.addEventListener('click', () => { f('html').value = SAMPLE; if (!f('name').value) f('name').value = '今日运势签'; });
    root.querySelectorAll('[data-perm]').forEach(b => b.onclick = () => { const p = b.dataset.perm; perms.has(p) ? perms.delete(p) : perms.add(p); b.classList.toggle('on', perms.has(p)); });
    root.querySelector('[data-a="save"]').onclick = async () => {
      const nm = f('name').value.trim(), html = f('html').value;
      if (!nm) return toast('给它起个名字');
      if (html.trim().length < 5) return toast('HTML 还是空的');
      if (cur) await store.put('customApps', { ...cur, name: nm, desc: f('desc').value.trim(), html, permissions: [...perms], updatedAt: Date.now() });
      else await C.registerCustomApp({ name: nm, desc: f('desc').value.trim(), html, permissions: [...perms] });
      window.dispatchEvent(new CustomEvent('desktop-apps-changed'));
      toast('保存好了', 1800, 'success'); tab = 'mine'; home();
    };
  }

  async function more(aid) {
    const a = (await C.listCustomApps()).find(x => x.id === aid); if (!a) return;
    const onDesk = !!a.onDesk;
    const r = await confirmDialog({ title: a.name, body: onDesk ? '已经在桌面上。' : '可以把它放到桌面，像别的 App 一样打开。', confirmText: onDesk ? '从桌面拿掉' : '放到桌面', cancelText: '关闭', extraText: '编辑 / 导出 / 删除' });
    if (r === true) { await store.put('customApps', { ...a, onDesk: !onDesk, updatedAt: Date.now() }); window.dispatchEvent(new CustomEvent('desktop-apps-changed')); toast(onDesk ? '已从桌面拿掉' : '已放到桌面', 1800, 'success'); home(); }
    else if (r === 'extra') {
      const r2 = await confirmDialog({ title: a.name, body: '编辑代码，导出成包发给别人，或者删掉。', confirmText: '编辑', cancelText: '删除', extraText: '导出包' });
      if (r2 === true) edit(aid);
      else if (r2 === 'extra') {
        const blob = new Blob([JSON.stringify(C.packageCustomApp({ name: a.name, desc: a.desc, html: a.html, permissions: a.permissions, version: a.version }), null, 2)], { type: 'application/json' });
        const u = URL.createObjectURL(blob); const el = document.createElement('a'); el.href = u; el.download = a.name + '.pocket-app.json'; document.body.append(el); el.click(); el.remove(); setTimeout(() => URL.revokeObjectURL(u), 3000);
      } else if (r2 === false && await confirmDialog({ title: `删除「${a.name}」？`, body: '它存的数据也一起删掉。', confirmText: '删除', danger: true })) {
        await store.del('customApps', aid); window.dispatchEvent(new CustomEvent('desktop-apps-changed')); home();
      }
    }
  }

  function importPkg() {
    const input = document.createElement('input'); input.type = 'file'; input.accept = '.json,application/json'; input.style.display = 'none';
    document.body.append(input);
    input.onchange = async () => {
      const file = input.files?.[0]; input.remove(); if (!file) return;
      const r = await C.installPackage(await file.text());
      toast(r.ok ? '装好了：' + r.app.name : '这个文件不是 App 包', 2200, r.ok ? 'success' : ''); tab = 'mine'; home();
    };
    input.click();
  }

  function run(aid) { openCustomApp(aid, root); }

  home();
  window.addEventListener('desktop-apps-changed', function onCh() { if (!root.isConnected) return window.removeEventListener('desktop-apps-changed', onCh); });
}

// ---------- 运行：沙盒 iframe + postMessage 宿主接口 ----------
export async function openCustomApp(aid, host, onClose = null) {
  const C = await import('../system/custom-app.js?v=' + V);
  const a = (await C.listCustomApps()).find(x => x.id === aid); if (!a) return toast('这个 App 不见了');
  const bridge = `<script>(()=>{let n=0;const w={};addEventListener('message',e=>{const d=e.data||{};if(d.__pa&&w[d.id]){w[d.id](d.v);delete w[d.id];}});
const call=(op,a,b)=>new Promise(r=>{const id=++n;w[id]=r;parent.postMessage({__pa:1,id,op,a,b},'*');});
window.host={toast:t=>call('toast',String(t)),get:k=>call('get',String(k)),set:(k,v)=>call('set',String(k),v),ai:p=>call('ai',String(p)),close:()=>call('close')};})();<\/script>`;
  const layer = document.createElement('div'); layer.className = 'am-run';
  layer.innerHTML = `<header><button aria-label="关闭"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg></button><b>${esc(a.name)}</b><span></span></header><iframe sandbox="allow-scripts allow-forms allow-modals"></iframe>`;
  const frame = layer.querySelector('iframe');
  const html = String(a.html || a.entry || '');
  frame.srcdoc = /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, m => m + bridge) : bridge + html;
  const perms = new Set(a.permissions || []);
  const ns = 'customApp:' + a.id;
  const close = () => { removeEventListener('message', onMsg); layer.classList.add('out'); setTimeout(() => layer.remove(), 260); onClose?.(); };
  async function onMsg(e) {
    if (e.source !== frame.contentWindow) return;
    const d = e.data || {}; if (!d.__pa) return;
    let v = null;
    if (d.op === 'toast') toast(String(d.a).slice(0, 60));
    else if (d.op === 'get') v = perms.has('storage') ? ((store.kvGet(ns, {}) || {})[d.a] ?? null) : null;
    else if (d.op === 'set' && perms.has('storage')) { const o = { ...(store.kvGet(ns, {}) || {}) }; o[d.a] = d.b; store.kvSet(ns, o); v = true; }
    else if (d.op === 'ai') {
      if (!perms.has('ai')) v = '';
      else { try { const { generateForApp } = await import('../system/app-engine.js?v=' + V); v = (await generateForApp({ system: '只输出要说的话本身，不要解释，不要 JSON。', userText: String(d.a).slice(0, 1000), expect: 'text' })).raw || ''; } catch (_) { v = ''; } }
    }
    else if (d.op === 'close') close();
    frame.contentWindow?.postMessage({ __pa: 1, id: d.id, v }, '*');
  }
  addEventListener('message', onMsg);
  layer.querySelector('header button').onclick = close;
  (host?.closest?.('.window') || document.getElementById('screen') || document.body).append(layer);
  requestAnimationFrame(() => layer.classList.add('in'));
}

/** 放到桌面的自定义 App：包成和内置 App 一样的对象，桌面点开就是它的沙盒页 */
export function deskEntry(a) {
  return { id: a.id, name: a.name, iconName: 'grid', custom: true,
    render(root, ctx) { const bar = root.parentElement?.querySelector('.appbar'); if (bar) bar.style.display = 'none'; root.classList.add('app-market'); openCustomApp(a.id, root, () => ctx?.goHome?.()); } };
}
