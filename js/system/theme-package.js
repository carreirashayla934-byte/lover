// 主题包（对照 lib/theme-package.ts + theme-storage / theme-types / css-scheme-*）
import { uid, now, put, all, kvGet, kvSet, del, cleanText, emit } from './base.js?v=20261222031500';
export const THEME_PACKAGE_INSTALLED_EVENT = 'ai-phone-theme-package-installed';
const KEY='yykInstalledTheme';
/** 主题包 = JSON blob：元数据 + CSS + 图标/配色 tokens。 */
export async function createThemePackageBlob(input={}) {
  const pkg = { format:'pocket-theme/1', name:cleanText(input.name)||'未命名主题', author:input.author||'我',
    version:input.version||'1.0.0', css:String(input.css||''), tokens:input.tokens||{ ink:'#111114', paper:'#fff' },
    createdAt: now() };
  const blob = JSON.stringify(pkg);
  const rec = { id:uid('tp'), name:pkg.name, size:new Blob([blob]).size, blob, createdAt:now() };
  await put('themePackages', rec); return { package:pkg, blob, size:rec.size, id:rec.id };
}
export function inspectThemePackageFile(text) {
  try { const o = typeof text==='string' ? JSON.parse(text) : text;
    return { ok:true, format:o.format, name:o.name, version:o.version, cssLen:(o.css||'').length,
      hasTokens:!!o.tokens, summary:o.name+' · '+(o.version||'') }; }
  catch(e) { return { ok:false, error:'主题包解析失败：'+(e?.message||'') }; }
}
export async function installThemePackageFile(text) {
  const info = inspectThemePackageFile(text); if (!info.ok) return { ok:false, error:info.error };
  let o; try { o = typeof text==='string'?JSON.parse(text):text; } catch(_) { return {ok:false,error:'格式错误'}; }
  const installed = { id:uid('ti'), name:o.name, version:o.version, css:String(o.css||''), tokens:o.tokens||{}, installedAt:now() };
  kvSet(KEY, installed);
  let st=document.getElementById('yyk-theme-style');
  if(!st){st=document.createElement('style');st.id='yyk-theme-style';document.head.append(st);}
  st.textContent = installed.css;
  emit(THEME_PACKAGE_INSTALLED_EVENT, installed); return { ok:true, installed };
}
export function installedTheme() { return kvGet(KEY, null); }
export function resetThemePackageState() {
  kvSet(KEY, null); const st=document.getElementById('yyk-theme-style'); if(st) st.textContent='';
  const out={ ok:true, installed:null }; emit(THEME_PACKAGE_INSTALLED_EVENT, null); return out;
}
export const listThemePackages = async () => ((await all('themePackages'))||[]).sort((a,b)=>(b.createdAt||0)-(a.createdAt||0));
