// 聊天右上角「···」聊天设置：DOM 结构 + 各项接线（从 chat.js 拆出）
import { el, icon64 as icon, escapeHtml, toast } from '../../ui.js?v=20261228045055';
import * as store from '../../store.js?v=20261228045055';
import { getTransConfig, setTransConfig, LANG_OPTIONS, langLabel, translationCacheSize } from '../../translation.js?v=20261228045055';
import * as proactive from '../../proactive.js?v=20261228045055';
import * as characterState from '../../character-state.js?v=20261228045055';
import { glyphForIcon } from '../../app-icons.js?v=20261228045055';
import * as chatPrefs from '../../chat-prefs.js?v=20261228045055';
import * as anxiety from '../../anxiety.js?v=20261228045055';
import { fmtTime } from './view-base.js?v=20261228045055';
const emitMsgChange = (chatId) => window.dispatchEvent(new CustomEvent('chat-message-changed', { detail: { chatId } }));
const emitFavChanged = () => window.dispatchEvent(new CustomEvent('favorite-changed'));
// ===== 聊天右上角「···」里的聊天设置：完整 DOM 结构 =====
// 外观/聊天/双语翻译/主动发信息/角色状态/提示词/数据/恢复默认均已接入。
// DOM 结构严格照用户提供的「聊天设置.css」约定：
//   .cs-page > .topbar(.brand/.top-pills>.pill) + .lead + .layout > .preview-col(.phone>.screen) + .settings-col
//   .settings-col > .group > .sec-title + .card > .row …
// 结构照「聊天设置.css」约定；事件与读写在 openMore 的 wire* 里。
export const csIc = (n) => {
  const g = glyphForIcon(n);
  if (g) return `<span class="ic cut" style="--gx:${g.gx};--gy:${g.gy}"></span>`;
  return icon(n).replace('<svg', '<svg class="ic"');
};
export const csRow = (ico, title, sub, tail = '') => `
  <div class="row">
    <div class="tile">${csIc(ico)}</div>
    <div class="txt"><div class="t">${title}</div><div class="s">${sub}</div></div>
    ${tail}
  </div>`;
