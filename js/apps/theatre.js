// 小剧场（2026-12-24，用户发的小红书视频「和予珀宁演剧场剧」为参考，替换原黑市剧场）
// 剧本库 → 剧本详情（选角色 / 场景 / 氛围甜↔虐 / 篇幅）→ 拉幕 → 夜色舞台（飘雪、打字机、分支选择）→ 结局卷轴。
// 多 AI：主角从 Chats 里的角色挑，生成带这个角色的人设和记忆（generateForApp roleId）。没配接口不编内容。
import { escapeHtml as esc, toast } from '../ui.js?v=20261225175000';
import { uid, now, put, all } from '../system/base.js?v=20261225175000';

export const id = 'blackmarket';
export const name = '小剧场';
export const iconName = 'mask';

const V = '20261225175000';
const GENRES = ['全部', '校园', '雪夜', '民国', '末日', '重逢', '都市'];
const SCRIPTS = [
  { id: 'sn', genre: '雪夜', title: '雪夜', en: 'Snow Night', acts: 8, tone: '甜虐', place: '街角 · 雪夜便利店', time: '23:40 · 初雪', weather: 'snow', npc: '阿雪', npcRole: '店员 · NPC',
    blurb: '初雪的夜里，街角的便利店只剩最后一把伞。{c}说他在等一个人——你推门进来，雪落了一肩。', line: 'the snow never stopped that night.' },
  { id: 'desk', genre: '校园', title: '同桌的你', en: 'Deskmate', acts: 6, tone: '青涩', place: '高三 · 靠窗第四排', time: '17:20 · 放学后', weather: 'dust', npc: '班主任', npcRole: '路人 · NPC',
    blurb: '换座位那天，{c}成了你的同桌。课本中间那条线，谁都没先越过去。', line: 'the chalk line between us.' },
  { id: 'sh', genre: '民国', title: '沪上旧梦', en: 'Shanghai, 1937', acts: 8, tone: '年代', place: '霞飞路 · 百乐门后台', time: '21:00 · 冬夜', weather: 'dust', npc: '老板娘', npcRole: '百乐门 · NPC',
    blurb: '一九三七年的上海，{c}是你在后台遇见的人。外面的歌还在唱，城就要变了。', line: 'one more song before the city falls.' },
  { id: 'radio', genre: '末日', title: '最后的电台', en: 'Last Station', acts: 5, tone: '生存', place: '废城 · 七号电台', time: '04:10 · 停电第九天', weather: 'ash', npc: '老周', npcRole: '幸存者 · NPC',
    blurb: '整座城只剩一个还在发声的电台。你调到那个频段时，{c}正好在说你的名字。', line: 'is anyone still out there?' },
  { id: 'again', genre: '重逢', title: '重逢在机场', en: 'Arrivals', acts: 7, tone: '破镜', place: '国际到达 · B 出口', time: '06:30 · 晨', weather: 'dust', npc: '地勤', npcRole: '路人 · NPC',
    blurb: '分开的第三年，你在到达口举着接别人的牌子，{c}从人群里走出来。', line: 'three years, one gate.' },
  { id: 'rain', genre: '都市', title: '末班车', en: 'Last Train', acts: 6, tone: '暧昧', place: '地铁 2 号线 · 末班车', time: '23:58 · 雨', weather: 'rain', npc: '列车员', npcRole: '路人 · NPC',
    blurb: '末班车只剩你们两个人。{c}的伞在滴水，到站广播一直没有响。', line: 'the last stop never came.' },
];
const MOODS = ['甜', '微甜', '平衡', '微虐', '虐'];
const LENS = [['短篇', 2, '约 1,200 字 · 2 个分支'], ['中篇', 3, '约 2,400 字 · 3 个分支'], ['长篇', 5, '约 4,000 字 · 5 个分支']];

