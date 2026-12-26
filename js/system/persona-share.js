// 人设分享码（2026-12-26）：一串文字就能把角色发给朋友。
// 码 = 「小手机人设码:」+ base64url(deflate(JSON))。头像小于 80KB 才带上。
// 同一个角色再分享时带同一个 sid，对方导入前能看到改了哪些项，可以选「更新」或「另存一个」。
const PREFIX = '小手机人设码:';
const PICK = ['name', 'description', 'personality', 'speaking', 'backstory', 'fields'];

async function deflate(str) {
  const s = new Blob([new TextEncoder().encode(str)]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}
async function inflate(bytes) {
  const s = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new TextDecoder().decode(await new Response(s).arrayBuffer());
}
const b64u = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64u = (t) => { const s = atob(t.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((t.length + 3) % 4)); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };

export async function encode(p, { withAvatar = true } = {}) {
  const o = { v: 1, sid: p.shareFrom || p.id, rev: Date.now() };
  for (const k of PICK) if (p[k] != null && p[k] !== '') o[k] = p[k];
  if (withAvatar && typeof p.avatar === 'string' && p.avatar.startsWith('data:') && p.avatar.length < 80000) o.avatar = p.avatar;
  return PREFIX + b64u(await deflate(JSON.stringify(o)));
}

export async function decode(text) {
  const t = String(text || '').trim();
  const i = t.indexOf(PREFIX);
  if (i < 0) throw new Error('这不是小手机人设码');
  const body = t.slice(i + PREFIX.length).replace(/\s+/g, '');
  let o;
  try { o = JSON.parse(await inflate(unb64u(body))); } catch (_) { throw new Error('人设码不完整，可能没复制全'); }
  if (!o || !o.name) throw new Error('人设码里没有角色');
  return o;
}

/** 和本机已有版本比：返回改动的字段标签 */
export function diff(oldP, o, labels = {}) {
  const out = [];
  for (const k of ['name', 'description']) if (String(oldP?.[k] || '') !== String(o[k] || '')) out.push(k === 'name' ? '名字' : '一句话描述');
  const a = oldP?.fields || {}, b = o.fields || {};
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (String(a[k] || '').trim() !== String(b[k] || '').trim()) out.push(labels[k] || k);
  if (o.avatar && o.avatar !== oldP?.avatar) out.push('头像');
  return out;
}
