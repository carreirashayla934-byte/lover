// 名片：个人资料卡，可编辑，存 kv。
import { el, icon, toast, escapeHtml } from '../ui.js?v=20261221174000';
import * as store from '../store.js?v=20261221174000';

export const id = 'namecard';
export const name = '名片';
export const iconName = 'user';

const DEFAULTS = { name: '我的小手机', title: '探索者', bio: '保持好奇，慢慢来。', phone: '', email: '', site: '' };

export async function render(root, ctx) {
  root.classList.add('app-namecard');
  const bar = root.parentElement.querySelector('.appbar');
  bar.querySelector('.appbar__actions').innerHTML = '';
  const edit = el('button', { class: 'icon-btn', title: '编辑名片' });
  edit.innerHTML = icon('edit');
  edit.addEventListener('click', editor);
  bar.querySelector('.appbar__actions').append(edit);

  const card = (await store.kvAll()).namecard || DEFAULTS;

  function show() {
    root.innerHTML = `
      <div class="name-card">
        <div class="avatar avatar--lg" style="background:rgba(255,255,255,.15);border-color:rgba(255,255,255,.25);color:#fff">${icon('user')}</div>
        <div class="name-card__name" style="margin-top:16px">${escapeHtml(card.name)}</div>
        <div class="name-card__title">${escapeHtml(card.title)}</div>
        <div class="name-card__rows">
          ${card.bio ? `<div class="name-card__row">${icon('info')}<span>${escapeHtml(card.bio)}</span></div>` : ''}
          ${card.phone ? `<div class="name-card__row">${icon('bell')}<span>${escapeHtml(card.phone)}</span></div>` : ''}
          ${card.email ? `<div class="name-card__row">${icon('link')}<span>${escapeHtml(card.email)}</span></div>` : ''}
          ${card.site ? `<div class="name-card__row">${icon('link')}<span>${escapeHtml(card.site)}</span></div>` : ''}
        </div>
      </div>`;
  }

  function editor() {
    const pane = el('div', {});
    pane.innerHTML = `
      ${Object.keys(DEFAULTS).map(k => `<label class="field"><span class="field__label">${{name:'姓名',title:'头衔',bio:'简介',phone:'电话',email:'邮箱',site:'网站'}[k]}</span><input class="input" id="nc-${k}" value="${escapeHtml(card[k] || '')}" /></label>`).join('')}
      <button class="btn btn--primary btn--block" id="nc-save">保存名片</button>`;
    root.innerHTML = '';
    root.append(pane);
    pane.querySelector('#nc-save').addEventListener('click', async () => {
      for (const k of Object.keys(DEFAULTS)) card[k] = pane.querySelector(`#nc-${k}`).value.trim();
      await store.kvSet('namecard', card);
      window.pbAppThought?.('namecard', card.name || card.nick || '这张名片', '', {});
      toast('名片已保存');
      show();
    });
  }

  show();
}