// 自己画的粉笔线稿封面：幕布 + 两个小人（不用外部图）
function cover(dark, seed = 0) {
  const ink = dark ? '#f4f4f6' : '#1a1a1d', bg = dark ? '#121214' : '#f4f4f6';
  const dx = (seed % 3) * 6;
  return `<svg class="th-cov" viewBox="0 0 240 130" preserveAspectRatio="xMidYMid slice"><rect width="240" height="130" fill="${bg}"/>
    <g stroke="${ink}" stroke-width="1.6" fill="none" stroke-linecap="round" opacity=".9">
      <path d="M8 8c18 6 38 6 56 0M176 8c18 6 38 6 56 0" opacity=".5"/>
      ${Array.from({ length: 7 }, (_, i) => `<path d="M${10 + i * 7} 10v112" opacity=".22"/><path d="M${174 + i * 7} 10v112" opacity=".22"/>`).join('')}
      <circle cx="${92 + dx}" cy="74" r="20"/><path d="M${84 + dx} 70q4 3 8 0M${98 + dx} 70q4 3 8 0"/><path d="M${88 + dx} 82q6 4 12 0"/>
      <ellipse cx="${92 + dx}" cy="49" rx="11" ry="3.5" opacity=".7"/>
      <path d="M${130 + dx} 92c-4-22 2-38 18-40 14-2 22 12 18 30"/><path d="M${140 + dx} 54c-4-16 0-26 6-26s6 14 2 24M${156 + dx} 54c2-16 8-24 13-22s0 15-6 24"/>
      <path d="M${142 + dx} 70q4 3 8 0M${154 + dx} 70q4 3 8 0"/>
      <path d="M58 36c6-8 14-8 18 0" opacity=".8"/><path d="M178 34c3-6 9-6 11 0s-6 10-6 10-8-4-5-10z" opacity=".8"/>
    </g><text x="40" y="34" font-family="Georgia,serif" font-style="italic" font-size="15" fill="${ink}" opacity=".85">With you</text></svg>`;
}
const CURTAIN = '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M4 4h16v2.4H4z"/><path d="M5 7.6h5.2v12.4H8.4c0-4-1-7.6-3.4-10.4zM13.8 7.6H19v2C16.6 12.4 15.6 16 15.6 20h-1.8z"/></svg>';
const X = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>';
const BACK = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>';
const PLUS = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>';
const PLAY = '<svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor"><path d="M7 5v14l12-7z"/></svg>';
const PAUSE = '<svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/></svg>';
const CAM = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3.5" y="7" width="17" height="12" rx="3"/><circle cx="12" cy="13" r="3.2"/><path d="M9 7l1.4-2h3.2L15 7"/></svg>';
const HEART = '<svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor"><path d="M12 20s-7.5-4.6-7.5-10A4.2 4.2 0 0 1 12 7.6 4.2 4.2 0 0 1 19.5 10C19.5 15.4 12 20 12 20z"/></svg>';
const avHtml = (src, nm, cls = 'th-av') => src ? `<i class="${cls}" style="background-image:url('${esc(src)}')"></i>` : `<i class="${cls}">${esc(String(nm || '?').slice(0, 1))}</i>`;

