// 虚拟电话码：人设创建时自动分配，新建 chat 时用它配对到真实的人。
// 号段 199 为虚拟运营商风格，纯本地生成，不联网、不连酒馆。
import * as store from './store.js?v=20261225134500';

export function randomPhoneCode() {
  let s = '199';
  for (let i = 0; i < 8; i++) s += Math.floor(Math.random() * 10);
  return s; // 11 位
}

export function normalizePhoneCode(v) {
  return String(v ?? '').replace(/[\s\-()（）+]/g, '').trim();
}

export function formatPhoneCode(v) {
  const s = normalizePhoneCode(v);
  return s.length === 11 ? s.slice(0, 3) + ' ' + s.slice(3, 7) + ' ' + s.slice(7) : s;
}

/** 生成一个不与现有人设冲突的码；existing 可传已读好的 personas，省一次读库。 */
export async function uniquePhoneCode(existing = null) {
  const list = existing || (await store.getAll('personas'));
  const used = new Set(list.map(p => normalizePhoneCode(p.phoneCode)).filter(Boolean));
  for (let i = 0; i < 40; i++) {
    const c = randomPhoneCode();
    if (!used.has(c)) return c;
  }
  return randomPhoneCode() + String(Date.now()).slice(-1);
}

/** 按电话码（或昵称兜底）找人设；找不到返回 null。 */
export async function findPersonaByCode(input) {
  const code = normalizePhoneCode(input);
  const list = await store.getAll('personas');
  if (code) {
    const hit = list.find(p => normalizePhoneCode(p.phoneCode) === code);
    if (hit) return hit;
  }
  return null;
}

/** 给历史人设补码（老数据没有 phoneCode 时用），返回补过的人数。 */
export async function ensurePhoneCodes() {
  const list = await store.getAll('personas');
  const used = new Set(list.map(p => normalizePhoneCode(p.phoneCode)).filter(Boolean));
  let n = 0;
  for (const p of list) {
    if (normalizePhoneCode(p.phoneCode)) continue;
    let c = randomPhoneCode();
    while (used.has(c)) c = randomPhoneCode();
    used.add(c);
    await store.put('personas', { ...p, phoneCode: c });
    n++;
  }
  return n;
}
