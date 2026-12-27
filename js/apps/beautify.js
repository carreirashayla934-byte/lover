// 美化：主题壁纸（浅/深/暖）+ 玻璃风格 + 全局液态 + 图标大小 + 桌面/锁屏自定义壁纸。
// 界面与类名来自用户提供的「小手机美化-主题与壁纸.html」，CSS 在 css/beautify.css（作用域 .app-beautify）。
// 功能沿用站点已有能力：kv + applyWallpaper / glass / saveMedia / applyDeskWp。界面与样式来自用户 CSS。
import { toast } from '../ui.js?v=20261227225816';
import { kvGet, kvSet, saveMedia, getMedia } from '../store.js?v=20261227225816';
import { getGlassStyle, isLiquidGlobal, setGlassStyle, setLiquidGlobal, getGlassTex, setGlassTex } from '../glass.js?v=20261227225816';
import { getIconSize, applyIconSize, setIconSize } from '../icon-size.js?v=20261227225816';

export const id = 'beautify';
export const name = '美化';
export const iconName = 'sparkle';

const TEMPLATE = `<div class="btf-page">


  <div class="content" id="scrollArea"><div class="blobs" aria-hidden="true"></div>

    <!-- 实时预览 -->
    <section class="hero" data-hero aria-label="实时预览">
      <div class="hero-head">
        <span class="k">实时预览</span>
        <div class="seg" role="group" aria-label="预览视图">
          <button type="button" data-view="home" aria-pressed="true">桌面</button>
          <button type="button" data-view="lock" aria-pressed="false">锁屏</button>
        </div>
      </div>
      <div class="screen" id="preview" data-view="home" data-primary-task>
        <div class="pv-wall"></div>
        <svg class="pv-deco" viewBox="0 0 320 320" preserveAspectRatio="none" aria-hidden="true">
          <circle cx="48" cy="34" r="104" fill="rgba(255,255,255,.06)"/>
          <circle cx="288" cy="292" r="130" fill="rgba(255,255,255,.05)"/>
        </svg>
        <div class="pv-home" id="pvHome">
          <div class="pv-icons" id="pvIcons">
            <span class="pv-ic"></span><span class="pv-ic"></span><span class="pv-ic"></span><span class="pv-ic"></span>
            <span class="pv-ic"></span><span class="pv-ic"></span><span class="pv-ic"></span><span class="pv-ic"></span>
            <span class="pv-ic"></span><span class="pv-ic"></span><span class="pv-ic"></span><span class="pv-ic"></span>
          </div>
          <div class="pv-card glassable">
            <span class="g-pill">GLASS</span>
            <span class="lines"><i></i><i></i></span>
          </div>
        </div>
        <div class="pv-lock" id="pvLock">
          <div class="lock-time">11:11</div>
          <div class="lock-date">12月14日 周一</div>
          <div class="lock-actions">
            <span><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="3.2"/><path d="M12 4v2M12 18v2M4 12h2M18 12h2"/></svg></span>
            <span><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.2l1-1.6h6.6l1 1.6h1.2A2.5 2.5 0 0 1 20 8.5v8A2.5 2.5 0 0 1 17.5 19h-11A2.5 2.5 0 0 1 4 16.5z"/><circle cx="12" cy="12.5" r="3"/></svg></span>
          </div>
        </div>
      </div>

      <!-- 图标大小：紧贴预览 -->
      <div class="size-block glassable">
        <div class="size-top">
          <label for="rIcon">图标大小</label>
          <output id="oIcon" for="rIcon">46 px</output>
        </div>
        <input type="range" id="rIcon" min="34" max="58" step="1" value="46">
      </div>
    </section>

    <!-- 主题壁纸 -->
    <section class="sec" aria-labelledby="sec-theme">
      <div class="sec-head"><h2 id="sec-theme">主题壁纸</h2><span class="sec-tag" aria-hidden="true">THEMES</span></div>
      <div class="opt-grid" role="radiogroup" aria-labelledby="sec-theme">
        <button type="button" role="radio" aria-checked="true" class="opt theme-card" data-theme="light">
          <span class="mini mini-light" aria-hidden="true"><i></i><i></i><i></i></span>
          <span class="opt-meta"><span class="opt-name">浅色</span><span class="opt-en">LIGHT</span></span>
          <span class="tick" aria-hidden="true"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5 10 17.5 19 7"/></svg></span>
        </button>
        <button type="button" role="radio" aria-checked="false" class="opt theme-card" data-theme="dark">
          <span class="mini mini-dark" aria-hidden="true"><i></i><i></i><i></i></span>
          <span class="opt-meta"><span class="opt-name">深色</span><span class="opt-en">DARK</span></span>
          <span class="tick" aria-hidden="true"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5 10 17.5 19 7"/></svg></span>
        </button>
        <button type="button" role="radio" aria-checked="false" class="opt theme-card" data-theme="warm">
          <span class="mini mini-warm" aria-hidden="true"><i></i><i></i><i></i></span>
          <span class="opt-meta"><span class="opt-name">暖色</span><span class="opt-en">WARM</span></span>
          <span class="tick" aria-hidden="true"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5 10 17.5 19 7"/></svg></span>
        </button>
      </div>
    </section>

    <!-- 玻璃风格 -->
    <section class="sec" aria-labelledby="sec-glass">
      <div class="sec-head"><h2 id="sec-glass">玻璃风格</h2><span class="sec-tag" aria-hidden="true">GLASS</span></div>
      <div class="opt-grid" role="radiogroup" aria-labelledby="sec-glass">
        <button type="button" role="radio" aria-checked="true" class="opt glass-card" data-glass="liquid">
          <span class="mini mini-glass" aria-hidden="true"><span class="g-pill">GLASS</span></span>
          <span class="opt-meta"><span class="opt-name">透明液态</span><span class="opt-en">LIQUID GLASS</span></span>
          <span class="tick" aria-hidden="true"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5 10 17.5 19 7"/></svg></span>
        </button>
        <button type="button" role="radio" aria-checked="false" class="opt glass-card" data-glass="webgl">
          <span class="mini mini-webgl" aria-hidden="true"><span class="g-pill">GLASS</span></span>
          <span class="opt-meta"><span class="opt-name">折射玻璃</span><span class="opt-en">WEBGL</span></span>
          <span class="tick" aria-hidden="true"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5 10 17.5 19 7"/></svg></span>
        </button>
      </div>
    </section>

    <!-- 玻璃质感（全局） -->
    <section class="sec" aria-labelledby="sec-tex">
      <div class="sec-head"><h2 id="sec-tex">玻璃主题 · 全局</h2><span class="sec-tag" aria-hidden="true">TEXTURE</span></div>
      <div class="tex-row" role="radiogroup" aria-labelledby="sec-tex">
        <button type="button" role="radio" class="tex-pill" data-tex="off">关闭</button>
        <button type="button" role="radio" class="tex-pill" data-tex="frosted">雾面</button>
        <button type="button" role="radio" class="tex-pill" data-tex="clear">清透</button>
        <button type="button" role="radio" class="tex-pill" data-tex="deep">深玻璃</button>
        <button type="button" role="radio" class="tex-pill" data-tex="auto">自适应</button>
      </div>
      <p class="tex-note">每个界面一起变玻璃，设置也是；和 设置 首页的「玻璃主题」是同一个开关。</p>
    </section>

    <!-- 液态开关 -->
    <section class="sec" aria-label="全局液态美化">
      <label class="switch-row glassable">
        <span class="sw-ico" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M18 15.5l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9z"/></svg></span>
        <span class="sw-text"><b>全局液态美化</b><small>应用到导航栏、卡片、列表与弹窗</small></span>
        <input class="switch" type="checkbox" role="switch" id="swLiquid" checked>
      </label>
      <label class="switch-row glassable">
        <span class="sw-ico" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="3" y="8" width="18" height="8" rx="4"/><circle cx="15" cy="12" r="5"/></svg></span>
        <span class="sw-text"><b>液态玻璃动效</b><small>开关按住鼓起成玻璃、分段栏拖动镜片</small></span>
        <input class="switch" type="checkbox" role="switch" id="swLgMotion">
      </label>
      <label class="switch-row glassable">
        <span class="sw-ico" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="3.5" y="5" width="17" height="14" rx="4"/><path d="M7 9.5c1.2-1.3 2.6-2 4-2"/></svg></span>
        <span class="sw-text"><b>全局液态玻璃</b><small>Dock 和小组件按桌面壁纸真折射（需先换一张桌面壁纸）</small></span>
        <input class="switch" type="checkbox" role="switch" id="swOptics">
      </label>
    </section>

    <!-- 漫画动效（sakuga-vfx） -->
    <section class="sec" aria-labelledby="sec-sk">
      <div class="sec-head"><h2 id="sec-sk">漫画动效</h2><span class="sec-tag" aria-hidden="true">SAKUGA</span></div>
      <div class="sk-row">
        <span class="sw-text"><b>按下有反应</b><small>成功提示、普通确认弹窗、好感升级时播放</small></span>
        <span class="sk-slot" id="skToggle"></span>
      </div>
      <div class="sk-try" id="skTry"></div>
    </section>

    <!-- 桌面图标风格（2026-12-26） -->
    <section class="sec" aria-labelledby="sec-ico">
      <div class="sec-head"><h2 id="sec-ico">桌面图标</h2><span class="sec-tag" aria-hidden="true">ICONS</span></div>
      <div class="cw-pills" id="icoStyle"><button type="button" class="cw-p" data-ico="native">原生</button><button type="button" class="cw-p" data-ico="line">线条</button></div>
    </section>

    <!-- 开屏动画风格（2026-12-27）：白色默认，黑色是原来的星空版 -->
    <section class="sec" aria-labelledby="sec-boot">
      <div class="sec-head"><h2 id="sec-boot">开屏动画</h2><span class="sec-tag" aria-hidden="true">SPLASH</span></div>
      <div class="cw-pills" id="bootStyle"><button type="button" class="cw-p" data-boot="white">白色</button><button type="button" class="cw-p" data-boot="black">黑色</button></div>
      <p class="sec-note" style="margin:8px 2px 0;font-size:12px;opacity:.6">下次打开小手机时生效（刷新或从后台划掉重开）</p>
    </section>

    <!-- 自定义小组件（2026-12-26）：自己写 HTML / CSS / JS -->
    <section class="sec" aria-labelledby="sec-cw">
      <div class="sec-head"><h2 id="sec-cw">自定义小组件</h2><span class="sec-tag" aria-hidden="true">WIDGET</span></div>
      <div class="cw-box" id="cwBox"></div>
    </section>

    <!-- 自定义壁纸 -->
    <section class="sec" aria-labelledby="sec-wall">
      <div class="sec-head"><h2 id="sec-wall">自定义壁纸</h2><span class="sec-tag" aria-hidden="true">CUSTOM</span></div>

      <div class="upload">
        <div class="thumb" id="thumbHome" aria-hidden="true">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.2l1-1.6h6.6l1 1.6h1.2A2.5 2.5 0 0 1 20 8.5v8A2.5 2.5 0 0 1 17.5 19h-11A2.5 2.5 0 0 1 4 16.5z"/><circle cx="12" cy="12.5" r="3.2"/></svg>
          <span id="thumbHomeText">未设置</span>
        </div>
        <div class="upload-body">
          <h3>桌面壁纸</h3>
          <p>选图铺满桌面，压缩后只存本机。</p>
          <div class="upload-actions">
            <button class="btn btn-dark" type="button" data-pick="home">选择图片</button>
            <button class="btn btn-light" type="button" data-reset="home">恢复默认</button>
          </div>
        </div>
      </div>

      <div class="upload">
        <div class="thumb" id="thumbLock" aria-hidden="true">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="10.5" width="14" height="9.5" rx="2.5"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/></svg>
          <span id="thumbLockText">未设置</span>
        </div>
        <div class="upload-body">
          <h3>锁屏壁纸</h3>
          <p>单独设置锁屏画面，与桌面分开。</p>
          <div class="upload-actions">
            <button class="btn btn-dark" type="button" data-pick="lock">选择图片</button>
            <button class="btn btn-light" type="button" data-reset="lock">恢复默认</button>
          </div>
        </div>
      </div>

      <div class="lk-set" style="margin-top:14px;display:grid;gap:10px">
        <label style="display:grid;gap:4px;font-size:13px">锁屏日期后的一句话<input id="lkCap" maxlength="12" placeholder="比如：喜欢你" style="padding:10px 12px;border-radius:12px;border:1px solid rgba(0,0,0,.12);font-size:15px"></label>
        <label style="display:grid;gap:4px;font-size:13px">锁屏密码（6 位数字，留空=随便输 6 位都能进）<input id="lkPass" inputmode="numeric" maxlength="6" placeholder="不设置" style="padding:10px 12px;border-radius:12px;border:1px solid rgba(0,0,0,.12);font-size:15px;letter-spacing:4px"></label>
      </div>
      <input type="file" id="fileInput" accept="image/*" aria-label="选择壁纸图片" hidden>
      <p class="upload-msg" id="uploadMsg" role="status" aria-live="polite"></p>
    </section>

    <div class="apply-wrap">
      <button class="apply-btn" id="applyBtn" type="button">应用到桌面</button>
      <p class="apply-msg" id="applyMsg" role="status" aria-live="polite"></p>
    </div>

  </div>
</div>`;