export async function render(root, ctx = {}) {
  root.classList.add('app-theatre');
  const win = root.closest('.window');
  win?.classList.add('win-theatre');
  const bar = root.parentElement?.querySelector('.appbar'); if (bar) bar.style.display = 'none';

  const store = await import('../store.js?v=' + V);
  const { listRoster } = await import('../system/app-engine.js?v=' + V);
  let roster = [];
  const me = () => store.kvGet('namecard', {}) || {};
  let genre = '全部';

  async function sessions() { return ((await all('blackMarketScenes')) || []).filter(s => s.v === 2).sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt)); }
  const endings = () => store.kvGet('thEndings', []) || [];

  // ---------- 剧本库 ----------
  async function home() {
    roster = await listRoster();
    const ss = await sessions();
    const last = ss.find(s => s.status === 'active') || null;
    const hero = last ? SCRIPTS.find(x => x.id === last.scriptId) || SCRIPTS[0] : SCRIPTS[0];
    const heroRole = last ? roster.find(r => r.id === last.roleId) : roster[0];
    const list = SCRIPTS.filter(s => genre === '全部' || s.genre === genre);
    const ends = endings();
    root.innerHTML = `<div class="th-home">
      <header class="th-top"><div><h1>小剧场</h1><small>Theatre · 今晚上演</small></div>
        <span class="th-topr"><button class="th-ib" data-a="desk" aria-label="回到桌面"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 11 12 4l8 7M6.5 9.5V20h11V9.5"/></svg></button><button class="th-ib dark" data-a="ends" aria-label="我的结局">${CURTAIN}</button></span></header>
      <button class="th-hero" data-open="${hero.id}">
        <div class="th-hero__art">${cover(true, 1)}<span class="th-hero__tag">ACT ${last ? (last.round || 0) + 1 : 'I'} · ${esc(hero.time.split(' ')[0])}</span><span class="th-hero__live"><s></s>今晚上演</span></div>
        <div class="th-hero__t"><b>${esc(hero.title)} · 第 ${last ? (last.round || 0) + 1 : 1} 幕</b><small>${hero.acts} 幕 · ${esc(hero.tone)}</small></div>
        <em class="th-serif">${esc(hero.line)}</em>
        <div class="th-hero__f"><span class="th-hero__avs">${avHtml(me().avatar, me().name || '你')}${avHtml(heroRole?.avatar, heroRole?.name)}</span>
          <small>你 · ${esc(heroRole?.name || '还没有角色')} · ${esc(hero.npc)}<br>${last ? '上次看到 ' + esc(hero.place.split('·').pop().trim()) : '新剧本'}</small>
          ${last ? '<span class="th-cont" data-cont>继续观看<i>' + PLAY + '</i></span>' : ''}</div>
      </button>
      <div class="th-pills">${GENRES.map(g => `<button class="th-pill${g === genre ? ' on' : ''}" data-g="${g}">${g}</button>`).join('')}</div>
      <div class="th-sec"><b>剧本</b><small>Scripts</small><em>全部 ${SCRIPTS.length}</em></div>
      <div class="th-grid m-stagger">${list.map((s, i) => `<button class="th-card${i % 3 === 1 ? ' dark' : ''}" data-open="${s.id}" style="--i:${i}">
          <div class="th-card__art">${cover(i % 3 === 1, i)}<span>${esc(s.genre)}</span></div>
          <b>${esc(s.title)}</b><small>${s.acts} 幕 · ${esc(s.tone)}</small></button>`).join('')}</div>
      <div class="th-sec"><b>我的结局</b><small>Endings</small><em>${ends.length}</em></div>
      <div class="th-ends">${ends.length ? ends.slice(-8).reverse().map(e => `<span class="th-end${e.rare ? ' rare' : ''}">${e.rare ? '★ ' : ''}${esc(e.title)}</span>`).join('') : '<span class="th-end ghost">还没有结局，演完一场就会收进这里</span>'}</div>
    </div>`;
    root.querySelectorAll('[data-g]').forEach(b => b.onclick = () => { genre = b.dataset.g; home(); });
    root.querySelectorAll('[data-open]').forEach(b => b.onclick = (e) => {
      if (e.target.closest('[data-cont]') && last) return stage(last);
      detail(SCRIPTS.find(x => x.id === b.dataset.open));
    });
    root.querySelector('[data-a="desk"]').onclick = () => ctx.goHome?.();
    root.querySelector('[data-a="ends"]').onclick = () => { const el = root.querySelector('.th-ends'); el?.scrollIntoView({ behavior: 'smooth', block: 'center' }); };
  }

  // ---------- 剧本详情 ----------
  function detail(sc) {
    if (!sc) return;
    let roleId = roster[0]?.id || '', mood = 52, len = 1;
    const paint = () => {
      const role = roster.find(r => r.id === roleId);
      const mi = Math.min(4, Math.floor(mood / 20.01));
      root.innerHTML = `<div class="th-detail th-in">
        <header class="th-nav"><button class="th-ib" data-a="back">${BACK}</button><div><b>剧本详情</b><small>Script</small></div><span class="th-ib ghost"></span></header>
        <div class="th-dcover">${cover(true, 2)}<div class="th-dcover__t"><b>${esc(sc.title)}</b><em class="th-serif">${esc(sc.en)}</em></div><span class="th-dcover__m">${sc.acts} 幕 · ${esc(sc.tone)}</span></div>
        <p class="th-blurb">${esc(sc.blurb.replace('{c}', role?.name || 'TA'))}</p><em class="th-serif th-line">${esc(sc.line)}</em>
        <div class="th-cast">
          <span class="th-castp">${avHtml(me().avatar, me().name || '你')}<span><b>你</b><small>主视角</small></span></span>
          ${roster.map(r => `<button class="th-castp${r.id === roleId ? ' on' : ''}" data-role="${esc(r.id)}">${avHtml(r.avatar, r.name)}<span><b>${esc(r.name)}</b><small>主角</small></span></button>`).join('') || '<span class="th-castp"><span><b>还没有角色</b><small>先在消息里加一个</small></span></span>'}
          <span class="th-castp">${avHtml('', sc.npc)}<span><b>${esc(sc.npc)}</b><small>${esc(sc.npcRole)}</small></span></span>
        </div>
        <div class="th-form">
          <div class="th-row"><span>场景</span><b>${esc(sc.place)}</b></div>
          <div class="th-row"><span>时间</span><b>${esc(sc.time)}</b></div>
          <div class="th-row col"><div class="th-row__h"><span>氛围</span><b class="th-red">${MOODS[mi]} · ${mood}</b></div>
            <input class="th-range" type="range" min="0" max="100" value="${mood}" style="--p:${mood}%">
            <div class="th-ticks">${MOODS.map(m => `<i>${m}</i>`).join('')}</div></div>
          <div class="th-row"><span>篇幅</span><div class="th-seg">${LENS.map((l, i) => `<button class="${i === len ? 'on' : ''}" data-len="${i}">${l[0]}</button>`).join('')}</div></div>
        </div>
        <div class="th-est">${LENS[len][2]} · 可能解锁隐藏结局</div>
        <button class="th-go" data-a="go">${CURTAIN}<span>开幕</span></button>
      </div>`;
      root.querySelector('[data-a="back"]').onclick = home;
      root.querySelectorAll('[data-role]').forEach(b => b.onclick = () => { roleId = b.dataset.role; paint(); });
      root.querySelectorAll('[data-len]').forEach(b => b.onclick = () => { len = +b.dataset.len; paint(); });
      const rg = root.querySelector('.th-range'), lab = root.querySelector('.th-red');
      rg.oninput = () => { mood = +rg.value; rg.style.setProperty('--p', mood + '%'); lab.textContent = `${MOODS[Math.min(4, Math.floor(mood / 20.01))]} · ${mood}`; };
      root.querySelector('[data-a="go"]').onclick = async () => {
        if (!role) return toast('先在消息里加一个角色');
        const { getConfig, chatReady } = await import('../api.js?v=' + V);
        if (!chatReady(await getConfig())) return toast('先在设置里配置模型接口，剧情由 AI 现场写');
        const s = { id: uid('ths'), v: 2, scriptId: sc.id, roleId, roleName: role.name, roleAvatar: role.avatar || '', mood, len, rounds: LENS[len][1],
          round: 0, beats: [], stills: [], affection: 0, status: 'active', title: sc.title, createdAt: now(), updatedAt: now() };
        await put('blackMarketScenes', s);
        await curtain();
        stage(s, true);
      };
    };
    paint();
  }

  // ---------- 拉幕转场 ----------
  function curtain() {
    return new Promise(res => {
      const c = document.createElement('div'); c.className = 'th-curtain';
      c.innerHTML = '<i class="l"></i><i class="r"></i><b>' + CURTAIN + '</b>';
      (win || root).append(c);
      requestAnimationFrame(() => requestAnimationFrame(() => c.classList.add('close')));
      setTimeout(() => { res(); c.classList.add('open'); }, 700);
      setTimeout(() => c.remove(), 1500);
    });
  }

  // ---------- 舞台 ----------
  let snowStop = null;
  function stage(s, fresh = false) {
    const sc = SCRIPTS.find(x => x.id === s.scriptId) || SCRIPTS[0];
    let auto = true, speed = 1, busy = false;
    root.innerHTML = `<div class="th-stage${fresh ? ' th-fadein' : ''}"><canvas class="th-snow"></canvas>
      <header class="th-snav"><button class="th-ib light" data-a="x">${X}</button><div><b>${esc(sc.title)} · ${esc(sc.en)}</b><small>第 <i data-act>${s.round + 1}</i> 幕 / ${s.rounds + 1}</small></div><span class="th-ib ghost"></span></header>
      <div class="th-scroll"><div class="th-act"><h2>第 <span data-act2>${s.round + 1}</span> 幕 · ${esc(sc.place.split('·').pop().trim())}</h2><small>ACT ${s.round + 1} · ${esc(sc.time)}</small><s></s></div><div class="th-beats"></div></div>
      <div class="th-prog"><i style="width:0%"></i><span><b data-words>0</b> 字</span><span data-pct>0%</span></div>
      <div class="th-ctl"><button class="th-chip on" data-a="auto">${PAUSE}<span>自动播放</span></button><button class="th-chip" data-a="spd">倍速 1.0x</button><button class="th-chip" data-a="still">${CAM}<span>存剧照</span></button><span class="th-chip">分支 <b class="th-red" data-br>${s.round}</b></span></div>
      <form class="th-input"><input placeholder="你想说 / 你想做 …" enterkeyhint="send"><button type="submit">${PLUS}</button></form>
    </div>`;
    const box = root.querySelector('.th-beats'), scroll = root.querySelector('.th-scroll');
    snowStop?.(); snowStop = snow(root.querySelector('.th-snow'), sc.weather);
    const words = () => s.beats.reduce((t, b) => t + String(b.text || '').length, 0);
    const prog = () => {
      const p = Math.min(100, Math.round((s.round + (s.status === 'ended' ? 1 : .4)) / (s.rounds + 1) * 100));
      root.querySelector('.th-prog i').style.width = p + '%'; root.querySelector('[data-pct]').textContent = p + '%';
      root.querySelector('[data-words]').textContent = words().toLocaleString();
      root.querySelector('[data-br]').textContent = s.round;
    };
    const atBottom = () => scroll.scrollTo({ top: scroll.scrollHeight, behavior: 'smooth' });
    const beatEl = (b) => {
      const d = document.createElement('div');
      if (b.t === 'narr') d.className = 'th-b narr', d.innerHTML = `<small>— 旁白 —</small><p></p>${b.en ? `<em class="th-serif">${esc(b.en)}</em>` : ''}`;
      else if (b.t === 'me') d.className = 'th-b me', d.innerHTML = `<div class="th-who">你${avHtml(me().avatar, me().name || '你', 'th-av sm')}</div><p></p>`;
      else if (b.t === 'still') d.className = 'th-b still', d.innerHTML = `<div class="th-still">${cover(true, 3)}<div><b>剧照 · No.${String(b.no).padStart(2, '0')}</b><em class="th-serif">${esc(b.text)}</em><small>已收进剧照</small></div></div>`;
      else d.className = 'th-b line', d.innerHTML = `<div class="th-who">${avHtml(b.who === 'npc' ? '' : s.roleAvatar, b.who === 'npc' ? sc.npc : s.roleName, 'th-av sm')}${esc(b.who === 'npc' ? sc.npc : s.roleName)}</div><p></p>${b.act ? `<small class="th-actn">【${esc(b.act)}】</small>` : ''}`;
      box.append(d); return d;
    };
    async function type(el, text) {
      const p = el.querySelector('p'); if (!p) return;
      if (!auto) { p.textContent = text; return; }
      p.classList.add('typing');
      const step = 34 / speed;
      for (let i = 1; i <= text.length; i++) {
        if (!root.isConnected) return;
        p.textContent = text.slice(0, i);
        if (i % 6 === 0) atBottom();
        await new Promise(r => setTimeout(r, /[，。…！？、—]/.test(text[i - 1]) ? step * 5 : step));
        if (!auto) { p.textContent = text; break; }
      }
      p.classList.remove('typing');
    }
    async function play(list, animate = true) {
      for (const b of list) {
        const el = beatEl(b);
        if (b.t === 'still') { atBottom(); continue; }
        if (animate) { el.classList.add('in'); await type(el, b.text || ''); await new Promise(r => setTimeout(r, 260 / speed)); }
        else el.querySelector('p').textContent = b.text || '';
      }
      atBottom(); prog();
    }
    // 生成下一段
    async function next(userMove = '') {
      if (busy) return; busy = true;
      const wait = document.createElement('div'); wait.className = 'th-b narr th-wait'; wait.innerHTML = '<p><span></span><span></span><span></span></p>'; box.append(wait); atBottom();
      const last = s.round >= s.rounds;
      const moodTxt = MOODS[Math.min(4, Math.floor(s.mood / 20.01))];
      const hist = s.beats.filter(b => b.t !== 'still').slice(-14).map(b => b.t === 'narr' ? '旁白：' + b.text : b.t === 'me' ? '对方：' + b.text : (b.who === 'npc' ? sc.npc : s.roleName) + '：' + b.text).join('\n');
      const sys = [`【小剧场·剧本演出】你和对方一起演一出小剧场。剧本《${sc.title}》：${sc.blurb.replace('{c}', s.roleName)}`,
        `场景：${sc.place}；时间：${sc.time}；配角 NPC：${sc.npc}（${sc.npcRole}）。氛围：${moodTxt}（0 甜 100 虐，当前 ${s.mood}）。`,
        `你用自己（${s.roleName}）的性格和说话方式演，对方是剧里的「你」，绝不替对方说话或决定对方的动作。现在是第 ${s.round + 1} 幕，共 ${s.rounds + 1} 幕。`,
        last ? '这是最后一幕：演完收尾，然后给出结局。' : '这一幕演到一个需要对方做决定的瞬间就停，给出三个选项。',
        '只输出严格 JSON，不要代码块：',
        last ? '{"beats":[{"t":"narr","text":"旁白一两句","en":"可选的一句英文"},{"t":"line","who":"char","text":"你的台词","act":"可选的动作，短"},{"t":"line","who":"npc","text":"NPC 台词（可选）"}],"end":{"title":"四字左右的结局名","en":"一句英文副标题","rare":true或false,"quote":"结局里你说的一句话","quoteEn":"它的英文","affection":整数好感变化}}'
          : '{"beats":[同上，4 到 7 条，旁白和台词交替],"choice":{"q":"此刻，你会……","en":"一句英文","options":[{"text":"选项一，八字以内","tag":"温柔线 · 好感 +5","rare":false},{"text":"选项二","tag":"隐藏结局可能","rare":true},{"text":"选项三","tag":"虐线 · 好感 -3","rare":false}]}}',
        '台词口语、短，一条一句；旁白有画面感，不写心理分析。'].join('\n');
      const userText = (hist ? '前情：\n' + hist + '\n\n' : '') + (userMove ? '对方这一步：' + userMove : '开幕。');
      let data = null;
      try {
        const { generateForApp } = await import('../system/app-engine.js?v=' + V);
        const r = await generateForApp({ roleId: s.roleId, system: sys, userText, expect: 'json' });
        data = r.data;
        if (!data && r.raw) { const m = r.raw.match(/\{[\s\S]*\}/); if (m) try { data = JSON.parse(m[0]); } catch (_) {} }
      } catch (_) {}
      wait.remove(); busy = false;
      if (!data || !Array.isArray(data.beats)) { toast('这一幕没写出来，再试一次'); return; }
      const beats = data.beats.filter(b => b && b.text).map(b => ({ t: b.t === 'narr' ? 'narr' : 'line', who: b.who === 'npc' ? 'npc' : 'char', text: String(b.text).slice(0, 160), en: b.en ? String(b.en).slice(0, 80) : '', act: b.act ? String(b.act).slice(0, 40) : '' }));
      s.beats.push(...beats); s.updatedAt = now();
      if (data.end) { s.end = data.end; s.status = 'ended'; }
      else s.pending = data.choice || null;
      await put('blackMarketScenes', s);
      await play(beats);
      if (s.status === 'ended') return ending();
      if (s.pending) choose(s.pending);
    }
    async function move(text, picked = null) {
      s.beats.push({ t: 'me', text });
      if (picked?.tag) { const m = String(picked.tag).match(/好感\s*([+-]\s*\d+)/); if (m) s.affection += parseInt(m[1].replace(/\s/g, ''), 10) || 0; }
      if (picked?.rare) s.rare = true;
      s.round += 1; s.pending = null;
      root.querySelector('[data-act]').textContent = s.round + 1; root.querySelector('[data-act2]').textContent = s.round + 1;
      await put('blackMarketScenes', s);
      await play([{ t: 'me', text }]);
      next(text);
    }
    // 分支选择：票根卡依次滑入，选中的变红飞出
    function choose(ch) {
      const opts = (ch.options || []).slice(0, 3);
      if (!opts.length) return;
      const ov = document.createElement('div'); ov.className = 'th-choice';
      ov.innerHTML = `<div class="th-choice__h"><small>— 分支选择 · CHOICE —</small><b>${esc(ch.q || '此刻，你会……')}</b>${ch.en ? `<em class="th-serif">${esc(ch.en)}</em>` : ''}</div>
        ${opts.map((o, i) => `<button class="th-tk" data-i="${i}" style="--i:${i}"><span class="th-tk__l"><b>${'ABC'[i]}</b><small>ADMIT</small></span><span class="th-tk__r"><b>${esc(o.text)}</b><small>${o.rare ? '★ ' : ''}${esc(o.tag || '')}</small></span><em>No.0${s.round + 1}${i + 1}</em></button>`).join('')}
        <div class="th-choice__f"><s></s>你的选择会影响结局 · 也可以在下面自己写</div>`;
      root.querySelector('.th-stage').append(ov);
      requestAnimationFrame(() => ov.classList.add('show'));
      ov.querySelectorAll('[data-i]').forEach(b => b.onclick = () => {
        const o = opts[+b.dataset.i];
        ov.classList.add('picked'); b.classList.add('pick');
        setTimeout(() => { ov.remove(); move(o.text, o); }, 620);
      });
      ov.close = () => ov.remove();
    }
    async function ending() {
      const e = s.end || {};
      const list = endings(); list.push({ title: e.title || '落幕', rare: !!e.rare, scriptId: s.scriptId, roleId: s.roleId, at: now() }); store.kvSet('thEndings', list);
      s.affection += Number(e.affection) || 0; s.summary = `${sc.title} · 结局「${e.title || '落幕'}」`; await put('blackMarketScenes', s);
      const total = endings().filter(x => x.scriptId === s.scriptId).length;
      const sh = document.createElement('div'); sh.className = 'th-scrollend';
      sh.innerHTML = `<div class="th-paper"><small class="th-sp">THE END · 谢幕</small>
        <h2>结局 <i>·</i> ${esc(e.title || '落幕')}</h2>${e.en ? `<em class="th-serif">${esc(e.en)}</em>` : ''}
        ${e.rare ? '<span class="th-rare">★ RARE ENDING</span>' : ''}
        <div class="th-ecard">${cover(true, 4)}<b>“${esc(e.quote || '')}”</b>${e.quoteEn ? `<em class="th-serif">${esc(e.quoteEn)}</em>` : ''}<small><span>${esc(s.roleName)}</span><span>${esc(sc.place.split('·').pop().trim())}</span></small></div>
        <div class="th-stats"><span><b class="th-red">${s.affection >= 0 ? '+' : ''}${s.affection}</b><small>好感</small></span><span><b>${s.stills.length}</b><small>剧照</small></span><span><b>${total}</b><small>结局</small></span></div>
        <div class="th-eb"><button class="th-go sm" data-a="mem">${HEART}<span>保存到记忆库</span></button><button class="th-ghost" data-a="share">分享</button></div>
        <button class="th-again" data-a="home">回到剧本库</button></div>`;
      root.querySelector('.th-stage').append(sh);
      requestAnimationFrame(() => requestAnimationFrame(() => sh.classList.add('show')));
      sh.querySelector('[data-a="mem"]').onclick = async (ev) => {
        try { await window.pbSystem?.memory?.addScene?.(s.roleId, '小剧场', `一起演了《${sc.title}》，结局「${e.title || '落幕'}」。${e.quote ? '我说：' + e.quote : ''}`, { scriptId: s.scriptId }); } catch (_) {}
        ev.currentTarget.disabled = true; flash(`已存入记忆库 · 剧照 ${s.stills.length} · 结局 ${total}`);
      };
      sh.querySelector('[data-a="share"]').onclick = async () => {
        const t = `我在小剧场和${s.roleName}演了《${sc.title}》，结局「${e.title || '落幕'}」${e.quote ? '：“' + e.quote + '”' : ''}`;
        try { if (navigator.share) await navigator.share({ text: t }); else { await navigator.clipboard.writeText(t); toast('已复制'); } } catch (_) {}
      };
      sh.querySelector('[data-a="home"]').onclick = () => { snowStop?.(); home(); };
    }
    function flash(text) {
      const f = document.createElement('div'); f.className = 'th-flash'; f.innerHTML = `${HEART}<span>${esc(text)}</span>`;
      root.querySelector('.th-stage').append(f); setTimeout(() => f.remove(), 2400);
    }
    // 控件
    root.querySelector('[data-a="x"]').onclick = () => { snowStop?.(); home(); };
    root.querySelector('[data-a="auto"]').onclick = (e) => { auto = !auto; const b = e.currentTarget; b.classList.toggle('on', auto); b.innerHTML = (auto ? PAUSE : PLAY) + '<span>自动播放</span>'; };
    root.querySelector('[data-a="spd"]').onclick = (e) => { speed = speed === 1 ? 1.5 : speed === 1.5 ? 2 : 1; e.currentTarget.textContent = `倍速 ${speed.toFixed(1)}x`; };
    root.querySelector('[data-a="still"]').onclick = async () => {
      const lastLine = [...s.beats].reverse().find(b => b.t === 'line' || b.t === 'narr'); if (!lastLine) return toast('还没开演');
      const b = { t: 'still', no: s.stills.length + 1, text: lastLine.text.slice(0, 30) };
      s.stills.push(b); s.beats.push(b); await put('blackMarketScenes', s); beatEl(b).classList.add('in'); atBottom(); prog();
    };
    root.querySelector('.th-input').onsubmit = (e) => {
      e.preventDefault(); const inp = e.currentTarget.querySelector('input'); const t = inp.value.trim(); if (!t || busy) return;
      inp.value = ''; root.querySelector('.th-choice')?.remove(); move(t);
    };
    // 开演 / 续看
    (async () => {
      if (s.beats.length) { await play(s.beats, false); if (s.status === 'ended') ending(); else if (s.pending) choose(s.pending); else next(); }
      else next();
    })();
  }

  await home();
}

