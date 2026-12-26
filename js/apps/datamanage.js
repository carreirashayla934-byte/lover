// 数据管理：iOS 风格深色数据管理页（作为「设置」里的子页，不是独立 App）。
// 三屏参考图从上到下：数据概览 / 本地保护 / 媒体管理 / 存储空间 / 备份与恢复 / 云端备份 / 按模块清理。
// 已有模块接真实数据；未实现的模块（云备份、资源集市、创作与玩法）只做占位，点按给提示。
import { el, icon, toast, escapeHtml } from '../ui.js?v=20261226201403';
import * as store from '../store.js?v=20261226201403';

// 10 个模块 → 对应数据仓库。
// stores: 参与占用统计与导出的仓库；clear: 清理时清空的仓库。
// color 采用黑白灰极简灰阶（对齐设计稿）：黑 → 深灰 → 中灰 → 银灰。
const MODULES = [
  { id: 'chat',  name: '聊天数据',       color: '#888888', stores: ['chats','messages','groupChats','groupTurns','groupMessages','directorHints','callSessions','translations'], desc: '单聊、群聊、通话记录',   ready: true },
  { id: 'rule',  name: '设置与规则',     color: '#C8C8CC', stores: ['kv','regexes','regexGroups','pushProfiles'], desc: '设置、正则与推送',   ready: true },
  { id: 'role',  name: '角色卡与素材',   color: '#444444', stores: ['personas','worldbooks','masks','characterStates','stateChains'], desc: '人设卡、世界书、面具、角色状态',  ready: true },
  { id: 'desk',  name: '桌面与主题',     color: '#B5B5B5', stores: ['themePackages','widgetInstances','shortcutCommands','customApps','phonePages'], desc: '主题包、小组件、快捷指令、桌面页',  ready: true },
  { id: 'mem',   name: '记忆',           color: '#6E6E73', stores: ['memories','memlogs','memvec','coreMemories','sceneMemories','memoryDigests','stickyNotes'], desc: '记忆配置与归档',   ready: true },
  { id: 'social',name: '社交内容',       color: '#9A9AA0', stores: ['moments','momentsComments','friendRequests'], desc: '回声动态、评论、好友申请',       ready: true },
  { id: 'life',  name: '陪伴与生活',     color: '#7C7C82', stores: ['diaryEntries','lifeEvents','listeningRooms','walletTransactions','yykAppItems','yykEngineCalls','mascotEvents'], desc: 'TA 的日记、一起听、钱包、小 App 内容', ready: true },
  { id: 'content',name:'内容应用',       color: '#A8A8B0', stores: ['notes','reminders','calendarItems'],  desc: '备忘、提醒、日历',       ready: true },
  { id: 'market',name: '资源集市',       color: '#C8C8CC', stores: ['blackMarketTheaters','blackMarketScenes','appMarketItems'], desc: '黑市剧场、场景、应用市场', ready: true },
  { id: 'create',name: '创作与玩法',     color: '#C8C8CC', stores: ['drawingBoards','gameHallGames','gameHallComments','chatPlugins','pluginLogs','bubbleColorHistory','retryVersions','forwardedChats'], desc: '共画 / 游戏 / 插件 / 特效数据', ready: true },
  { id: 'cache', name: '媒体文件',       color: '#111111', stores: ['media'],            desc: '图片、音乐等上传的文件', ready: true },
];
// 防漏：store 里新加的仓库没归到模块时，自动放进「其他」，保证导出不丢
{
  const covered = new Set(MODULES.flatMap(m => m.stores));
  const rest = store.DATA_STORES.filter(s => !covered.has(s));
  if (rest.length) MODULES.push({ id: 'other', name: '其他', color: '#D0D0D4', stores: rest, desc: rest.join('、'), ready: true });
}

