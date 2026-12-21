// 群聊入口：把 列表 / 建群 / 聊天页 / 设置 / 成员 串起来。chat.js 只调这里。
// H = { host, viewBox, roomPage, toast, confirm, openApp, openPrivate(personaId), gotoEcho(), onRoomClose() }
import { createGroupList } from './glist.js?v=20261221205500';
import { createGroupRoom } from './groom.js?v=20261221205500';
import { createGroupSettings } from './gsettings.js?v=20261221205500';
import { esc, IC } from './gview.js?v=20261221205500';

export function createGroupUI(H) {
  const pages = [];
  function page(title, sub = '') {
    const el = document.createElement('div');
    el.className = 'gc-page page-more';
    el.style.zIndex = String(60 + pages.length);
    el.innerHTML = `<div class="gc-page__bar"><button class="gc-ib" data-back aria-label="返回">${IC.back}</button><div><b>${esc(title)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</div><span></span></div><div class="gc-page__body pcg-yyk solo-yyk"></div>`;
    H.host.append(el);
    requestAnimationFrame(() => el.classList.add('on'));
    const api = { el, body: el.querySelector('.gc-page__body'), onClose: null, close: () => {
      const i = pages.indexOf(api); if (i >= 0) pages.splice(i, 1);
      el.classList.remove('on'); setTimeout(() => el.remove(), 220);
      try { api.onClose?.(); } catch (_) {}
    } };
    el.querySelector('[data-back]').addEventListener('click', () => api.close());
    pages.push(api);
    return api;
  }
  function closeAllPages() { [...pages].reverse().forEach(p => { p.onClose = null; p.close(); }); }

  const D = {
    page, closeAllPages,
    toast: H.toast, confirm: H.confirm, openApp: H.openApp,
    viewBox: H.viewBox, roomPage: H.roomPage,
    openPrivate: (pid) => { closeAllPages(); room.close(); H.openPrivate(pid); },
    gotoEcho: H.gotoEcho,
  };
  const list = createGroupList({ ...D, openRoom: (id) => room.open(id) });
  const room = createGroupRoom({ ...D,
    openSettings: (gid) => settings.open(gid),
    openMember: (gid, pid) => settings.openMember(gid, pid),
    onClose: () => { closeAllPages(); list.render(); H.onRoomClose?.(); },
  });
  const settings = createGroupSettings({ ...D,
    openEdit: (g, after) => list.openEdit(g, after),
    reloadRoom: () => { if (room.isOpen()) room.reload(); },
    closeRoom: () => room.close(),
    locate: (mid) => {
      const n = H.roomPage.querySelector(`[data-mid="${CSS.escape(mid)}"]`);
      if (n) { n.scrollIntoView({ block: 'center' }); n.classList.add('gc-flash'); setTimeout(() => n.classList.remove('gc-flash'), 1600); }
    },
  });

  return {
    renderList: () => list.render(),
    openCreate: () => list.openCreate(),
    closeCreate: () => {},
    openRoom: (id) => room.open(id),
    isRoomOpen: () => room.isOpen(),
    closeAll: () => { closeAllPages(); if (room.isOpen()) room.close(); },
  };
}
