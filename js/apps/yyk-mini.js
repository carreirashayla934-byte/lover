// 小 App 统一引擎（多 AI）：调酒 / 地图 / 访谈 / 共创 / 故事 / 视觉小说 / 资源 / 现实桥接 / 小红书
// 以前每个都是一张写死的示例卡 + 「我把它记下来了」兜底。现在：
// - 内容按角色分开存（characterId），看的是标题栏胶囊里选中的那个人（window.pbSystemCtx.roleId）
// - 所有生成都走 generateForApp({ roleId })：带这个角色自己的人设、核心记忆和聊天时间轴
// - 没连 API 不写假内容，直接提示
// - single：一次生成一条；chain：一条里来回接力（她一段 / TA 一段），vn 还会给选项
import { fmt, esc, toast } from './sys-common.js?v=20261223181500';
import { uid, now, put, all, del, cleanText, emit } from '../system/base.js?v=20261223181500';

const V = '20261223181500';

async function currentRole() {
  const { listRoster } = await import('../system/app-engine.js?v=' + V);
  const ppl = await listRoster();
  const id = window.pbSystemCtx?.roleId;
  return ppl.find(p => p.id === id) || ppl.find(p => p.active) || ppl[0] || null;
}
import { kvGet } from '../store.js?v=20261223181500';
function userName() { const n = kvGet('namecard', null); return (n && n.name) || '我'; }
function parseOut(raw) {
  const t = cleanText(raw || '').replace(/^```[a-z]*\s*|\s*```$/gi, '').trim();
  const m = t.match(/\{[\s\S]*\}/);
  if (m) { try { const o = JSON.parse(m[0]); return { title: cleanText(o.title || ''), body: cleanText(o.body || o.text || o.content || ''), meta: cleanText(o.meta || o.tag || ''), choices: Array.isArray(o.choices) ? o.choices.map(x => cleanText(String(x))).filter(Boolean).slice(0, 3) : [] }; } catch (_) {} }
  return { title: '', body: t, meta: '', choices: [] };
}

/**
 * cfg: { id, name, iconName, title, sub, mode: 'single'|'chain', placeholder, needInput, startLabel,
 *        start(role, input, recent) → system 提示, cont(role, item, userText) → system 提示（chain）,
 *        ops: [{ act, label, user(item) → 她这一段的文字 }], continueLabel, choices: bool }
 */