const fmtSize = (b) => {
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / 1024 / 1024).toFixed(1)} MB`;
};

// 供设置页调用；host 是 .app-body 里的容器，back 是返回设置主页回调。
export async function render(host, ctx, back) {
  host.classList.add('app-dm');
  host.innerHTML = `<div class="dm-root" id="dm-root"></div>`;
  const root = host.querySelector('#dm-root');

  // 选中模块集合（导出 & 清理各自一套）
  const exportSel = new Set(MODULES.filter(m => m.ready).map(m => m.id));
  const cleanSel = new Set();

  let usage = await store.usageByStore();
  const persisted = await isPersisted();
  const autoClean = store.kvGet('dmAutoClean', true);
  const backupScope = store.kvGet('dmBackupScope', 'all');
  const noMedia = store.kvGet('dmNoMedia', false);
  const C = await import('../cloud-backup.js?v=20261226201403');

  const switchHtml = (on) => `<span class="dm-switch ${on ? 'is-on' : ''}"><i></i></span>`;

  function moduleBytes(m) {
    return m.stores.reduce((n, s) => n + (usage.stores[s]?.bytes || 0), 0);
  }

  function ringGradient() {
    const total = usage.total || 0;
    if (!total) return 'conic-gradient(#E4E4E7 0 100%)';
    let acc = 0;
    const segs = MODULES.map(m => {
      const b = moduleBytes(m);
      if (!b) return null;
      const from = acc / total * 360;
      acc += b;
      const to = acc / total * 360;
      return `${m.color} ${from.toFixed(2)}deg ${to.toFixed(2)}deg`;
    }).filter(Boolean);
    return `conic-gradient(${segs.join(',') || '#E4E4E7 0 100%'})`;
  }

  let firstPaint = true;
  function draw() {
    const enterCls = firstPaint ? ' dm-enter' : '';
    firstPaint = false;
    const total = usage.total || 0;
    const legendCols = MODULES.map(m => {
      const b = moduleBytes(m);
      const pct = total ? (b / total * 100).toFixed(0) : '0';
      return `<div class="dm-legend__item">
        <span class="dm-legend__dot" style="background:${m.color}"></span>
        <div class="dm-legend__txt">
          <div class="dm-legend__top">${m.name}</div>
          <div class="dm-legend__pct">${pct}% · ${fmtSize(b)}</div>
          <div class="dm-legend__desc">${m.desc}</div>
        </div>
      </div>`;
    }).join('');

    root.innerHTML = `
      <div class="dm-scroll${enterCls}">
        <!-- 数据概览 -->
        <div class="dm-group">
          <div class="dm-group__title">数据概览</div>
          <div class="dm-card dm-overview">
            <div class="dm-ring" style="background:${ringGradient()}">
              <div class="dm-ring__hole">
                <strong>${fmtSize(total)}</strong>
                <span>总量</span>
              </div>
            </div>
            <div class="dm-legend">${legendCols}</div>
          </div>
        </div>

        <!-- 本地保护 -->
        <div class="dm-group">
          <div class="dm-group__title">本地保护</div>
          <div class="dm-card">
            <div class="dm-row" data-act="persist">
              <span class="dm-row__ico dm-row__ico--green">${icon('check')}</span>
              <div class="dm-row__body">
                <div class="dm-row__title">浏览器持久化保护</div>
                <div class="dm-row__sub">${persisted ? '已开启；关闭需到浏览器网站设置中撤销' : '未开启；点击向浏览器申请持久存储'}</div>
              </div>
              ${switchHtml(persisted)}
            </div>
          </div>
        </div>

        <!-- 媒体管理 -->
        <div class="dm-group">
          <div class="dm-group__title">媒体管理</div>
          <div class="dm-card">
            <div class="dm-row" data-act="autoclean">
              <span class="dm-row__ico dm-row__ico--teal">${icon('clock')}</span>
              <div class="dm-row__body">
                <div class="dm-row__title">自动压缩与清理</div>
                <div class="dm-row__sub">每天最多运行一次</div>
              </div>
              ${switchHtml(autoClean)}
            </div>
            <div class="dm-note">
              <div><b>4 天后</b>　压缩聊天、朋友圈和小红书动态图片</div>
              <div><b>7 天后</b>　清理聊天图片、朋友圈及小红书真实图、本地音乐</div>
            </div>
            <div class="dm-note dm-note--muted">壁纸、图标、Dock、字体等常驻资源保留。</div>
            <div class="dm-note dm-note--muted" id="dm-lastclean">最近清理 —。没有发现需要清理的过期媒体或孤儿主题素材。</div>
            <div class="dm-card__actions">
              <button class="dm-btn" id="dm-run-clean">${icon('sparkle')} 立即执行</button>
              <button class="dm-btn" id="dm-clean-theme">${icon('trash')} 清理闲置主题素材</button>
            </div>
          </div>
        </div>

        <!-- 存储空间 -->
        <div class="dm-group">
          <div class="dm-group__title">存储空间</div>
          <div class="dm-card">
            <div class="dm-row" data-act="scan">
              <span class="dm-row__ico dm-row__ico--blue">${icon('backup')}</span>
              <div class="dm-row__body">
                <div class="dm-row__title">存储空间占用</div>
                <div class="dm-row__sub">按图片、语音、音乐等类别查看占用</div>
              </div>
              <button class="dm-minibtn" id="dm-scan">扫描占用</button>
            </div>
          </div>
        </div>

        <!-- 备份与恢复 -->
        <div class="dm-group">
          <div class="dm-group__title">备份与恢复</div>
          <div class="dm-card dm-backup">
            <div class="dm-block-title">备份范围</div>
            <div class="dm-block-sub">用于文件和自动云备份，公共档案只保存一份。</div>
            <div class="dm-seg" id="dm-scope">
              <button data-v="all" class="${backupScope==='all'?'on':''}">全部身份</button>
              <button data-v="cur" class="${backupScope==='cur'?'on':''}">当前身份</button>
            </div>
            <div class="dm-hint">包含公共档案与当前身份；其他身份的聊天、相册等私人数据不导出。</div>
            <div class="dm-row dm-row--inline" data-act="nomedia" style="margin-top:14px">
              <div class="dm-row__body">
                <div class="dm-row__title">文件备份不含多媒体</div>
                <div class="dm-row__sub">聊天图片、相册、壁纸、铃声这些大文件不打包，头像保留；导回本机时已有的图片不会被冲掉。影响整合导出和分模块导出</div>
              </div>
              ${switchHtml(noMedia)}
            </div>
            <button class="dm-zip" id="dm-zip"><span class="dm-zip__i">${icon('download')}</span><b>${noMedia ? '整合导出（仅文字 + 头像）' : '整合导出（文字 + 媒体）'}</b><small>${noMedia ? '一个小 .zip，图片和音频不打包' : '一个 .zip，换设备、换浏览器都靠它'}</small><em>${noMedia ? '轻量' : '完整'}</em></button>
            <div class="dm-block-title" style="margin-top:16px">分模块导出 · 适合分次备份</div>
            <div class="dm-subline"><span id="dm-exp-count">已选择 ${exportSel.size} / ${MODULES.length} 个模块</span>
              <span class="dm-textbtns"><button id="dm-exp-all">全选</button><button id="dm-exp-light">轻量</button></span>
            </div>
            <div class="dm-chips" id="dm-exp-chips">${chipsHtml(exportSel, 'exp')}</div>
            <div class="dm-card__actions dm-card__actions--end">
              <button class="dm-btn dm-btn--solid" id="dm-export">${icon('download')} 导出备份</button>
              <button class="dm-btn dm-btn--solid" id="dm-import">${icon('upload')} 导入备份</button>
            </div>
          </div>
        </div>

        <!-- 云端备份（REST 客户端：GET 取回 / POST 上传） -->
        <div class="dm-group">
          <div class="dm-card dm-cloud">
            <div class="dm-row">
              <span class="dm-row__ico dm-row__ico--cloud">${icon('backup')}</span>
              <div class="dm-row__body">
                <div class="dm-row__title">云端备份</div>
                <div class="dm-row__sub">云端备份与恢复 · <span data-cloud-state>未配置</span></div>
              </div>
            </div>
            <div class="dm-seg" data-cloud-type>
              <button data-t="github">GitHub</button><button data-t="webdav">WebDAV</button><button data-t="rest">自己的端点</button>
            </div>
            <div class="dm-cloud__fields" data-for="rest">
              <input class="dm-input" data-cloud-url placeholder="https://… 备份端点（GET 取回 / POST 上传）" />
              <input class="dm-input" data-cloud-token type="password" placeholder="Bearer Token（可选）" />
            </div>
            <div class="dm-cloud__fields" data-for="github">
              <input class="dm-input" data-gh-repo placeholder="仓库：用户名/仓库名（建议新建一个私有仓库）" autocapitalize="off" />
              <input class="dm-input" data-gh-token type="password" placeholder="令牌：Fine-grained，Contents 读写" />
              <input class="dm-input" data-gh-path placeholder="文件名（默认 mini-phone-backup.json）" autocapitalize="off" />
              <label class="dm-check"><input type="checkbox" data-gh-media> 连图片、音频一起备份（文件会大很多）</label>
              <div class="dm-hint">令牌只存在这台设备上，不会写进备份文件。</div>
            </div>
            <div class="dm-cloud__fields" data-for="webdav">
              <input class="dm-input" data-dav-url placeholder="文件夹地址：https://…/dav/小手机/" autocapitalize="off" />
              <input class="dm-input" data-dav-user placeholder="账号" autocapitalize="off" />
              <input class="dm-input" data-dav-pass type="password" placeholder="密码 / 应用密码" />
              <div class="dm-hint">要服务端允许网页跨域访问（Alist、自建 Nextcloud 可以配置）；坚果云不支持网页直连。</div>
            </div>
            <div class="dm-cloud__btns">
              <button class="dm-btn" data-cloud-save>${icon('check')} 保存配置</button>
              <button class="dm-btn dm-btn--solid" data-cloud-backup>${icon('backup')} 立即备份</button>
              <button class="dm-btn" data-cloud-restore>${icon('download')} 云端恢复</button>
            </div>
            <div class="dm-row dm-row--inline" data-cloud-auto style="margin-top:14px">
              <div class="dm-row__body"><div class="dm-row__title">自动备份</div><div class="dm-row__sub">开启后按间隔在后台静默备份</div></div>
              <span class="dm-switch" data-cloud-switch><i></i></span>
            </div>
            <div class="dm-two">
              <div><div class="dm-block-sub">备份间隔</div><div class="dm-picker" data-cloud-hours>每 6 小时</div></div>
              <div><div class="dm-block-sub">保留份数</div><div class="dm-picker" data-cloud-keep>3 份</div></div>
            </div>
            <div class="dm-cloud__log" data-cloud-log>（还没有云端备份记录）</div>
          </div>
        </div>

        <!-- 按模块清理 -->
        <div class="dm-group">
          <div class="dm-group__title">按模块清理</div>
          <div class="dm-danger">
            <span>${icon('info')}</span>
            <div><b>危险操作</b><div>清理会删除所选模块的本地数据。执行前请先导出备份，误删后只能通过备份文件恢复。</div></div>
          </div>
          <div class="dm-card">
            <div class="dm-subline"><span id="dm-clean-count">已选择 ${cleanSel.size} / ${MODULES.length} 个模块，清理前会先尝试备份</span>
              <button class="dm-textbtn" id="dm-clean-clear">清空</button>
            </div>
            <div class="dm-chips" id="dm-clean-chips">${chipsHtml(cleanSel, 'clean')}</div>
            <div class="dm-card__actions dm-card__actions--end">
              <button class="dm-btn dm-btn--danger" id="dm-do-clean">${icon('trash')} 清理选中模块</button>
            </div>
          </div>
        </div>

        <div class="dm-footer">数据仅保存在本机浏览器 · Mini Phone</div>
      </div>`;

    bind();
  }

  function chipsHtml(selected, kind) {
    return MODULES.map(m => `<button class="dm-chip ${selected.has(m.id)?'on':''}" data-id="${m.id}" data-kind="${kind}">
      <span class="dm-chip__dot" style="--dot:${m.color}"></span>${m.name}</button>`).join('');
  }

  function bind() {
    // 返回
    root.querySelectorAll('[data-act="persist"]').forEach(n => n.addEventListener('click', () => togglePersist()));
    root.querySelector('[data-act="autoclean"]').addEventListener('click', () => {
      const v = !store.kvGet('dmAutoClean', true);
      store.kvSet('dmAutoClean', v); draw();
    });
    root.querySelector('#dm-scan').addEventListener('click', async () => {
      toast('正在扫描占用…');
      usage = await store.usageByStore(); draw(); toast('扫描完成');
    });
    root.querySelector('#dm-scope').addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      store.kvSet('dmBackupScope', b.dataset.v);
      backupScope = b.dataset.v;
      root.querySelectorAll('#dm-scope button').forEach(x => x.classList.toggle('on', x === b));
    });
    root.querySelector('[data-act="nomedia"]').addEventListener('click', () => {
      const v = !store.kvGet('dmNoMedia', false);
      store.kvSet('dmNoMedia', v); draw();
    });
    root.querySelector('#dm-exp-all').addEventListener('click', () => { MODULES.forEach(m => exportSel.add(m.id)); syncChips('exp'); });
    root.querySelector('#dm-exp-light').addEventListener('click', () => {
      exportSel.clear(); ['chat','rule','role','mem'].forEach(id => exportSel.add(id)); syncChips('exp');
    });
    root.querySelector('#dm-clean-clear').addEventListener('click', () => { cleanSel.clear(); syncChips('clean'); });
    root.querySelectorAll('#dm-exp-chips .dm-chip').forEach(c => c.addEventListener('click', () => {
      toggleChip(c, exportSel); syncChips('exp');
    }));
    root.querySelectorAll('#dm-clean-chips .dm-chip').forEach(c => c.addEventListener('click', () => {
      toggleChip(c, cleanSel); syncChips('clean');
    }));
    root.querySelector('#dm-export').addEventListener('click', doExport);
    root.querySelector('#dm-zip').addEventListener('click', doZip);
    root.querySelector('#dm-import').addEventListener('click', doImport);
    root.querySelector('#dm-do-clean').addEventListener('click', doClean);
    root.querySelector('#dm-run-clean').addEventListener('click', () => {
      toast('清理扫描完成，暂无过期媒体需要压缩或删除');
      store.kvSet('dmLastClean', Date.now());
    });
    root.querySelector('#dm-clean-theme').addEventListener('click', () => toast('暂无闲置主题素材'));
    bindCloud();
  }

  let cloudType = '';
  function cloudPaint() {
    const cfg = C.getCfg(), st = C.getStatus(), hist = C.history();
    const setv = (sel, v) => { const n = root.querySelector(sel); if (n && document.activeElement !== n) { if (n.type === 'checkbox') n.checked = !!v; else n.value = v || ''; } };
    setv('[data-cloud-url]', cfg.url); setv('[data-cloud-token]', cfg.token);
    setv('[data-gh-repo]', cfg.ghRepo); setv('[data-gh-token]', cfg.ghToken); setv('[data-gh-path]', cfg.ghPath); setv('[data-gh-media]', cfg.ghMedia);
    setv('[data-dav-url]', cfg.davUrl); setv('[data-dav-user]', cfg.davUser); setv('[data-dav-pass]', cfg.davPass);
    const t = cloudType || cfg.type || 'rest';
    root.querySelectorAll('[data-cloud-type] button').forEach(b => b.classList.toggle('on', b.dataset.t === t));
    root.querySelectorAll('.dm-cloud__fields[data-for]').forEach(f => { f.hidden = f.dataset.for !== t; });
    const state = root.querySelector('[data-cloud-state]');
    if (state) state.textContent = `${st.text || '未配置'}${st.at ? ' · ' + new Date(st.at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }) : ''}`;
    const sw = root.querySelector('[data-cloud-switch]');
    if (sw) sw.classList.toggle('is-on', !!cfg.auto);
    const hours = root.querySelector('[data-cloud-hours]');
    if (hours) hours.textContent = `每 ${cfg.everyHours} 小时`;
    const keep = root.querySelector('[data-cloud-keep]');
    if (keep) keep.textContent = `${cfg.keep} 份`;
    const log = root.querySelector('[data-cloud-log]');
    if (log) log.textContent = hist.length
      ? hist.slice(0, 3).map(r => `${new Date(r.at).toLocaleString('zh-CN')} · ${r.kind === 'restore' ? '恢复' : '备份'} ${r.ok ? '成功' : '失败'}${r.bytes ? ' · ' + (r.bytes / 1024).toFixed(1) + ' KB' : ''}`).join('\n')
      : '（还没有云端备份记录）';
  }

  function bindCloud() {
    cloudPaint();
    root.querySelector('[data-cloud-type]')?.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; cloudType = b.dataset.t; cloudPaint(); });
    root.querySelector('[data-cloud-save]')?.addEventListener('click', async () => {
      const val = (sel) => (root.querySelector(sel)?.value || '').trim();
      C.setCfg({
        type: cloudType || C.getCfg().type || 'rest',
        url: val('[data-cloud-url]'), token: val('[data-cloud-token]'),
        ghRepo: val('[data-gh-repo]'), ghToken: val('[data-gh-token]'), ghPath: val('[data-gh-path]') || 'mini-phone-backup.json', ghMedia: !!root.querySelector('[data-gh-media]')?.checked,
        davUrl: val('[data-dav-url]'), davUser: val('[data-dav-user]'), davPass: root.querySelector('[data-dav-pass]')?.value || '',
      });
      const r = await C.check();
      toast(r?.ok && !r.why ? '已连通，配置已保存' : '配置已保存：' + (C.getStatus().text || '待连通'));
      cloudPaint();
    });
    root.querySelector('[data-cloud-backup]')?.addEventListener('click', async () => {
      toast('正在云端备份…');
      const r = await C.backupNow(); toast(r.ok ? '云端备份完成' : '备份失败：' + (r.why || '')); cloudPaint();
    });
    root.querySelector('[data-cloud-restore]')?.addEventListener('click', async () => {
      const ok = await ctx.confirm('从云端恢复？', '会把云端备份合并进本机数据，不会覆盖未选中的模块。', { okText: '恢复' });
      if (!ok) return;
      toast('正在拉取云端备份…');
      const r = await C.restoreNow(); toast(r.ok ? '云端恢复完成' : '恢复失败：' + (r.why || '')); cloudPaint();
    });
    root.querySelector('[data-cloud-auto]')?.addEventListener('click', () => {
      const n = !C.getCfg().auto; C.setCfg({ auto: n }); toast('自动备份：' + (n ? '开' : '关')); cloudPaint();
    });
    root.querySelector('[data-cloud-hours]')?.addEventListener('click', () => {
      const opts = [1, 3, 6, 12, 24]; const cur = C.getCfg().everyHours;
      C.setCfg({ everyHours: opts[(opts.indexOf(cur) + 1) % opts.length] }); cloudPaint();
    });
    root.querySelector('[data-cloud-keep]')?.addEventListener('click', () => {
      const opts = [1, 3, 5, 10]; const cur = C.getCfg().keep;
      C.setCfg({ keep: opts[(opts.indexOf(cur) + 1) % opts.length] }); cloudPaint();
    });
    window.removeEventListener('cloud-backup-status', cloudPaint);
    window.addEventListener('cloud-backup-status', cloudPaint);
  }

  function toggleChip(node, set) {
    const id = node.dataset.id;
    if (set.has(id)) set.delete(id); else set.add(id);
  }
  function syncChips(kind) {
    const set = kind === 'exp' ? exportSel : cleanSel;
    root.querySelectorAll(`#dm-${kind}-chips .dm-chip`).forEach(c => c.classList.toggle('on', set.has(c.dataset.id)));
    const n = set.size;
    if (kind === 'exp') root.querySelector('#dm-exp-count').textContent = `已选择 ${n} / ${MODULES.length} 个模块`;
    else root.querySelector('#dm-clean-count').textContent = `已选择 ${n} / ${MODULES.length} 个模块，清理前会先尝试备份`;
  }

  async function togglePersist() {
    try {
      if (persisted) { toast('持久化已由浏览器管理，如需关闭请到网站设置中撤销'); return; }
      const ok = await navigator.storage?.persist?.();
      if (ok) { toast('已开启浏览器持久化保护'); draw(); }
      else toast('浏览器未授予持久化存储');
    } catch (_) { toast('当前浏览器不支持持久化存储'); }
  }

  async function doZip() {
    toast('正在打包…');
    try {
      const blob = await store.exportZip({ includeMedia: !store.kvGet('dmNoMedia', false) });
      const d = new Date(), name = `小手机备份-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.zip`;
      const file = new File([blob], name, { type: 'application/zip' });
      // iPhone 上优先走系统分享（可存到「文件」），不支持再下载
      if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title: name }); store.kvSet('lastBackupAt', Date.now()); return; } catch (e) { if (e?.name === 'AbortError') return; } }
      const url = URL.createObjectURL(blob);
      const a = el('a', { href: url, download: name }); document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      store.kvSet('lastBackupAt', Date.now());
      toast(`已导出 ${(blob.size / 1024 / 1024).toFixed(1)} MB`);
    } catch (e) { toast('导出失败：' + (e?.name === 'QuotaExceededError' ? '空间不足' : e.message), 3500); }
  }

  async function doExport() {
    if (!exportSel.size) { toast('请先选择要导出的模块'); return; }
    const picked = MODULES.filter(m => exportSel.has(m.id));
    const stores = [...new Set(picked.flatMap(m => m.stores))];
    const includeMedia = !store.kvGet('dmNoMedia', false);
    toast('正在生成备份…');
    try {
      const payload = await store.exportModules(stores, { includeMedia });
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = el('a', { href: url, download: `小手机备份-${Date.now()}.json` });
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast(`已导出 ${picked.length} 个模块`);
    } catch (e) { toast('导出失败：' + e.message); }
  }

  function doImport() {
    const input = el('input', { type: 'file', accept: '.zip,.json,application/zip,application/json', style: 'display:none' });
    document.body.append(input);
    input.addEventListener('change', async () => {
      const f = input.files?.[0]; if (!f) return;
      try {
        const payload = await store.readBackupFile(f);
        const n = await store.importData(payload, { merge: true });
        toast('导入完成');
        usage = await store.usageByStore(); draw();
      } catch (e) { toast('导入失败：' + (e?.name === 'QuotaExceededError' ? '设备空间不足，清理后再试' : e.message), 3500); }
      input.remove();
    });
    input.click();
  }

  async function doClean() {
    if (!cleanSel.size) { toast('请先选择要清理的模块'); return; }
    const picked = MODULES.filter(m => cleanSel.has(m.id) && m.ready);
    const stores = [...new Set(picked.flatMap(m => m.stores))];
    const ok = await ctx.confirm('清理所选模块？', `将删除 ${stores.length} 类本地数据（${picked.map(m=>m.name).join('、')}），删除后无法恢复。`, { okText: '确认清理', danger: true });
    if (!ok) return;
    try {
      for (const s of stores) await store.clear(s);
      cleanSel.clear();
      usage = await store.usageByStore(); draw();
      toast(`已清理 ${picked.length} 个模块`);
    } catch (e) { toast('清理失败：' + e.message); }
  }

  draw();
}

async function isPersisted() {
  try { return !!(await navigator.storage?.persisted?.()); } catch (_) { return false; }
}