export const CHAT_SETTINGS_HTML = `
<div class="chat-settings">
  <div class="cs-page">
    <div class="topbar">
      <div class="brand">${csIc('settings')} 聊天设置</div>
      <div class="top-pills">
        <span class="pill">字号 <b>14</b></span>
        <span class="pill">主题 <b>黑白</b></span>
        <span class="pill">壁纸 <b>默认</b></span>
      </div>
    </div>
    <p class="lead">左侧实时预览 · 右侧改动即存，回到聊天立即生效。</p>

    <div class="layout">
      <div class="preview-col">
        <div class="phone">
          <div class="screen">
            <div class="chat-top">
              <button class="avatar-btn"><span class="av">${csIc('user')}</span></button>
              <div class="chat-id">
                <div class="chat-name">角色名</div>
                <div class="chat-sub">在线 · 聊天预览</div>
              </div>
              <div class="chat-tools"><span>${csIc('dots')}</span><span>${csIc('star')}</span></div>
            </div>

            <div class="voice-card vs-ipod">
              <div class="voice-top"><span>VOICE</span><span>03:16</span></div>
              <p class="voice-text">今天也要好好生活呀。</p>
            </div>

            <div class="chat-surface">
              <div class="chat-body">
                <div class="msg">
                  <span class="msg-avatar av">${csIc('user')}</span>
                  <div class="msg-col">
                    <div class="bubble them">哪不满意 说 姐姐改</div>
                    <div class="translation">哪里不满意，告诉我，我改。</div>
                    <div class="msg-time">03:16</div>
                  </div>
                </div>
                <div class="msg me">
                  <span class="msg-avatar av">${csIc('user')}</span>
                  <div class="msg-col">
                    <div class="bubble me">不够诚意</div>
                    <div class="msg-time">03:16</div>
                  </div>
                </div>
                <button class="narration">姐姐看了眼屏幕，没说话</button>
                <div class="msg">
                  <span class="msg-avatar av">${csIc('user')}</span>
                  <div class="msg-col">
                    <div class="bubble them">那姐姐重写 用心写</div>
                    <div class="msg-time">03:16</div>
                  </div>
                </div>
              </div>
              <div class="composer">
                <div class="composer-row">
                  <input placeholder="iMessage" />
                  <button class="send">${csIc('chat')}</button>
                </div>
              </div>
            </div>
          </div>
        </div>
        <p class="pv-hint"><strong>实时预览</strong> — 气泡、线下示意、翻译、字号与壁纸样式会随右侧设置变化。</p>
      </div>

      <div class="settings-col">
        <div class="group">
          <div class="sec-title">外观 <span class="sec-en">APPEARANCE</span></div>
          <div class="card">
            ${csRow('moon', '深色气泡', '黑白极简配色', '<input class="switch" type="checkbox" data-cs="darkBubble" />')}
            ${csRow('sparkle', '玻璃气泡', '有聊天背景图时，文字气泡变液态玻璃', '<input class="switch" type="checkbox" data-gg-chat />')}
            ${csRow('settings', '气泡样式', '圆角 / 方角 / 极简', `<div class="sel-wrap"><select class="sel" data-cs="bubbleShape"><option value="round">大圆角</option><option value="square">方角</option><option value="minimal">极简</option></select><span class="chev"><svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg></span></div>`)}
            <div class="row row-slider">
              <div class="tile">${csIc('doc')}</div>
              <div class="slider-main">
                <div class="slider-head"><div class="txt"><div class="t">聊天字号</div><div class="s">预览与气泡同步</div></div><output data-cs-font-out>14</output></div>
                <input class="range" type="range" min="12" max="20" value="14" data-cs-font />
                <div class="slider-scale"><span>12</span><span>16</span><span>20</span></div>
              </div>
            </div>
            ${csRow('camera', '聊天壁纸', '网格 / 圆点 / 纯黑 / 照片', '<span class="val" data-wall-val>默认</span><span class="chev">›</span>')}
          </div>
          <p class="note">壁纸与主题共用同一套预览，切换后左侧屏幕即时呈现。</p>
        </div>

        <div class="group">
          <div class="sec-title">聊天 <span class="sec-en">CHAT</span></div>
          <div class="card">
            ${csRow('smile', '气泡翻译', '角色外语回复自动显示中文', '<input class="switch" type="checkbox" data-tr="transModeB" />')}
            ${csRow('notes', '线下模式', '转到线下叙事', '<input class="switch" type="checkbox" data-cs="offlineMode" />')}
            ${csRow('bolt', '语音卡样式', 'iPod / 唱片 / 便签 / 纯文本', '<span class="val" data-voice-val>iPod</span><span class="chev">›</span>')}
            <div class="row row-field">
              <div class="tile">${csIc('doc')}</div>
              <div class="txt"><div class="t">备注名</div><div class="s">显示在这段对话里</div></div>
              <input class="input remark-input" value="" placeholder="填写备注名" data-cs="remark" />
            </div>
            <div class="row row-quota">
              <div class="tile">${csIc('hash')}</div>
              <div class="txt"><div class="t">上下文条数</div><div class="s">送入模型的最近消息数</div></div>
              <input class="input quota-input" value="20" data-cs="contextCount" />
            </div>
          </div>
          <p class="note">AI 回复节奏：限制每次最多回几条、延迟几秒再开始生成。</p>
        </div>

        <div class="group">
          <div class="sec-title">聊天工具 <span class="sec-en">TOOLS</span></div>
          <div class="card">
            <div class="row row-btn" data-tool="group">
              <div class="tile">${csIc('user')}</div>
              <div class="txt"><div class="t">群聊 / @成员</div><div class="s">创建群组，设置群名与世界观</div></div>
              <span class="chev">›</span>
            </div>
            <div class="row row-btn" data-tool="sticker">
              <div class="tile">${csIc('smile')}</div>
              <div class="txt"><div class="t">表情包</div><div class="s">自定义表情与释义，点按复制</div></div>
              <span class="chev">›</span>
            </div>
            <div class="row row-btn" data-tool="time">
              <div class="tile">${csIc('clock')}</div>
              <div class="txt"><div class="t">时间设置</div><div class="s">显示消息时间 · 角色日期感知</div></div>
              <span class="chev">›</span>
            </div>
            <div class="row row-btn" data-tool="vision">
              <div class="tile">${csIc('camera')}</div>
              <div class="txt"><div class="t">图片识别</div><div class="s">发送图片时交给模型理解</div></div>
              <span class="chev">›</span>
            </div>
          </div>
          <p class="note">这些工具也收录在「设置 → 功能与工具」里，可从任一处打开。</p>
        </div>

        <div class="group">
          <div class="sec-title">AI 回复 <span class="sec-en">AI REPLY</span></div>
          <div class="card">
            <div class="row row-quota">
              <div class="tile">${csIc('chat')}</div>
              <div class="txt"><div class="t">一条最多回复几条</div><div class="s">0 = AI 自定；1-20 = 硬上限</div></div>
              <input class="input quota-input" value="0" data-cs="maxSegments" />
            </div>
            <div class="row row-quota">
              <div class="tile">${csIc('clock')}</div>
              <div class="txt"><div class="t">延迟几秒后回</div><div class="s">0 = 立即；1-60 秒</div></div>
              <input class="input quota-input" value="0" data-cs="replyDelay" />
            </div>
          </div>
          <p class="note">条数与延迟只作用于本段对话的下一次回复。延迟期间三点「正在输入」动画持续显示。</p>
        </div>

        <div class="group">
          <div class="sec-title">双语翻译 <span class="sec-en">BILINGUAL</span></div>
          <div class="card">
            ${csRow('chat', '双语翻译总开关', '关掉后两个模式都不生效', '<input class="switch" type="checkbox" data-tr="transEnabled" />')}
            ${csRow('chat', '中文自动译为角色语言', '模式A · 发送前先翻译', '<input class="switch" type="checkbox" data-tr="transModeA" />')}
            ${csRow('doc', '气泡下显示原始中文', '方便核对模式A的译文', '<input class="switch" type="checkbox" data-tr="transShowOriginal" />')}
            <div class="row">
              <div class="tile">${csIc('settings')}</div>
              <div class="txt"><div class="t">目标语言</div><div class="s">模式A 发送用</div></div>
              <div class="sel-wrap"><select class="sel" data-tr-lang="global">${LANG_OPTIONS.map(o=>`<option value="${o.code}">${o.label}</option>`).join('')}</select><span class="chev"><svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg></span></div>
            </div>
            <div class="row">
              <div class="tile">${csIc('user')}</div>
              <div class="txt"><div class="t">当前角色语言</div><div class="s">可独立设置，留空跟随全局</div></div>
              <div class="sel-wrap"><select class="sel" data-tr-lang="persona"><option value="">跟随全局</option>${LANG_OPTIONS.map(o=>`<option value="${o.code}">${o.label}</option>`).join('')}</select><span class="chev"><svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg></span></div>
            </div>
            <div class="row">
              <div class="tile">${csIc('backup')}</div>
              <div class="txt"><div class="t">翻译缓存</div><div class="s"><span data-tr-cache-n>0</span> 条 · 相同文本不重复请求</div></div>
              <button class="btn btn-ghost btn-sm" data-tr-clear>清空</button>
            </div>
          </div>
          <p class="note">复用「设置 → 模型接口」里填的地址、Key 与模型；失败或 5 秒超时直接发原文，不阻塞聊天。</p>
        </div>

        <div class="group">
          <div class="sec-title">主动发信息 <span class="sec-en">PROACTIVE</span></div>
          <div class="card">
            ${csRow('bolt', '主动发信息总开关', '关掉后所有角色立刻静默', '<input class="switch" type="checkbox" data-pr="global" />')}
            ${csRow('bolt', '焦虑连发', '刚回复完没回，就追问 2-3 条', '<input class="switch" type="checkbox" data-ax="enabled" />')}
            <div class="row">
              <div class="tile">${csIc('bolt')}</div>
              <div class="txt"><div class="t">触发频率</div><div class="s">距上次用户消息的最小间隔</div></div>
              <div class="sel-wrap"><select class="sel" data-pr-freq="global">${proactive.FREQ_OPTIONS.map(o=>`<option value="${o.code}">${o.label}</option>`).join('')}</select><span class="chev"><svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg></span></div>
            </div>
            <div class="row">
              <div class="tile">${csIc('moon')}</div>
              <div class="txt"><div class="t">睡眠开始</div><div class="s">期间绝对静默</div></div>
              <input class="input pr-time" type="time" data-pr-time="start" value="02:00" />
            </div>
            <div class="row">
              <div class="tile">${csIc('sun')}</div>
              <div class="txt"><div class="t">睡眠结束</div><div class="s">跨夜同样生效</div></div>
              <input class="input pr-time" type="time" data-pr-time="end" value="08:00" />
            </div>
            <div class="row row-slider">
              <div class="tile">${csIc('hash')}</div>
              <div class="slider-main">
                <div class="slider-head"><div class="txt"><div class="t">每日上限</div><div class="s">一次主动来信计 1 条</div></div><output data-pr-max-out>10</output></div>
                <input class="range pr-range" type="range" min="1" max="30" value="10" data-pr-max />
                <div class="slider-scale"><span>1</span><span>15</span><span>30</span></div>
              </div>
            </div>
          </div>
          <p class="note">随机概率触发：基础 0.3，每次未触发 +0.15，上限 0.8 必发；用户回复后概率重置。连续 3 次没回不再递增，且与焦虑连发互斥。</p>
          <div class="card" data-pr-roles style="margin-top:14px"></div>
          <p class="note">每个角色可独立开关与频率；配置保存在本机 IndexedDB。</p>
        </div>

        <div class="group">
          <div class="sec-title">角色状态 <span class="sec-en">INNER STATE</span></div>
          <div class="card">
            ${csRow('heart', '状态面板总开关', '关掉后不再要求 AI 输出状态块', '<input class="switch" type="checkbox" data-st="enabled" />')}
            ${csRow('chevron', '默认折叠', '开=点头像只显示标题、好感度与最近变动', '<input class="switch" type="checkbox" data-st-inv="defaultOpen" />')}
            ${csRow('hash', '显示具体数值', '关=只看情绪和内心独白', '<input class="switch" type="checkbox" data-st="showValues" />')}
            ${csRow('user', '本角色显示状态卡', '关=这个角色点头像不弹面板', '<input class="switch" type="checkbox" data-st-role="1" />')}
            ${csRow('sparkle', '内心档案', '状态链 · 心声流 · 状态区三态', '<span class="chev" data-ia-open>›</span>')}
          </div>
          <p class="note">状态只在点击聊天界面头像时查看完整心声状态栏，对话流里不显示卡片。状态值存在本机 IndexedDB，每轮对话后更新；长时间不互动会按每天 -2~-5 被动衰减。</p>
        </div>

        <div class="group">
          <div class="sec-title">提示词 <span class="sec-en">PROMPT</span></div>
          <div class="prompt-box">
            <textarea placeholder="写点什么…" data-cs-prompt></textarea>
            <div class="prompt-foot"><span class="prompt-len" data-cs-prompt-len>0 字</span><button class="btn btn-sm" data-cs-prompt-save>保存</button></div>
          </div>
          <div class="dyn" data-cs-preset>当前预设：微信体沉浸式聊天</div>
        </div>

        <div class="group">
          <div class="sec-title">数据 <span class="sec-en">DATA</span></div>
          <div class="card">
            ${csRow('download', '导出这段聊天', '存为本地文件', '<span class="chev" data-cs-export>›</span>')}
            ${csRow('upload', '导入聊天记录', '从备份恢复', '<span class="chev" data-cs-import>›</span>')}
            ${csRow('star', '收藏的消息', '<span data-fav-sub>本段 0 条</span>', '<span class="val" data-fav-count>0 条</span><span class="chev" data-fav-open>›</span>')}
          </div>
          <p class="err"></p><p class="ok"></p>
          <p class="status" data-cs-data-status>导出 / 导入只作用于当前这段对话。</p>
        </div>

        <div class="reset-card">
          <div><strong>恢复默认</strong><p>把这段聊天的外观与提示词恢复为初始状态。</p><div id="reset-status"></div></div>
          <div class="acts"><button class="btn btn-reset" data-cs-reset>恢复默认</button></div>
        </div>

        <!-- 收藏列表：长按气泡收藏后，从这里统一查看 / 定位 / 取消 -->
        <div class="cs-fav-layer" data-fav-layer>
          <div class="cs-fav-mask" data-fav-close></div>
          <div class="cs-fav-sheet">
            <div class="cs-fav-head">
              <div><h2>收藏的消息</h2><p data-fav-total>共 0 条</p></div>
              <button class="cs-fav-export" data-fav-export>导出</button>
              <button class="icon-btn" data-fav-close aria-label="关闭">×</button>
            </div>
            <div class="cs-fav-tabs"><button class="on" data-fav-tab="chat">本段对话</button><button data-fav-tab="all">全部</button></div>
            <div class="cs-fav-list" data-fav-list></div>
          </div>
        </div>
      </div>
    </div>

    <dialog class="sheet">
      <div class="sheet-head"><div><h2>选择壁纸</h2><p>网格 / 圆点 / 纯黑 / 照片</p></div><button class="icon-btn" data-cs-wall-close>${csIc('back')}</button></div>
      <div class="sheet-body">
        <div class="label">WALLPAPER</div>
        <div class="wp-grid">
          <button class="wp-opt" data-wall="default" aria-pressed="true"><span class="wp-thumb t-default"></span>默认</button>
          <button class="wp-opt" data-wall="grid"><span class="wp-thumb t-grid"></span>网格</button>
          <button class="wp-opt" data-wall="dots"><span class="wp-thumb t-dots"></span>圆点</button>
          <button class="wp-opt" data-wall="ink"><span class="wp-thumb t-ink"></span>纯黑</button>
          <button class="wp-opt" data-wall="photo"><span class="wp-thumb t-default"></span>照片</button>
        </div>
        <div class="wp-upload"><button class="btn btn-soft btn-sm" data-cs-wall-upload>选择照片</button><span class="wp-file-name" data-cs-wall-file>未选择文件</span></div>
      </div>
      <div class="wp-foot"><button class="btn btn-ghost" data-cs-wall-cancel>取消</button><button class="btn" data-cs-wall-apply>应用</button></div>
    </dialog>
  </div>
</div>`;