export function makeMiniApp(cfg) {
  const AID = cfg.id;
  async function items(roleId) {
    return ((await all('yykAppItems')) || []).filter(x => x.appId === AID && x.characterId === roleId)
      .sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));
  }
  async function ask(role, system, userText) {
    const { generateForApp } = await import('../system/app-engine.js?v=' + V);
    const r = await generateForApp({ roleId: role.id, system, userText: userText || '开始', expect: 'text' });
    return r?.raw || '';
  }
  async function render(root) {
    root.classList.add('app-' + AID, 'app-mini');
    let busy = false;
    async function paint() {
      const role = await currentRole();
      if (!role) { root.innerHTML = `<div class="mini-empty"><b>${esc(cfg.name)}</b><span>先在 Chats 里加一个联系人</span></div>`; return; }
      const list = await items(role.id);
      root.innerHTML = `
        <div class="mini-hero">
          <div class="mini-hero__t"><b>${esc(cfg.title)}</b><span>${esc(cfg.sub.replace(/TA/g, role.name || 'TA'))}</span></div>
          <div class="mini-in">
            <input class="mini-in__f" id="mini-in" maxlength="120" placeholder="${esc((cfg.placeholder || '').replace(/TA/g, role.name || 'TA'))}">
            <button class="mini-in__b" id="mini-go">${esc((cfg.startLabel || '让 TA 来').replace(/TA/g, role.name || 'TA'))}</button>
          </div>
        </div>
        <div class="mini-list">${list.map(card).join('') || `<div class="mini-hint">还没有内容${cfg.needInput ? '，先写一句' : ''}</div>`}</div>`;
      wire(role);
    }
    function card(x) {
      const parts = x.parts || [];
      const thread = parts.map(p => `<div class="mini-part ${p.who === 'role' ? 'is-role' : 'is-user'}"><i>${esc(p.who === 'role' ? (x.author || 'TA') : userName())}</i><p>${esc(p.text)}</p></div>`).join('');
      const last = parts[parts.length - 1];
      const choices = (cfg.choices && last?.who === 'role' && (last.choices || []).length)
        ? `<div class="mini-choices">${last.choices.map(c => `<button data-act="choice" data-id="${x.id}" data-v="${esc(c)}">${esc(c)}</button>`).join('')}</div>` : '';
      const ops = (cfg.ops || []).map(o => `<button data-act="op:${o.act}" data-id="${x.id}">${esc(o.label)}</button>`).join('');
      const cont = (cfg.mode === 'chain' || cfg.headBody) ? `<div class="mini-cont"><input maxlength="200" placeholder="${esc((cfg.continueLabel || '接一段…').replace(/TA/g, x.author || 'TA'))}"><button data-act="cont" data-id="${x.id}">发送</button></div>` : '';
      return `<article class="mini-card" data-id="${x.id}">
        <div class="mini-card__h"><b>${esc(x.title || cfg.name)}</b>${x.meta ? `<span class="mini-chip">${esc(x.meta)}</span>` : ''}</div>
        ${x.body ? `<p class="mini-card__b">${esc(x.body)}</p>` : ''}
        ${thread ? `<div class="mini-thread">${thread}</div>` : ''}
        ${choices}${cont}
        <div class="mini-card__f"><span>${esc(x.author || '')} · ${fmt(x.updatedAt || x.createdAt)}</span><div>${ops}<button data-act="del" data-id="${x.id}">删除</button></div></div>
      </article>`;
    }
    function wire(role) {
      root.querySelector('#mini-go')?.addEventListener('click', () => start(role));
      root.querySelector('#mini-in')?.addEventListener('keydown', e => { if (e.key === 'Enter') start(role); });
      root.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', () => act(role, b)));
    }
    async function start(role) {
      if (busy) return;
      const input = cleanText(root.querySelector('#mini-in')?.value || '');
      if (cfg.needInput && !input) { toast('先写一句'); return; }
      busy = true; toast(`${role.name || 'TA'} 正在想…`);
      try {
        const recent = (await items(role.id)).slice(0, 3).map(x => `${x.title}：${x.body || (x.parts || []).map(p => p.text).join(' / ')}`.slice(0, 80)).join('\n');
        const raw = await ask(role, cfg.start(role, input, recent), input || cfg.name);
        if (!raw) { toast('先在设置里连上 API'); return; }
        const o = parseOut(raw);
        const rec = { id: uid(AID), appId: AID, characterId: role.id, author: role.name || 'TA', input,
          title: (o.title || input || cfg.name).slice(0, 40), meta: o.meta.slice(0, 12), createdAt: now(), updatedAt: now() };
        if (cfg.mode === 'chain' && !cfg.headBody) { rec.body = ''; rec.parts = [...(input ? [{ who: 'user', text: input }] : []), { who: 'role', text: o.body.slice(0, 600), choices: o.choices }]; }
        else { rec.body = o.body.slice(0, 600); rec.parts = []; }
        await put('yykAppItems', rec);
        emit('yyk-app-item', { appId: AID, characterId: role.id, title: rec.title });
        try { window.pbAppThought?.(AID, rec.body || rec.parts?.slice(-1)[0]?.text || '', role.id, { kind: AID }); } catch (_) {}
      } catch (_) { toast('生成失败'); }
      finally { busy = false; }
      paint();
    }
    async function continueItem(role, item, userText) {
      if (busy) return;
      busy = true; toast(`${role.name || 'TA'} 正在接…`);
      try {
        const parts = [...(item.parts || []), ...(userText ? [{ who: 'user', text: userText }] : [])];
        const sofar = (item.body ? `${role.name}：${item.body}\n` : '') + parts.map(p => `${p.who === 'role' ? role.name : userName()}：${p.text}`).join('\n').slice(-2400);
        const raw = await ask(role, (cfg.cont || cfg.start)(role, userText, sofar, item), sofar);
        if (!raw) { toast('先在设置里连上 API'); return; }
        const o = parseOut(raw);
        parts.push({ who: 'role', text: o.body.slice(0, 600), choices: o.choices });
        await put('yykAppItems', { ...item, parts: parts.slice(-40), updatedAt: now() });
      } catch (_) { toast('生成失败'); }
      finally { busy = false; }
      paint();
    }
    async function act(role, b) {
      const a = b.dataset.act, id = b.dataset.id;
      const item = (await items(role.id)).find(x => x.id === id);
      if (!item) return;
      if (a === 'del') { await del('yykAppItems', id); paint(); return; }
      if (a === 'choice') { await continueItem(role, item, b.dataset.v); return; }
      if (a === 'cont') { const v = cleanText(b.previousElementSibling?.value || ''); if (!v) { toast('先写一句'); return; } await continueItem(role, item, v); return; }
      if (a.startsWith('op:')) {
        const op = (cfg.ops || []).find(o => 'op:' + o.act === a);
        if (!op) return;
        if (op.local) { await put('yykAppItems', { ...item, ...op.local(item), updatedAt: now() }); toast(op.toast || '好'); paint(); return; }
        await continueItem(role, item, op.user(item));
      }
    }
    await paint();
  }
  return { id: cfg.id, name: cfg.name, iconName: cfg.iconName, render };
}