const THEME_NAME = { light: '浅色', dark: '深色', warm: '暖色' };
const GLASS_NAME = { liquid: '透明液态', webgl: '折射玻璃' };
const OBJ = {};   // objectURL 复用，避免反复 createObjectURL

function urlOf(rec) {
  if (!rec?.blob) return '';
  if (OBJ[rec.id]) return OBJ[rec.id];
  const u = URL.createObjectURL(rec.blob);
  if (rec.id) OBJ[rec.id] = u;
  return u;
}

// 上传图片压到 webp Blob（与聊天背景同规格），小、可随备份导出
function compressImageBlob(file, max = 1280, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        c.toBlob(b => b ? resolve(b) : reject(new Error('toBlob')), 'image/webp', quality);
      };
      img.onerror = reject;
      img.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function mountSakuga(root) {
  const sk = window.pbSakuga; if (!sk) return;
  const slot = root.querySelector('#skToggle'), tryBox = root.querySelector('#skTry');
  try {
    const t = await sk.sakugaToggle({ label: '漫画动效', checked: sk.sakugaOn(), onChange: (v) => { import('../sakuga.js?v=20261227225816').then(m => m.setSakugaOn(v)); } });
    slot.append(t);
    const b1 = await sk.sakugaButton('试一下按钮', { onClick: (b) => setTimeout(() => b.done(), 700) });
    const b2 = await sk.sakugaButton('弹窗', { variant: 'secondary', onClick: () => sk.sakugaConfirm({ title: '要和 TA 打个招呼吗？', body: '这是漫画动效弹窗的样子。', confirmText: '好', cancelText: '算了' }) });
    const b3 = await sk.sakugaButton('提示', { variant: 'secondary', onClick: () => sk.sakugaToast('好感升级 · 61') });
    tryBox.append(b1, b2, b3);
  } catch (_) { slot.textContent = '动效文件没加载上'; }
}
export async function render(root, ctx) {
  root.classList.add('app-beautify');
  root.parentElement.querySelector('.appbar__title').textContent = '美化';
  root.parentElement.querySelector('.appbar__actions').innerHTML = '<span class="btf-preset">PRESET</span>';
  root.innerHTML = TEMPLATE;
  mountSakuga(root);
  {
    const box = root.querySelector('#icoStyle');
    const paintIco = () => { const v = kvGet('iconStyle', 'native') === 'line' ? 'line' : 'native'; box.querySelectorAll('[data-ico]').forEach(b => b.classList.toggle('is-on', b.dataset.ico === v)); };
    paintIco();
    box.addEventListener('click', async (e) => { const b = e.target.closest('[data-ico]'); if (!b) return; await kvSet('iconStyle', b.dataset.ico); paintIco(); window.dispatchEvent(new CustomEvent('icon-style-changed')); });
  }
  {
    const box = root.querySelector('#bootStyle');
    const paintBoot = () => { const v = kvGet('bootStyle', 'white') === 'black' ? 'black' : 'white'; box.querySelectorAll('[data-boot]').forEach(b => b.classList.toggle('is-on', b.dataset.boot === v)); };
    paintBoot();
    box.addEventListener('click', async (e) => { const b = e.target.closest('[data-boot]'); if (!b) return; await kvSet('bootStyle', b.dataset.boot); paintBoot(); ctx?.toast?.(b.dataset.boot === 'black' ? '开屏换成黑色，下次打开生效' : '开屏换成白色，下次打开生效'); });
  }
  {
    const sw = root.querySelector('#swLgMotion');
    sw.checked = kvGet('lgMotion', true) !== false;
    sw.addEventListener('change', async () => { await kvSet('lgMotion', sw.checked); window.dispatchEvent(new CustomEvent('lg-motion-changed')); });
  }
  {
    const sw = root.querySelector('#swOptics');
    if (sw) { sw.checked = kvGet('optics', true) !== false;
      sw.addEventListener('change', async () => { await kvSet('optics', sw.checked); window.pbGlass?.mount?.(); ctx?.toast?.(sw.checked ? (kvGet('deskWpId', '') ? '全局液态玻璃已开' : '已开，换一张桌面壁纸后生效') : '已关闭全局液态玻璃'); }); }
  }
  import('../system/custom-widgets.js?v=20261227225816').then(m => m.mountSection(root.querySelector('#cwBox'), { toast: ctx?.toast })).catch(() => {});

  const $ = s => root.querySelector(s);
  const $$ = s => [...root.querySelectorAll(s)];
  const preview = $('#preview');
  const fileInput = $('#fileInput');
  // 锁屏一句话 + 密码（kv lockCaption / lockPasscode，lockscreen.js 读）
  const lkCap = $('#lkCap'), lkPass = $('#lkPass');
  if (lkCap) { lkCap.value = kvGet('lockCaption', ''); lkCap.addEventListener('change', async () => { await kvSet('lockCaption', lkCap.value.trim()); toast('锁屏文字已更新'); }); }
  if (lkPass) { lkPass.value = kvGet('lockPasscode', ''); lkPass.addEventListener('change', async () => { const v = lkPass.value.replace(/\D/g, ''); if (v && v.length !== 6) { toast('密码要 6 位数字'); return; } await kvSet('lockPasscode', v); toast(v ? '锁屏密码已设置' : '已取消锁屏密码'); }); }
  const rIcon = $('#rIcon');
  const oIcon = $('#oIcon');
  const uploadMsg = $('#uploadMsg');
  const applyMsg = $('#applyMsg');
  const applyBtn = $('#applyBtn');

  const state = {
    theme: kvGet('wallpaper', 'light'),
    glass: getGlassStyle(),
    liquid: isLiquidGlobal(),
    icon: getIconSize(),
    view: 'home',
  };
  root.dataset.theme = state.theme;
  root.dataset.glass = state.glass;
  root.dataset.liquid = state.liquid ? 'on' : 'off';
  $$('.theme-card').forEach(b => b.setAttribute('aria-checked', String(b.dataset.theme === state.theme)));
  $$('.glass-card').forEach(b => b.setAttribute('aria-checked', String(b.dataset.glass === state.glass)));
  $('#swLiquid').checked = state.liquid;
  rIcon.value = String(state.icon);

  /* ---- 主题：接真实站点主题（即时生效 + 持久化） ---- */
  $$('.theme-card').forEach(btn => btn.addEventListener('click', async () => {
    state.theme = btn.dataset.theme;
    root.dataset.theme = state.theme;
    $$('.theme-card').forEach(b => b.setAttribute('aria-checked', String(b === btn)));
    await kvSet('wallpaper', state.theme);
    ctx.applyWallpaper?.(state.theme);
    toast(`已切换到${THEME_NAME[state.theme]}主题`);
  }));

  /* ---- 玻璃风格 ---- */
  $$('.glass-card').forEach(btn => btn.addEventListener('click', async () => {
    state.glass = await setGlassStyle(btn.dataset.glass);
    root.dataset.glass = state.glass;
    $$('.glass-card').forEach(b => b.setAttribute('aria-checked', String(b === btn)));
    toast(`已切换到${GLASS_NAME[state.glass]}`);
  }));

  /* ---- 玻璃质感（全局） ---- */
  const TEX_NAME = { off: '关闭', frosted: '雾面', clear: '清透', deep: '深玻璃', auto: '自适应' };
  const paintTex = v => $$('.tex-pill').forEach(b => { const on = b.dataset.tex === v; b.setAttribute('aria-checked', String(on)); b.classList.toggle('on', on); });
  paintTex(getGlassTex());
  $$('.tex-pill').forEach(btn => btn.addEventListener('click', async () => {
    const v = await setGlassTex(btn.dataset.tex); paintTex(v); toast('玻璃质感 · ' + TEX_NAME[v]);
  }));

  /* ---- 全局液态开关（仅 liquid 模式生效，沿用站点规则） ---- */
  const sw = $('#swLiquid');
  sw.addEventListener('change', async () => {
    if (getGlassStyle() !== 'liquid') { sw.checked = isLiquidGlobal(); toast('折射玻璃模式下无需此开关'); return; }
    state.liquid = sw.checked;
    root.dataset.liquid = state.liquid ? 'on' : 'off';
    await setLiquidGlobal(state.liquid);
    toast(state.liquid ? '全局液态已开启' : '全局液态已关闭');
  });

  /* ---- 图标大小：预览 + 真实桌面图标 ---- */
  function paintRange() {
    const pct = (Number(rIcon.value) - Number(rIcon.min)) / (Number(rIcon.max) - Number(rIcon.min)) * 100;
    rIcon.style.setProperty('--p', pct + '%');
  }
  function syncIcon() {
    state.icon = Number(rIcon.value);
    oIcon.textContent = rIcon.value + ' px';
    preview.style.setProperty('--icon-size', state.icon + 'px');
    paintRange();
    // 真实桌面图标与 Dock 同步放大（同一比例），即时生效
    applyIconSize(state.icon);
  }
  rIcon.addEventListener('input', syncIcon);
  rIcon.addEventListener('change', () => setIconSize(state.icon)); // 松手落库
  syncIcon();

  /* ---- 预览视图：桌面 / 锁屏 ---- */
  const viewBtns = $$('.seg button');
  viewBtns.forEach(btn => btn.addEventListener('click', () => {
    state.view = btn.dataset.view;
    preview.dataset.view = state.view;
    viewBtns.forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
  }));

  /* ---- 自定义壁纸：桌面 / 锁屏分开存 ---- */
  let pickTarget = 'home';
  const setMsg = t => { uploadMsg.textContent = t || ''; };
  const KEY = k => k === 'home' ? 'deskWpId' : '';

  async function paintThumb(kind) {
    const thumb = $(kind === 'home' ? '#thumbHome' : '#thumbLock');
    const text = $(kind === 'home' ? '#thumbHomeText' : '#thumbLockText');
    let url = '';
    {
      // 桌面 deskWpId / 锁屏 lockWpId：都存进本机媒体库（以前锁屏只放在内存变量里，从没保存也没应用）
      const id = kvGet(kind === 'home' ? 'deskWpId' : 'lockWpId', '');
      if (id) { try { url = urlOf(await getMedia(id)); } catch (_) {} }
    }
    if (url) {
      thumb.classList.add('has-img');
      thumb.style.backgroundImage = `url("${url}")`;
      text.textContent = '已设置';
      preview.style.setProperty(kind === 'home' ? '--wall-img' : '--lock-img', `url("${url}")`);
    } else {
      thumb.classList.remove('has-img');
      thumb.style.backgroundImage = '';
      text.textContent = '未设置';
      preview.style.setProperty(kind === 'home' ? '--wall-img' : '--lock-img', 'none');
    }
  }
  await paintThumb('home');
  await paintThumb('lock');

  $$('[data-pick]').forEach(btn => btn.addEventListener('click', () => {
    pickTarget = btn.dataset.pick;
    fileInput.value = '';
    fileInput.click();
  }));

  fileInput.addEventListener('change', async () => {
    const f = fileInput.files?.[0];
    if (!f) return;
    if (!f.type.startsWith('image/')) { setMsg('请选择图片文件。'); return; }
    try {
      const blob = await compressImageBlob(f);
      if (pickTarget === 'home') {
        const id = await saveMedia(blob, 'desk-wallpaper', blob.type || 'image/webp');
        await kvSet('deskWpId', id);
        await ctx.applyDeskWp?.();
      } else {
        const id = await saveMedia(blob, 'lock-wallpaper', blob.type || 'image/webp');
        await kvSet('lockWpId', id);
        await window.pbLock?.applyWp?.();
      }
      await paintThumb(pickTarget);
      setMsg((pickTarget === 'home' ? '桌面' : '锁屏') + '壁纸已更新，压缩后存到本机。');
      toast((pickTarget === 'home' ? '桌面' : '锁屏') + '壁纸已更新');
    } catch (_) { setMsg('这张图片无法读取，请换一张试试。'); }
  });

  $$('[data-reset]').forEach(btn => btn.addEventListener('click', async () => {
    const kind = btn.dataset.reset;
    if (kind === 'home') { await kvSet('deskWpId', ''); await ctx.applyDeskWp?.(); }
    else { await kvSet('lockWpId', ''); await window.pbLock?.applyWp?.(); }
    await paintThumb(kind);
    setMsg((kind === 'home' ? '桌面' : '锁屏') + '壁纸已恢复默认。');
    toast('已恢复默认壁纸');
  }));

  /* ---- 应用按钮：所有改动已即时生效，这里做确认摘要 ---- */
  let timer = null;
  applyBtn.addEventListener('click', async () => {
    const parts = [THEME_NAME[state.theme], GLASS_NAME[state.glass], '图标 ' + state.icon + ' px',
      '液态' + (state.liquid ? '已开启' : '已关闭')];
    if (kvGet('deskWpId', '')) parts.push('桌面壁纸');
    if (kvGet('lockWpId', '')) parts.push('锁屏壁纸');
    applyMsg.textContent = '已应用：' + parts.join(' · ');
    applyBtn.textContent = '已应用 ✓';
    applyBtn.classList.add('done');
    clearTimeout(timer);
    timer = setTimeout(() => { applyBtn.textContent = '应用到桌面'; applyBtn.classList.remove('done'); }, 1800);
    toast('美化已应用到桌面');
  });

}