// 三点聊天设置页：双语翻译开关接线（系统设置 App 里不放入口）。
// 复用 chat-settings.css 的 .switch / .sel，配置走 translation.js 的 kv，即改即存。
export function wireChatSettings(body, chat) {
  const cfg = getTransConfig();
  body.querySelectorAll('[data-tr]').forEach(sw => {
    sw.checked = !!cfg[sw.dataset.tr];
    sw.addEventListener('change', async () => {
      await setTransConfig({ [sw.dataset.tr]: sw.checked });
      toast(sw.checked ? '已开启' : '已关闭');
    });
  });
  const langSel = body.querySelector('[data-tr-lang="global"]');
  if (langSel) {
    langSel.value = cfg.transTargetLang;
    langSel.addEventListener('change', async () => {
      await setTransConfig({ transTargetLang: langSel.value });
      toast('目标语言：' + langLabel(langSel.value));
    });
  }
  const pSel = body.querySelector('[data-tr-lang="persona"]');
  if (pSel) {
    const pid = chat?.personaId || '';
    pSel.value = (pid && cfg.personaLangs?.[pid]) || '';
    pSel.addEventListener('change', async () => {
      if (!pid) { toast('这段对话没有绑定角色', 2200, 'error'); pSel.value = ''; return; }
      const next = { ...(cfg.personaLangs || {}) };
      if (pSel.value) next[pid] = pSel.value; else delete next[pid];
      await setTransConfig({ transPersonaLangs: next });
      cfg.personaLangs = next;
      toast(pSel.value ? '已设为' + langLabel(pSel.value) : '已跟随全局');
    });
  }
  const cacheN = body.querySelector('[data-tr-cache-n]');
  const upd = async () => { if (cacheN) cacheN.textContent = String(await translationCacheSize()); };
  upd();
  body.querySelector('[data-tr-clear]')?.addEventListener('click', async () => {
    await store.clear('translations');
    await upd();
    toast('翻译缓存已清空');
  });
}

