// 自定义小组件（2026-12-26）：在 美化 › 自定义小组件 里自己写 HTML / CSS / JS，放到桌面小组件页。
// 存 kv customWidgets: [{ id, name, size: 'small'|'wide'|'big', html, css, js, updatedAt }]
// 运行：沙盒 iframe（sandbox="allow-scripts"，不同源，碰不到小手机的数据和 API Key）。
// 小组件里能读 window.PHONE = { userName, roleName, roleAvatar, together, now }，每分钟刷新时重建。
import * as store from '../store.js?v=20261226201729';

const KEY = 'customWidgets';
export const SIZES = [['small', '半行（方块）'], ['wide', '整行（扁）'], ['big', '整行（大）']];
export const list = () => (store.kvGet(KEY, []) || []).filter(x => x && x.id);
export const get = (id) => list().find(x => x.id === id) || null;
export async function save(w) {
  const all = list(); const i = all.findIndex(x => x.id === w.id);
  const rec = { ...w, updatedAt: Date.now() };
  if (i >= 0) all[i] = rec; else all.push(rec);
  await store.kvSet(KEY, all);
  window.dispatchEvent(new CustomEvent('desk-widgets-changed'));
  return rec;
}
export async function remove(id) {
  await store.kvSet(KEY, list().filter(x => x.id !== id));
  // 桌面上用到它的也一起拿掉
  const c = store.kvGet('deskWidgets', {}) || {};
  if (Array.isArray(c.items)) await store.kvSet('deskWidgets', { ...c, items: c.items.filter(x => !(x.type === 'custom' && x.cid === id)) });
  window.dispatchEvent(new CustomEvent('desk-widgets-changed'));
}

// 小组件自己存的东西（沙盒里没有真的 localStorage，用这个代替）：kv cwData { [id]: {k: v} }
export const dataOf = (id) => ((store.kvGet('cwData', {}) || {})[id]) || {};
if (!window.__cwMsg) {
  window.__cwMsg = true;
  window.addEventListener('message', (e) => {
    const d = e.data; if (!d || typeof d.cwSave !== 'string' || d.cwSave === 'preview' || !get(d.cwSave)) return;
    const all = store.kvGet('cwData', {}) || {};
    const json = JSON.stringify(d.data || {}); if (json.length > 50000) return;   // 每个小组件最多存 50KB
    all[d.cwSave] = JSON.parse(json); store.kvSet('cwData', all);
  });
}

