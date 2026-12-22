// 自定义 App / 应用市场（对照 custom-app-registration / runner / package / market-client / permission-labels）
import { uid, now, put, all, del, cleanText, emit } from './base.js?v=20261222220000';
export const PERMISSION_LABELS = { storage:'本地数据', network:'网络请求', camera:'相机', notify:'通知', ai:'调用 AI' };
export const APP_TAG_PROFILES = [ { tag:'工具', desc:'效率与小工具' }, { tag:'剧情', desc:'故事与剧本' },
  { tag:'生活', desc:'日常记录' }, { tag:'娱乐', desc:'游戏与玩法' } ];
export const HOST_API = ['getStore','putStore','kvGet','kvSet','toast','openApp','generateForApp'];
export function inspectPackage(text) {
  try { const o=typeof text==='string'?JSON.parse(text):text;
    return { ok:true, format:o.format||'pocket-app/1', name:o.name, version:o.version,
      permissions:o.permissions||[], entryLen:(o.entry||o.html||'').length }; }
  catch(e){ return { ok:false, error:'包解析失败：'+(e?.message||'') }; }
}
export function packageCustomApp(app) { return { format:'pocket-app/1', ...app, packagedAt:now() }; }
export async function registerCustomApp(input={}) {
  const rec = { id:uid('ca'), name:cleanText(input.name)||'自定义 App', icon:input.icon||'grid',
    tag:input.tag||'工具', desc:cleanText(input.desc||''), permissions:(input.permissions||['storage']).filter(p=>PERMISSION_LABELS[p]),
    html:String(input.html||''), entry:String(input.entry||''), version:input.version||'1.0.0',
    enabled:true, createdAt:now(), updatedAt:now() };
  await put('customApps', rec); emit('yyk-custom-app-registered', rec); return rec;
}
export async function installPackage(text) {
  const info=inspectPackage(text); if(!info.ok) return {ok:false,error:info.error};
  return { ok:true, app:await registerCustomApp(typeof text==='string'?JSON.parse(text):text) };
}
export const listCustomApps = async () => ((await all('customApps'))||[]).sort((a,b)=>(b.createdAt||0)-(a.createdAt||0));
export async function toggleCustomApp(id){ const r=((await all('customApps'))||[]).find(x=>x.id===id);
  if(!r)return{ok:false}; const n={...r,enabled:!r.enabled,updatedAt:now()}; await put('customApps',n); return{ok:true,app:n}; }
/** runCustomApp：沙盒式运行（只读 entry 文本 + 权限白名单，不执行任意脚本）。 */
export async function runCustomApp(id) {
  const a=((await all('customApps'))||[]).find(x=>x.id===id); if(!a||!a.enabled)return{ok:false,error:'App 不可用'};
  const rec={ id:uid('am'), appId:id, name:a.name, result:'已启动 · '+a.name,
    permissions:a.permissions, createdAt:now() };
  await put('appMarketItems', rec); emit('yyk-custom-app-run', rec);
  return { ok:true, hostApi:HOST_API, run:rec };
}
export const listMarketItems = async () => ((await all('appMarketItems'))||[]).sort((a,b)=>(b.createdAt||0)-(a.createdAt||0));