const J = (shape) => `只输出 JSON：${shape}，不要别的字。`;
const ME = (r) => `你是「${r.name}」，用你自己的口吻和说话习惯，第一人称。`;

export const CONFIGS = {
  mixology: { headBody: true, id: 'mixology', name: '调酒', iconName: 'star', title: '调酒', sub: '说说现在的心情，TA 给你调一杯', mode: 'chain',
    placeholder: '今天有点累 / 想要甜一点…', startLabel: '让 TA 调一杯',
    start: (r, input) => `【调酒】${ME(r)}根据她说的心情给她调一杯酒：起一个酒名，写配方（3-4 样，带分量），再用一句话说为什么给她调这个。${J('{"title":"酒名","meta":"基酒","body":"配方 + 一句话"}')}`,
    cont: (r) => `【调酒】${ME(r)}你们在吧台边，你刚调好酒，接着她的话说一句（40 字内）。${J('{"body":"..."}')}`,
    ops: [{ act: 'sip', label: '喝一口', user: () => '（喝了一口）' }], continueLabel: '跟 TA 说…' },
  mapapp: { headBody: true, id: 'mapapp', name: '地图', iconName: 'home', title: '地图', sub: 'TA 标记的地方，和想带你去的理由', mode: 'chain',
    placeholder: '想去海边 / 附近有什么…（可不填）', startLabel: '让 TA 标一个地方',
    start: (r, input, recent) => `【地图】${ME(r)}在地图上标一个你常去或想带她去的地方（符合你的生活和人设，可以是虚构但具体的），写清楚在哪、什么样、为什么想带她去。${input ? '她说：' + input : ''}${recent ? '\n别和这些重复：\n' + recent : ''}\n${J('{"title":"地点名","meta":"类型","body":"60 字内"}')}`,
    cont: (r) => `【地图】${ME(r)}你们正一起在这个地方，接着往下说（60 字内），写看到的和你说的话。${J('{"body":"..."}')}`,
    ops: [{ act: 'go', label: '一起去', user: () => '（我们出发了）' }], continueLabel: '在那儿说点什么…' },
  interview: { id: 'interview', name: '访谈杂志', iconName: 'document', title: '访谈杂志', sub: '你来提问，TA 认真回答', mode: 'chain', needInput: true,
    placeholder: '问 TA 一个问题', startLabel: '提问',
    start: (r, input) => `【访谈杂志】${ME(r)}你在接受一本杂志的访谈，认真回答这个问题（80 字内），要有具体细节，不要客套。${J('{"title":"给这期起个标题","body":"回答"}')}`,
    cont: (r) => `【访谈杂志】${ME(r)}访谈继续，回答她最新的这个问题（80 字内）。${J('{"body":"回答"}')}`,
    continueLabel: '追问…' },
  cocreate: { id: 'cocreate', name: '共同创作', iconName: 'edit', title: '共同创作', sub: '一人一段，把一个故事写完', mode: 'chain',
    placeholder: '写开头一段，或者只给个题目', startLabel: '开始接力',
    start: (r, input) => `【共同创作】${ME(r)}你和她一人一段写故事。${input ? '她起了个头：' + input + '\n接下一段' : '你先起个头'}（100 字内，叙事，不要跳出故事说话）。${J('{"title":"故事名","body":"这一段"}')}`,
    cont: (r) => `【共同创作】${ME(r)}接着她写的往下写一段（100 字内），保持文风，留一点给她接。${J('{"body":"这一段"}')}`,
    continueLabel: '接一段…' },
  storyapp: { headBody: true, id: 'storyapp', name: '故事', iconName: 'book', title: '故事', sub: 'TA 讲给你听的故事', mode: 'chain',
    placeholder: '想听什么？（可不填）', startLabel: '讲一个',
    start: (r, input) => `【故事】${ME(r)}给她讲一个短故事（200 字内）${input ? '，关于：' + input : '，你自己挑题材'}，用你讲话的语气。${J('{"title":"题目","body":"故事"}')}`,
    cont: (r) => `【故事】${ME(r)}她听完说了话，你接着回应或往下讲（120 字内）。${J('{"body":"..."}')}`,
    ops: [{ act: 'more', label: '然后呢', user: () => '然后呢？' }], continueLabel: '跟 TA 说…' },
  vnapp: { id: 'vnapp', name: '视觉小说', iconName: 'play', title: '视觉小说', sub: '你和 TA 的剧情，每一幕你来选', mode: 'chain', choices: true,
    placeholder: '给个开场场景（可不填）', startLabel: '开始第一幕',
    start: (r, input) => `【视觉小说】${ME(r)}写一幕你和她的剧情（150 字内，叙事 + 你的台词），${input ? '场景：' + input : '场景你来定'}。最后给她 2-3 个行动选项。${J('{"title":"幕名","body":"这一幕","choices":["选项1","选项2"]}')}`,
    cont: (r) => `【视觉小说】${ME(r)}她做了选择，写下一幕（150 字内），最后再给 2-3 个选项。${J('{"body":"这一幕","choices":["选项1","选项2"]}')}`,
    continueLabel: '或者自己写她要做什么…' },
  resourcehub: { id: 'resourcehub', name: '资源集市', iconName: 'download', title: '资源集市', sub: 'TA 推荐给你的歌、书、电影、地方', mode: 'single',
    placeholder: '想要什么类型？（可不填）', startLabel: '让 TA 推荐',
    start: (r, input, recent) => `【资源集市】${ME(r)}给她推荐一样东西（歌 / 书 / 电影 / 游戏 / 店，符合你的品味），写为什么推荐给她（60 字内）。${input ? '她想要：' + input : ''}${recent ? '\n别和这些重复：\n' + recent : ''}\n${J('{"title":"名字","meta":"类型","body":"推荐理由"}')}`,
    ops: [{ act: 'fav', label: '收藏', local: (x) => ({ meta: (x.meta || '').replace(/ · 已收藏$/, '') + ' · 已收藏' }), toast: '已收藏' }] },
  realitybridge: { headBody: true, id: 'realitybridge', name: '现实桥接', iconName: 'refresh', title: '现实桥接', sub: 'TA 给你留的现实里的小任务', mode: 'chain',
    placeholder: '今天在做什么？（可不填）', startLabel: '让 TA 布置一个',
    start: (r, input) => `【现实桥接】${ME(r)}给她布置一个今天在现实里能做的小事（喝水、出门走走、早点睡之类，贴合你们的关系），说清楚做什么、为什么（50 字内）。${input ? '她说她在：' + input : ''}${J('{"title":"任务","body":"你的话"}')}`,
    cont: (r) => `【现实桥接】${ME(r)}她回来告诉你任务的情况，回应她（40 字内）。${J('{"body":"..."}')}`,
    ops: [{ act: 'done', label: '做完了', user: () => '我做完了。' }], continueLabel: '告诉 TA…' },
  xiaohongshu: { headBody: true, id: 'xiaohongshu', name: '小红书', iconName: 'heart', title: '小红书', sub: 'TA 发的笔记，你可以在下面评论', mode: 'chain',
    placeholder: '想看 TA 写什么？（可不填）', startLabel: '让 TA 发一篇',
    start: (r, input, recent) => `【小红书】${ME(r)}发一篇小红书笔记：标题、正文（120 字内，带你自己的生活细节），末尾 2-3 个话题标签。${input ? '主题：' + input : ''}${recent ? '\n别和这些重复：\n' + recent : ''}\n${J('{"title":"标题","meta":"话题","body":"正文"}')}`,
    cont: (r) => `【小红书】${ME(r)}她在你的笔记下评论了，回复她（30 字内）。${J('{"body":"..."}')}`,
    continueLabel: '评论…' },
};
