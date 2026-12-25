// 快捷指令（对照 lib/server/shortcut-commands.ts + shortcut-command-delivery / result-url / shortcut-email）
import { uid, now, put, all, del, cleanText, emit } from './base.js?v=20261225224500';
export const SHORTCUT_COMMAND_MAX_ARGS_BYTES = 16_000;
export const SHORTCUT_COMMAND_SELECT = ['id','name','command','args','status','createdAt','expiresAt'];
export function toPublicShortcutCommand(row) {
  const o = {}; for (const k of SHORTCUT_COMMAND_SELECT) o[k] = row?.[k]; return o;
}
export async function expireShortcutCommands(userId, commandId) {
  const rows = (await all('shortcutCommands'))||[]; let n=0;
  for (const r of rows) if (r.status==='pending' && (!commandId || r.id===commandId) && (r.expiresAt||0) < now()) {
    await put('shortcutCommands', { ...r, status:'expired' }); n++; }
  emit('yyk-shortcut-expired', { userId, n }); return n;
}
export async function registerShortcutCommand({ name='', command='', args='', ttlMin=60 }={}) {
  const payload = String(args||'');
  if (new Blob([payload]).size > SHORTCUT_COMMAND_MAX_ARGS_BYTES) return { ok:false, error:'参数过大' };
  const rec = { id:uid('sc'), name:cleanText(name)||'未命名指令', command:cleanText(command), args:payload,
    status:'pending', createdAt:now(), expiresAt: now()+ttlMin*60000 };
  await put('shortcutCommands', rec); emit('yyk-shortcut-registered', rec); return { ok:true, row:toPublicShortcutCommand(rec) };
}
/** 投递：标记 delivered，返回结果 URL（对照 shortcut-command-result-url）。 */
export async function runShortcutCommand(id) {
  const r = ((await all('shortcutCommands'))||[]).find(x=>x.id===id);
  if (!r) return { ok:false, error:'指令不存在' };
  if (r.status==='expired') return { ok:false, error:'指令已过期' };
  const out = { ok:true, result:'执行完成：'+r.name, url:'pocket://shortcut/result/'+r.id };
  await put('shortcutCommands', { ...r, status:'delivered', deliveredAt:now(), result:out.result });
  emit('yyk-shortcut-delivered', out); return out;
}
export const listShortcutCommands = async () => ((await all('shortcutCommands'))||[]).sort((a,b)=>(b.createdAt||0)-(a.createdAt||0));
export const buildResultUrl = (id) => 'pocket://shortcut/result/'+id;