// 飘雪 / 雨 / 灰：一张 canvas，窗口不可见时停掉
function snow(cv, kind = 'snow') {
  if (!cv) return () => {};
  const g = cv.getContext('2d'); let w = 0, h = 0, raf = 0, on = true;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const fit = () => { w = cv.clientWidth; h = cv.clientHeight; cv.width = w * dpr; cv.height = h * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0); };
  fit();
  const N = kind === 'rain' ? 70 : 46;
  const ps = Array.from({ length: N }, () => ({ x: Math.random() * w, y: Math.random() * h, r: Math.random() * 1.6 + .6, v: Math.random() * .5 + .25, s: Math.random() * 6.28 }));
  const tick = () => {
    if (!on) return;
    if (!cv.isConnected) { on = false; return; }
    if (!cv.clientWidth) { raf = 0; setTimeout(() => { if (on) raf = requestAnimationFrame(tick); }, 600); return; } // 窗口在后台：不画
    if (cv.clientWidth !== w || cv.clientHeight !== h) fit();
    g.clearRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,.75)'; g.strokeStyle = 'rgba(255,255,255,.28)';
    for (const p of ps) {
      if (kind === 'rain') { p.y += p.v * 9; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x - 1, p.y + 9); g.stroke(); }
      else { p.y += p.v * (kind === 'ash' ? .6 : 1); p.s += .01; p.x += Math.sin(p.s) * .3; g.globalAlpha = kind === 'dust' ? .35 : .8; g.beginPath(); g.arc(p.x, p.y, p.r, 0, 6.283); g.fill(); g.globalAlpha = 1; }
      if (p.y > h + 10) { p.y = -10; p.x = Math.random() * w; }
    }
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  return () => { on = false; cancelAnimationFrame(raf); };
}