export const EXAMPLE = {
  name: '想你计数',
  size: 'small',
  html: `<div class="box">
  <small>今天想了</small>
  <b id="n">0</b>
  <span id="who"></span>
</div>`,
  css: `.box{height:100%;display:flex;flex-direction:column;justify-content:center;align-items:center;gap:4px;background:#fff;border-radius:26px;color:#111}
small{font-size:12px;color:#8a8a90}
b{font-size:44px;font-weight:800;letter-spacing:-1px}
span{font-size:12px;background:#111;color:#fff;border-radius:99px;padding:3px 10px}`,
  js: `// window.PHONE 里有 userName / roleName / together（在一起第几天）
const k = 'miss-' + new Date().toDateString();
let n = Number(localStorage.getItem(k) || 0);
const show = () => { document.getElementById('n').textContent = n; };
document.getElementById('who').textContent = '想 ' + (PHONE.roleName || 'TA');
document.body.onclick = () => { n++; try { localStorage.setItem(k, n); } catch (e) {} show(); };
show();`,
};

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
/** iframe 的 srcdoc */
export function srcdoc(w, phone = {}) {
  const js = String(w.js || '').replace(/<\/script/gi, '<\\/script');
  const data = JSON.stringify(phone).replace(/</g, '\\u003c');
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>html,body{margin:0;height:100%;overflow:hidden;background:transparent;font-family:-apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif;-webkit-tap-highlight-color:transparent;-webkit-user-select:none;user-select:none}*{box-sizing:border-box}${String(w.css || '').replace(/<\/style/gi, '')}</style></head>
<body>${w.html || ''}<script>window.PHONE=${data};
(function(){var id=${JSON.stringify(String(w.id || 'preview'))},mem=${JSON.stringify(dataOf(w.id)).replace(/</g, '\\u003c')};
var shim={getItem:function(k){k=String(k);return Object.prototype.hasOwnProperty.call(mem,k)?mem[k]:null},setItem:function(k,v){mem[String(k)]=String(v);parent.postMessage({cwSave:id,data:mem},'*')},removeItem:function(k){delete mem[String(k)];parent.postMessage({cwSave:id,data:mem},'*')},clear:function(){mem={};parent.postMessage({cwSave:id,data:mem},'*')},key:function(i){return Object.keys(mem)[i]||null},get length(){return Object.keys(mem).length}};
try{Object.defineProperty(window,'localStorage',{value:shim,configurable:true})}catch(e){}window.store=shim;})();<\/script><script>try{${js}}catch(e){document.body.insertAdjacentHTML('beforeend','<pre style="position:absolute;inset:auto 6px 6px;font:10px/1.3 monospace;color:#d6453d;white-space:pre-wrap;margin:0">'+String(e.message||e).replace(/</g,'&lt;')+'</pre>')}<\/script></body></html>`;
}
export function frameHtml(w, phone) {
  return `<iframe class="cw-frame" sandbox="allow-scripts" referrerpolicy="no-referrer" loading="lazy" title="${esc(w.name || '自定义小组件')}" srcdoc="${esc(srcdoc(w, phone))}"></iframe>`;
}

// ---------- 美化 App 里的区块 ----------
const X = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>';
export function mountSection(box, { toast } = {}) {
  const say = (t) => { try { toast ? toast(t) : 0; } catch (_) {} };
  const paint = () => {
    const ws = list();
    box.innerHTML = `${ws.length ? `<div class="cw-list">${ws.map(w => `<button class="cw-item" data-edit="${esc(w.id)}"><b>${esc(w.name || '未命名')}</b><small>${esc((SIZES.find(s => s[0] === w.size) || SIZES[0])[1])}</small></button>`).join('')}</div>`
      : '<p class="cw-empty">自己写一段 HTML、CSS、JS，做成小组件放到桌面小组件页。</p>'}
      <div class="cw-acts"><button class="btn btn-dark" type="button" data-new>新建</button><button class="btn btn-light" type="button" data-imp>导入</button></div>`;
  };
  paint();
  box.addEventListener('click', (e) => {
    const t = e.target;
    if (t.closest('[data-new]')) return openEditor({ id: 'cw' + Date.now().toString(36), ...EXAMPLE, name: '' }, true);
    if (t.closest('[data-imp]')) return openImport();
    const ed = t.closest('[data-edit]'); if (ed) { const w = get(ed.dataset.edit); if (w) openEditor(w, false); }
  });
  window.addEventListener('desk-widgets-changed', () => { if (box.isConnected) paint(); });

  function overlay(html) {
    const host = box.closest('.window') || document.body;
    const m = document.createElement('div'); m.className = 'cw-mask';
    m.innerHTML = `<div class="cw-sheet" role="dialog"><button class="cw-x" data-x aria-label="关闭">${X}</button>${html}</div>`;
    host.append(m); requestAnimationFrame(() => m.classList.add('is-in'));
    const close = () => { m.classList.remove('is-in'); setTimeout(() => m.remove(), 220); };
    m.addEventListener('click', (e) => { if (e.target === m || e.target.closest('[data-x]')) close(); });
    return { m, close };
  }
  function openEditor(w, isNew) {
    const { m, close } = overlay(`<h3>${isNew ? '新建小组件' : '编辑小组件'}</h3>
      <label class="cw-f"><span>名字</span><input data-f="name" maxlength="16" placeholder="比如：想你计数" value="${esc(w.name)}"></label>
      <div class="cw-f"><span>尺寸</span><div class="cw-pills">${SIZES.map(([k, l]) => `<button type="button" class="cw-p${w.size === k ? ' is-on' : ''}" data-size="${k}">${l}</button>`).join('')}</div></div>
      <label class="cw-f"><span>HTML</span><textarea data-f="html" rows="5" spellcheck="false" autocapitalize="off">${esc(w.html)}</textarea></label>
      <label class="cw-f"><span>CSS</span><textarea data-f="css" rows="5" spellcheck="false" autocapitalize="off">${esc(w.css)}</textarea></label>
      <label class="cw-f"><span>JS</span><textarea data-f="js" rows="5" spellcheck="false" autocapitalize="off">${esc(w.js)}</textarea><small>能用 window.PHONE：userName、roleName、roleAvatar、together（在一起第几天）、now。在沙盒里运行，读不到聊天记录和 API Key；要存东西用 localStorage（或 store），每个小组件最多 50KB。</small></label>
      <div class="cw-f"><span>预览</span><div class="cw-prev cw-prev--${esc(w.size)}" data-prev></div></div>
      <div class="cw-row"><button type="button" class="cw-btn" data-run>刷新预览</button><button type="button" class="cw-btn" data-exp>复制分享码</button>${isNew ? '' : '<button type="button" class="cw-btn cw-btn--del" data-del>删除</button>'}</div>
      <button type="button" class="cw-save" data-save>保存</button>`);
    const cur = { ...w };
    const read = () => { m.querySelectorAll('[data-f]').forEach(i => { cur[i.dataset.f] = i.value; }); return cur; };
    const run = () => { read(); const p = m.querySelector('[data-prev]'); p.className = 'cw-prev cw-prev--' + cur.size; p.innerHTML = frameHtml(cur, { userName: '我', roleName: 'TA', together: 100, now: Date.now() }); };
    run();
    m.addEventListener('click', async (e) => {
      const t = e.target;
      const sz = t.closest('[data-size]'); if (sz) { cur.size = sz.dataset.size; m.querySelectorAll('[data-size]').forEach(b => b.classList.toggle('is-on', b === sz)); return run(); }
      if (t.closest('[data-run]')) return run();
      if (t.closest('[data-exp]')) { read(); const code = JSON.stringify({ kind: 'pocket-widget/1', name: cur.name, size: cur.size, html: cur.html, css: cur.css, js: cur.js }); try { await navigator.clipboard.writeText(code); say('分享码已复制'); } catch (_) { prompt('复制这段分享码', code); } return; }
      if (t.closest('[data-del]')) { if (confirm('删除这个小组件？桌面上的也会一起拿掉。')) { await remove(cur.id); close(); say('已删除'); } return; }
      if (t.closest('[data-save]')) { read(); if (!cur.name.trim()) cur.name = '我的小组件'; await save(cur); close(); say('已保存，去桌面小组件页「添加」'); }
    });
  }
  function openImport() {
    const { m, close } = overlay(`<h3>导入小组件</h3><label class="cw-f"><span>粘贴分享码</span><textarea data-code rows="6" spellcheck="false" autocapitalize="off" placeholder='{"kind":"pocket-widget/1",...}'></textarea></label><button type="button" class="cw-save" data-ok>导入</button>`);
    m.querySelector('[data-ok]').onclick = async () => {
      try {
        const o = JSON.parse(m.querySelector('[data-code]').value.trim());
        if (o.kind !== 'pocket-widget/1') throw new Error('kind');
        await save({ id: 'cw' + Date.now().toString(36), name: String(o.name || '导入的小组件').slice(0, 16), size: SIZES.some(s => s[0] === o.size) ? o.size : 'small', html: String(o.html || ''), css: String(o.css || ''), js: String(o.js || '') });
        close(); say('已导入');
      } catch (_) { say('分享码不对'); }
    };
  }
}