// 三点聊天设置页：主动发信息设置接线（入口同样不放系统设置）。
// 全局参数写 proactiveGlobal，每个角色独立配置写 proactiveConfigs。
export function wireProactiveSettings(body) {
  const P = proactive;
  const g = P.getGlobalSettings();
  const gl = body.querySelector('[data-pr="global"]');
  if (gl) {
    gl.checked = P.getGlobalEnabled();
    gl.addEventListener('change', async () => {
      await P.setGlobalEnabled(gl.checked);
      toast(gl.checked ? '已开启主动发信息' : '已关闭所有主动发信息');
    });
  }
  const freq = body.querySelector('[data-pr-freq="global"]');
  if (freq) {
    freq.value = g.frequency;
    freq.addEventListener('change', async () => {
      await P.applyGlobalSettings({ frequency: freq.value });
      body.querySelectorAll('[data-pr-role-freq]').forEach(x => { if (!x.dataset.custom) x.value = freq.value; });
      toast('频率：' + P.FREQ[freq.value].label);
    });
  }
  body.querySelectorAll('[data-pr-time]').forEach(inp => {
    const key = inp.dataset.prTime === 'start' ? 'sleepStart' : 'sleepEnd';
    inp.value = g[key];
    inp.addEventListener('change', async () => {
      await P.applyGlobalSettings({ [key]: inp.value });
      toast(key === 'sleepStart' ? '睡眠开始 ' + inp.value : '睡眠结束 ' + inp.value);
    });
  });
  const max = body.querySelector('[data-pr-max]'), maxOut = body.querySelector('[data-pr-max-out]');
  if (max) {
    max.value = g.maxDailyMessages;
    const paint = () => { if (maxOut) maxOut.textContent = max.value; max.style.setProperty('--fill', ((max.value - 1) / 29 * 100) + '%'); };
    paint();
    max.addEventListener('input', paint);
    max.addEventListener('change', async () => { await P.applyGlobalSettings({ maxDailyMessages: Number(max.value) }); toast('每日上限 ' + max.value + ' 条'); });
  }
  const box = body.querySelector('[data-pr-roles]');
  if (box) {
    store.getAll('personas').then(ps => {
      box.innerHTML = `<div class="row"><div class="txt"><div class="t">每个角色独立设置</div><div class="s">${ps.length ? ps.length + ' 个角色' : '暂无角色，使用当前对话'}</div></div></div>`;
      const roles = ps.length ? ps.map(p => ({ id: p.id, name: p.name || '未命名角色' })) : [];
      if (!roles.length) roles.push({ id: (P.allConfigs() && Object.keys(P.allConfigs())[0]) || '__default__', name: '当前对话' });
      roles.forEach(r => {
        const c = P.getConfigFor(r.id);
        const row = el('div', { class: 'row' });
        const opts = P.FREQ_OPTIONS.map(o => `<option value="${o.code}"${o.code === c.frequency ? ' selected' : ''}>${o.label}</option>`).join('');
        row.innerHTML = `
          <div class="tile">${csIc('user')}</div>
          <div class="txt"><div class="t">${escapeHtml(r.name)}</div><div class="s">独立开关与频率</div></div>
          <select class="sel" data-pr-role-freq="${escapeHtml(r.id)}" style="max-width:120px;font-size:12px;padding:0 28px 0 12px">${opts}</select>
          <input class="switch" type="checkbox" data-pr-role-enabled="${escapeHtml(r.id)}" />`;
        const en = row.querySelector('[data-pr-role-enabled]');
        en.checked = !!c.enabled;
        en.addEventListener('change', async () => { await P.setConfigFor(r.id, { enabled: en.checked }); toast(en.checked ? '已开启 ' + r.name : '已关闭 ' + r.name); });
        const f = row.querySelector('[data-pr-role-freq]');
        f.addEventListener('change', async () => { f.dataset.custom = '1'; await P.setConfigFor(r.id, { frequency: f.value, freqCustom: true }); toast(r.name + '：' + P.FREQ[f.value].label); });
        box.append(row);
      });
    }).catch(() => {});
  }
}

// 三点聊天设置页：角色状态面板设置接线（入口同样不放系统设置）。
export function wireStateSettings(body, chat) {
  const S = characterState;
  const cfg = S.getSettings();
  body.querySelectorAll('[data-st]').forEach(sw => {
    sw.checked = !!cfg[sw.dataset.st];
    sw.addEventListener('change', async () => {
      await S.setSettings({ [sw.dataset.st]: sw.checked });
      toast(sw.checked ? '已开启' : '已关闭');
    });
  });
  // 「默认折叠」是反向开关：勾上=defaultOpen 为 false
  body.querySelectorAll('[data-st-inv]').forEach(sw => {
    sw.checked = !cfg[sw.dataset.stInv];
    sw.addEventListener('change', async () => {
      await S.setSettings({ [sw.dataset.stInv]: !sw.checked });
      toast(sw.checked ? '已开启' : '已关闭');
    });
  });
  // 每角色独立显隐
  body.querySelectorAll('[data-st-role]').forEach(sw => {
    const rid = chat?.personaId || chat?.id || '';
    sw.checked = S.isRoleVisible(rid);
    sw.addEventListener('change', () => {
      S.setRoleVisible(rid, sw.checked);
      toast(sw.checked ? '已显示' : '已隐藏');
    });
  });
}

// ===== 收藏列表：长按气泡收藏后，在三点设置页「数据」分组统一查看 / 定位 / 取消 =====
export function wireFavorites(body, chat, currentChatId = '') {
  const cid = chat?.id || currentChatId || '';
  const layer = body.querySelector('[data-fav-layer]');
  if (!layer) return;
  // 浮层跳出 .chat-settings 作用域，挂在滚动容器 .more-body 上，覆盖整个可视区
  body.append(layer);
  const list = layer.querySelector('[data-fav-list]');
  const sub = body.querySelector('[data-fav-sub]');
  const countEl = body.querySelector('[data-fav-count]');
  const totalEl = layer.querySelector('[data-fav-total]');
  let tab = 'chat';
  let items = [];

  const load = async () => {
    const ids = store.kvGet('favoriteMessages', []) || [];
    let all = [], chats = [];
    try { [all, chats] = await Promise.all([store.getAll('messages'), store.getAll('chats')]); } catch (_) {}
    const map = new Map(all.map(m => [m.id, m]));
    const alive = ids.filter(id => map.has(id));
    if (alive.length !== ids.length) await store.kvSet('favoriteMessages', alive);
    items = alive.map(id => {
      const m = map.get(id);
      const c = chats.find(x => x.id === m.chatId);
      return { m, chat: c, name: c?.title || '对话', mine: m.role === 'user' };
    }).sort((a, b) => (b.m.createdAt || 0) - (a.m.createdAt || 0));
    return items;
  };

  const paint = async () => {
    await load();
    const own = items.filter(x => x.m.chatId === cid);
    const shown = tab === 'chat' ? own : items;
    if (sub) sub.textContent = `本段 ${own.length} 条 · 全部 ${items.length} 条`;
    if (countEl) countEl.textContent = `${own.length} 条`;
    if (totalEl) totalEl.textContent = tab === 'chat' ? `本段共 ${own.length} 条` : `共 ${items.length} 条`;
    layer.querySelectorAll('[data-fav-tab]').forEach(b => b.classList.toggle('on', b.dataset.favTab === tab));
    if (!shown.length) {
      list.innerHTML = '<div class="cs-fav-empty">还没有收藏的消息<br>长按一条气泡，选「★ 收藏」</div>';
      return;
    }
    list.innerHTML = shown.map(({ m, name, mine }) => {
      const q = m.extra?.quote;
      const quote = q ? `<div class="cs-fav-quote">↩ ${escapeHtml(q.name || '引用')}：${escapeHtml(String(q.content || '').slice(0, 40))}</div>` : '';
      return `<div class="cs-fav-row" data-fav-id="${escapeHtml(m.id)}">
        <div class="cs-fav-meta"><span>${escapeHtml(name)} · ${mine ? '我' : 'TA'}</span><span>${fmtTime(m.createdAt)}</span></div>
        <div class="cs-fav-text">${escapeHtml(String(m.content || ''))}</div>
        ${quote}
        <div class="cs-fav-acts"><button data-fav-go>定位到聊天</button><button data-fav-unfav>取消收藏</button></div>
      </div>`;
    }).join('');
  };

  const open = async () => {
    await paint();
    // 精确对齐当前滚动位置的可视区，弹层不会随长设置页滚走
    layer.style.top = body.scrollTop + 'px';
    layer.style.height = body.clientHeight + 'px';
    layer.classList.add('on'); body.classList.add('fav-open');
  };
  const close = () => { layer.classList.remove('on'); body.classList.remove('fav-open'); };

  body.querySelectorAll('[data-fav-open]').forEach(n => n.addEventListener('click', open));
  layer.querySelectorAll('[data-fav-close]').forEach(n => n.addEventListener('click', close));
  layer.querySelectorAll('[data-fav-tab]').forEach(b => b.addEventListener('click', async () => { tab = b.dataset.favTab; await paint(); }));
  layer.querySelector('[data-fav-export]')?.addEventListener('click', async () => {
    await load();
    const shown = tab === 'chat' ? items.filter(x => x.m.chatId === cid) : items;
    const r = window.pbExtras?.exportFavorites?.(shown, 'txt');
    toast(r ? `已导出 ${r.count} 条收藏` : '导出暂不可用');
  });
  list.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-fav-go], [data-fav-unfav]');
    if (!btn) return;
    const id = btn.closest('[data-fav-id]')?.dataset.favId;
    const item = items.find(x => x.m.id === id);
    if (!item) return;
    if (btn.hasAttribute('data-fav-go')) {
      close();
      window.dispatchEvent(new CustomEvent('favorite-locate', { detail: { chatId: item.m.chatId, msgId: id } }));
    } else {
      const favs = store.kvGet('favoriteMessages', []) || [];
      await store.kvSet('favoriteMessages', favs.filter(x => x !== id));
      const foot = document.querySelector(`#chatWrap [data-msg-id="${CSS.escape(id)}"] .msg-footer`);
      if (foot) foot.textContent = fmtTime(item.m.createdAt);
      emitFavChanged(); await paint(); toast('已取消收藏');
    }
  });
  window.addEventListener('favorite-changed', () => { if (body.isConnected) paint(); });
  paint();
}

// ===== 三点聊天设置页：其余控件逐项接入 =====
// 外观 / 聊天 / 提示词 / 数据 / 恢复默认 全部按 chatId 独立存 kv.chatPrefs，改动即存、预览与聊天页同步。
export async function wireChatDesignSettings(body, chat, ctx, page, currentChatId = '') {
  const CP = chatPrefs;
  const cid = chat?.id || currentChatId || '';
  let prefs = CP.getChatPrefs(cid);
  // 实时渲染已统一交给 js/live-render.js：控件只 commit，总线一次 tick 同时刷新
  // 预览 / 真实聊天页 / 状态面板 / 内心档案 / 体系子页 / 请求快照；不再各自轮询或局部改 DOM。
  window.pbLive?.setContext?.({ chatId: cid, roleId: chat?.personaId || cid, sessionId: cid });
  // 多 AI：最近聊天的这个人，就是其他 App（查手机 / 线下 / 购物 / 便签…）默认看的对象
  if (chat?.personaId) window.pbSystemCtx = { ...(window.pbSystemCtx || {}), roleId: chat.personaId, sessionId: cid, personaName: chat.title || '' };
  const refresh = () => window.pbLive?.signal?.('prefs', { chatId: cid });
  const followMessages = () => window.pbLive?.signal?.('message', { chatId: cid });
  const syncChat = () => window.pbLive?.signal?.('prefs', { chatId: cid });
  // 导入备份后：状态表可能整体换掉，重挂面板并刷新预览，避免面板卡在旧的 0 值
  const afterImport = async () => {
    prefs = CP.getChatPrefs(cid);
    refresh(); syncChat(); followMessages();
    try {
      const st = await characterState.ensureState(chat.personaId || cid);
      const host = body.querySelector('.state-panel');
      if (host && st) {
        const scfg = characterState.getSettings();
        // 最近心声是第二段 .inner p（第一段是内心独白）；按 label 精确定位更稳
        const inners = [...host.querySelectorAll('.inner')];
        const thoughtNode = inners.find(n => /最近心声/.test(n.textContent))?.querySelector('p');
        host.replaceWith(characterState.renderStatePanel(st, {
          thought: thoughtNode?.textContent || '',
          showValues: scfg.showValues !== false, collapsed: !scfg.defaultOpen,
        }));
      }
    } catch (_) {}
  };
  // 导入 / 重播种后只做「面板实体重建」这一件总线管不了的事，其余渲染由总线 tick 统一完成
  const ac = new AbortController();
  window.addEventListener('pb:data-imported', afterImport, { signal: ac.signal });
  window.addEventListener('pb:states-reseeded', afterImport, { signal: ac.signal });
  body.addEventListener('__destroy', () => ac.abort(), { once: true });
  // 内心档案（自创弹层）：状态链 / 心声流 / 状态区三态
  body.querySelector('[data-ia-open]')?.closest('.row')?.addEventListener('click', () => {
    window.pbOpenInnerArchive?.({ roleId: chat.personaId || cid, sessionId: cid, chatName: chat.title || chat.name || '' });
  });
  const save = async (patch, msg) => {
    // 统一提交：落库 + 广播 + 全端实时渲染（预览与聊天页同一 tick，不再「不一样」）
    prefs = await (window.pbLive?.commit?.(cid, patch, { msg }) || CP.setChatPrefs(cid, patch));
    if (msg) toast(msg);
    return prefs;
  };

  // ---- ⓪ 焦虑连发总开关 ----
  const axSw = body.querySelector('[data-ax="enabled"]');
  if (axSw) {
    axSw.checked = !!anxiety.getSettings().enabled;
    axSw.addEventListener('change', async () => {
      await anxiety.setSettings({ enabled: axSw.checked });
      if (!axSw.checked) anxiety.stop();
      toast(axSw.checked ? '已开启焦虑连发' : '已关闭焦虑连发');
    });
  }

  // ---- 玻璃气泡开关（全局 kv chatGlass，默认开；2026-12-27 用户要求放进聊天设置）----
  const ggSw = body.querySelector('[data-gg-chat]');
  if (ggSw) {
    ggSw.checked = store.kvGet('chatGlass', true) !== false;
    ggSw.addEventListener('change', async () => {
      await store.kvSet('chatGlass', ggSw.checked);
      const wrap = document.getElementById('chatWrap');
      import('../../system/global-glass.js?v=20261228045055').then(G => ggSw.checked ? G.mountChat(wrap) : G.unmountChat(wrap)).catch(() => {});
      toast(ggSw.checked ? '玻璃气泡已开启' : '玻璃气泡已关闭');
    });
  }

  // ---- ① 外观 / 聊天：开关、下拉、输入 ----
  const fill = () => {
    body.querySelectorAll('[data-cs]').forEach(node => {
      const k = node.dataset.cs, v = prefs[k];
      if (node.type === 'checkbox') node.checked = !!v;
      else node.value = v ?? '';
    });
  };
  fill();
  body.querySelectorAll('[data-cs]').forEach(node => {
    const k = node.dataset.cs;
    const commit = async () => {
      let v = node.type === 'checkbox' ? node.checked : node.value;
      if (k === 'contextCount') {
        v = Math.max(1, Math.min(100, Number(v) || 20));
        node.value = String(v);
      } else if (k === 'maxSegments') {
        const n = Number(v);
        v = v === '' || !Number.isFinite(n) ? 0 : Math.max(0, Math.min(20, Math.round(n)));
        node.value = String(v);
      } else if (k === 'replyDelay') {
        const n = Number(v);
        v = v === '' || !Number.isFinite(n) ? 0 : Math.max(0, Math.min(60, Math.round(n)));
        node.value = String(v);
      }
      await save({ [k]: v });
      if (k === 'contextCount') toast('上下文条数 ' + v + ' 条');
      else if (k === 'maxSegments') toast(v ? '每条消息最多回 ' + v + ' 条' : '条数交回 AI 自定');
      else if (k === 'replyDelay') toast(v ? '延迟 ' + v + ' 秒后回复' : '已改为立即回复');
      else if (k === 'remark') toast(v ? '备注名已设为「' + v + '」' : '已恢复角色名');
      else if (k === 'darkBubble') toast(v ? '已切深色气泡' : '已切黑白气泡');
      else if (k === 'offlineMode') toast(v ? '已转到线下模式' : '已回到线上聊天');
      else if (k === 'bubbleShape') toast('气泡样式：' + CP.SHAPE_LABELS[v]);
    };
    node.addEventListener(node.tagName === 'SELECT' || node.type === 'checkbox' ? 'change' : 'change', commit);
  });

  // ---- ② 聊天字号滑块 ----
  const font = body.querySelector('[data-cs-font]'), fontOut = body.querySelector('[data-cs-font-out]');
  if (font) {
    font.value = prefs.fontSize;
    const paint = () => {
      if (fontOut) fontOut.textContent = font.value;
      font.style.setProperty('--fill', ((font.value - 12) / 8 * 100) + '%');
      body.querySelector('.chat-settings')?.style.setProperty('--chat-font', font.value + 'px');
    };
    paint();
    font.addEventListener('input', () => { paint(); window.pbLive?.commitLive?.(cid, { fontSize: Number(font.value) }); });
    font.addEventListener('change', async () => { await save({ fontSize: Number(font.value) }); toast('聊天字号 ' + font.value); });
  }

  // ---- ③ 壁纸：行 + 弹层（4 选项 / 选照片 / 取消 / 应用）----
  const dlg = body.querySelector('dialog.sheet');
  let wallDraft = prefs.wallpaper, wallMediaId = '';
  const wallMask = el('div', { class: 'cs-wall-mask' });
  if (dlg) { dlg.parentNode.insertBefore(wallMask, dlg); wallMask.append(dlg); }
  const syncWallOpts = () => {
    body.querySelectorAll('[data-wall]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.wall === wallDraft)));
    const f = body.querySelector('[data-cs-wall-file]');
    if (f) f.textContent = wallDraft === 'photo' ? (wallMediaId ? '已选择照片' : '未选择文件') : '未选择文件';
  };
  const openWall = () => {
    wallDraft = prefs.wallpaper; wallMediaId = '';
    syncWallOpts();
    wallMask.classList.add('on');
    dlg?.setAttribute('open', '');
  };
  const closeWall = () => { wallMask.classList.remove('on'); dlg?.removeAttribute('open'); };
  const wallRow = body.querySelector('[data-wall-val]')?.closest('.row');
  wallRow?.addEventListener('click', openWall);
  body.querySelector('[data-cs-wall-close]')?.addEventListener('click', closeWall);
  body.querySelector('[data-cs-wall-cancel]')?.addEventListener('click', closeWall);
  wallMask.addEventListener('click', (e) => { if (e.target === wallMask) closeWall(); });
  body.querySelectorAll('[data-wall]').forEach(b => b.addEventListener('click', () => {
    wallDraft = b.dataset.wall; syncWallOpts();
    if (wallDraft === 'photo') body.querySelector('[data-cs-wall-upload]')?.click();
  }));
  body.querySelector('[data-cs-wall-upload]')?.addEventListener('click', async () => {
    const f = await pickChatBgFile();
    if (f) { wallMediaId = f; wallDraft = 'photo'; syncWallOpts(); }
  });
  body.querySelector('[data-cs-wall-apply]')?.addEventListener('click', async () => {
    await save({ wallpaper: wallDraft, wallpaperMediaId: wallDraft === 'photo' ? (wallMediaId || prefs.wallpaperMediaId) : '' });
    const wv = body.querySelector('[data-wall-val]'); if (wv) wv.textContent = CP.WALL_LABELS[wallDraft];
    closeWall(); toast('聊天壁纸：' + CP.WALL_LABELS[wallDraft]);
  });

  // ---- ④ 语音卡样式：点行循环 ----
  const voiceRow = body.querySelector('[data-voice-val]')?.closest('.row');
  const voiceOrder = ['ipod', 'vinyl', 'note', 'plain'];
  voiceRow?.addEventListener('click', async () => {
    const next = voiceOrder[(voiceOrder.indexOf(prefs.voiceStyle) + 1) % voiceOrder.length];
    await save({ voiceStyle: next });
    toast('语音卡样式：' + CP.VOICE_LABELS[next]);
  });

  // ---- ⑤ 提示词：字数 / 保存 / 当前预设 ----
  const pTa = body.querySelector('[data-cs-prompt]'), pLen = body.querySelector('[data-cs-prompt-len]');
  if (pTa) {
    pTa.value = prefs.prompt || '';
    const cnt = () => { if (pLen) pLen.textContent = (pTa.value || '').length + ' 字'; };
    cnt();
    pTa.addEventListener('input', cnt);
    body.querySelector('[data-cs-prompt-save]')?.addEventListener('click', async () => {
      await save({ prompt: pTa.value });
      toast('提示词已保存，下轮回复生效');
    });
  }
  const preset = body.querySelector('[data-cs-preset]');
  if (preset) preset.textContent = '当前预设：' + (prefs.preset || CP.DEFAULT_PREFS.preset);

  // ---- ⑥ 数据：导出 / 导入这段聊天 ----
  const statusEl = body.querySelector('[data-cs-data-status]');
  body.querySelector('[data-cs-export]')?.closest('.row')?.addEventListener('click', async () => {
    try {
      const msgs = (await store.getByIndex('messages', 'chatId', cid)).sort((a, b) => a.createdAt - b.createdAt);
      const c = (await store.getAll('chats')).find(x => x.id === cid) || null;
      const payload = { type: 'xiaoshouji-chat-export', version: 1, exportedAt: Date.now(), chat: c, messages: msgs, prefs };
      const url = URL.createObjectURL(new Blob([JSON.stringify(payload)], { type: 'application/json' }));
      const a = el('a', { href: url, download: `聊天-${(c?.title || '对话').replace(/[\\/:*?"<>|]/g, '')}-${Date.now()}.json` });
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      if (statusEl) statusEl.textContent = `已导出 ${msgs.length} 条消息`;
      toast('已导出这段聊天');
    } catch (e) { toast('导出失败：' + (e.message || e)); }
  });
  body.querySelector('[data-cs-import]')?.closest('.row')?.addEventListener('click', () => {
    const inp = el('input', { type: 'file', accept: '.json,application/json' });
    inp.style.display = 'none'; document.body.append(inp);
    inp.addEventListener('change', async () => {
      const f = inp.files?.[0]; inp.remove();
      if (!f) return;
      try {
        const d = JSON.parse(await f.text());
        if (d.type !== 'xiaoshouji-chat-export' || !Array.isArray(d.messages)) { toast('不是本工程的聊天备份'); return; }
        const exist = await store.getByIndex('messages', 'chatId', cid);
        let n = 0;
        for (const m of d.messages) {
          const dup = exist.some(x => x.content === m.content && Math.abs((x.createdAt || 0) - (m.createdAt || 0)) < 1000);
          if (dup) continue;
          await store.put('messages', { ...m, id: store.uid(), chatId: cid });
          n++;
        }
        if (d.chat) await store.put('chats', { ...(await store.getAll('chats')).find(x => x.id === cid) || {}, ...d.chat, id: cid });
        if (statusEl) statusEl.textContent = `已导入 ${n} 条消息`;
        toast(`已导入 ${n} 条消息，返回聊天可见`);
        emitMsgChange(cid);
        window.dispatchEvent(new CustomEvent('chat-imported', { detail: { chatId: cid } }));
      } catch (e) { toast('导入失败：文件无法解析'); }
    });
    inp.click();
  });

  // ---- ⑦ 恢复默认 ----
  body.querySelector('[data-cs-reset]')?.addEventListener('click', async () => {
    const ok = await ctx.confirm('恢复默认？', '这段聊天的外观、提示词与聊天项会回到初始状态（聊天记录不动）。', { okText: '恢复默认' });
    if (!ok) return;
    prefs = await CP.clearChatPrefs(cid);
    fill();
    if (font) { font.value = prefs.fontSize; font.dispatchEvent(new Event('input')); }
    if (pTa) { pTa.value = ''; pTa.dispatchEvent(new Event('input')); }
    const wv = body.querySelector('[data-wall-val]'); if (wv) wv.textContent = '默认';
    await refresh(); syncChat();
    window.dispatchEvent(new CustomEvent('chat-prefs-changed', { detail: { chatId: cid } }));
    const rs = body.querySelector('#reset-status'); if (rs) rs.textContent = '已恢复默认';
    toast('已恢复默认');
  });

  await refresh(); syncChat();
}

// 壁纸选照片：压缩后存 media，返回 mediaId
export async function pickChatBgFile() {
  return new Promise((resolve) => {
    const input = el('input', { type: 'file', accept: 'image/*' });
    input.style.display = 'none'; document.body.append(input);
    input.addEventListener('change', async () => {
      const f = input.files?.[0]; input.remove();
      if (!f) return resolve('');
      try {
        const blob = await new Promise((resolve, reject) => {
          const rd = new FileReader();
          rd.onload = () => {
            const img = new Image();
            img.onload = () => {
              const scale = Math.min(1, 1000 / Math.max(img.width, img.height));
              const cv = document.createElement('canvas');
              cv.width = Math.round(img.width * scale); cv.height = Math.round(img.height * scale);
              cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
              cv.toBlob(x => x ? resolve(x) : reject(new Error('toBlob')), 'image/webp', 0.82);
            };
            img.onerror = reject; img.src = rd.result;
          };
          rd.onerror = reject; rd.readAsDataURL(f);
        });
        const id = await store.saveMedia(blob, 'chat-wallpaper', blob.type || 'image/webp');
        toast('照片已选择，点「应用」生效');
        resolve(id);
      } catch (_) { toast('图片读取失败'); resolve(''); }
    });
    input.click();
  });
}

