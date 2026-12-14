// ルーター、イベント委譲、画面だけの状態(ui)、起動処理。
import { DEFAULT_TEMP } from './config.js';
import * as store from './store.js';
import { state } from './store.js';
import { buildCsv, fallbackPick, groupByCategory, nextInCategory, recBest, timeOf, withCategory, ymd } from './logic.js';
import { shrink, urlFor } from './photo.js';
import { FEEL_NAME, tabsHtml, viewCat, viewForm, viewHistory, viewItems, viewToday } from './views.js';

const ui = { today: ymd(new Date()), feelSel: null, sheet: null, delAsk: null, catDelAsk: false, form: null, catForm: null };
const $ = id => document.getElementById(id);

function toast(msg) {
  const t = $('toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('show'), 1600);
}

/** '#/items/abc' → ['items', 'abc'] */
const route = () => {
  const [name = 'today', arg] = (location.hash.replace(/^#\/?/, '') || 'today').split('/');
  return [name, arg ? decodeURIComponent(arg) : null];
};
const goto = hash => { location.hash = hash; };

function initForm(arg) {
  const it = arg !== 'new' && state.items.find(i => i.id === arg);
  if (arg !== 'new' && !it) return false;
  const visible = state.categories.filter(c => !c.hidden);
  const first = visible.find(c => c.id === 'top') || visible[0];
  ui.form = it
    ? { key: arg, id: it.id, name: it.name, categoryId: it.categoryId, newName: '', photo: it.photo, preview: urlFor(it) }
    : { key: 'new', id: null, name: '', categoryId: first ? first.id : '__new', newName: '', photo: null, preview: null };
  return true;
}

let token = 0;
async function render() {
  const mine = ++token;
  ui.today = ymd(new Date());
  await store.ensureToday(ui.today);
  if (mine !== token) return;
  const [name, arg] = route();
  let html = '', tab = '', showTabs = true;
  if (name !== 'items' || !arg) ui.form = null;
  if (name !== 'cat') { ui.catForm = null; ui.catDelAsk = false; }
  if (name === 'history') { html = viewHistory(state, ui); tab = 'history'; }
  else if (name === 'items' && !arg) { html = viewItems(state); tab = 'items'; }
  else if (name === 'items') {
    if (!ui.form || ui.form.key !== arg) { if (!initForm(arg)) return goto('#/items'); }
    html = viewForm(state, ui); showTabs = false;
  } else if (name === 'cat') {
    const c = state.categories.find(x => x.id === arg);
    if (!c) return goto('#/items');
    if (!ui.catForm || ui.catForm.id !== arg) { ui.catForm = { id: arg, name: c.name }; ui.catDelAsk = false; }
    html = viewCat(state, ui); showTabs = false;
  } else { html = viewToday(state, ui); tab = 'today'; }

  const view = $('view'), key = location.hash;
  const keep = view.scrollTop;
  const head = html.match(/<header class="top fixed">[\s\S]*?<\/header>/);
  $('fixhdr').innerHTML = head ? head[0] : '';
  if (head) html = html.replace(head[0], '');
  const foot = html.match(/<div class="fixbar[^"]*">[\s\S]*?<\/button><\/div>/);
  $('fixfoot').innerHTML = foot ? foot[0] : '';
  if (foot) html = html.replace(foot[0], '');
  view.innerHTML = html;
  view.scrollTop = view.dataset.h === key ? keep : 0;
  view.dataset.h = key;
  $('tabs').className = showTabs ? '' : 'hidden';
  $('tabs').innerHTML = tabsHtml(tab);
}

window.addEventListener('hashchange', () => { ui.sheet = null; ui.delAsk = null; render(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && ui.today !== ymd(new Date())) render(); });
$('view').addEventListener('scroll', function () {
  this.classList.add('scrolling'); clearTimeout(this._st); this._st = setTimeout(() => this.classList.remove('scrolling'), 700);
}, { passive: true });

/* ---------- フォーム入力 ---------- */
$('view').addEventListener('input', e => {
  if (!ui.form) return;
  if (e.target.id === 'fname') ui.form.name = e.target.value;
  if (e.target.id === 'fnewcat') ui.form.newName = e.target.value;
});
$('view').addEventListener('change', async e => {
  if (!ui.form) return;
  if (e.target.id === 'fcat') {
    ui.form.categoryId = e.target.value;
    const n = $('fnewcat'); n.style.display = e.target.value === '__new' ? '' : 'none';
    if (e.target.value === '__new') n.focus();
  } else if (e.target.id === 'photocam') {
    const file = e.target.files[0];
    if (!file) return;
    try {
      ui.form.photo = await shrink(file);
      ui.form.preview = URL.createObjectURL(ui.form.photo);
      render();
    } catch (err) { console.error(err); toast('写真を読み込めませんでした'); }
  }
});

/* ---------- 操作 ---------- */
const todayIds = () => state.days[ui.today]?.itemIds ?? [];
const groups = () => groupByCategory(state.categories, state.items, todayIds());
const setItems = ids => store.setTodayItems(ui.today, ids);

async function exportCsv() {
  const blob = new Blob([buildCsv(state.feelings, state.items, state.categories)], { type: 'text/csv;charset=utf-8' });
  const file = new File([blob], 'feelings.csv', { type: 'text/csv' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); toast('feelings.csv を書き出しました'); }
    catch (err) { if (err.name !== 'AbortError') throw err; }
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = 'feelings.csv';
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast('feelings.csv を書き出しました');
}

const actions = {
  go: el => goto(el.dataset.to),
  async recSwap(el) {
    const g = groups().find(x => x.category.id === el.dataset.c);
    await setItems(withCategory(todayIds(), g, nextInCategory(g, g.ids)));
  },
  async recReset() {
    const gs = groups();
    await setItems(state.recommend ? recBest(state.recommend, DEFAULT_TEMP, gs) : fallbackPick(state.categories, state.items, state.days, ui.today));
    ui.sheet = null; toast('おすすめに替えました');
  },
  recOpen: el => { ui.sheet = { categoryId: el.dataset.c, backup: [...todayIds()] }; },
  async recCancel() { await setItems(ui.sheet.backup); ui.sheet = null; },
  recClose: () => { ui.sheet = null; },
  async recItem(el) {
    const g = groups().find(x => x.category.id === ui.sheet.categoryId), id = el.dataset.id;
    await setItems(withCategory(todayIds(), g, g.ids.includes(id) ? g.ids.filter(x => x !== id) : [...g.ids, id]));
  },
  async recNone() {
    await setItems(withCategory(todayIds(), groups().find(x => x.category.id === ui.sheet.categoryId), []));
  },
  feelSel: el => { const v = +el.dataset.f; ui.feelSel = ui.feelSel === v ? null : v; },
  async feel() {
    if (ui.feelSel === null || !groups().length) return;
    const rec = await store.recordFeeling(ui.feelSel, DEFAULT_TEMP);
    toast(`${timeOf(rec.recordedAt)} 「${FEEL_NAME(rec.feeling)}」を記録しました`); ui.feelSel = null;
  },
  newItem: () => goto('#/items/new'),
  editItem: el => goto('#/items/' + encodeURIComponent(el.dataset.id)),
  rmPhoto: () => { ui.form.photo = null; ui.form.preview = null; },
  async saveItem() {
    const f = ui.form, name = f.name.trim();
    if (!name) return toast('名前を入れてください');
    let categoryId = f.categoryId;
    if (categoryId === '__new') {
      const catName = f.newName.trim();
      if (!catName) return toast('種類の名前を入れてください');
      categoryId = store.uuid();
      await store.saveCategory({ id: categoryId, name: catName, hidden: false, order: Math.max(-1, ...state.categories.map(c => c.order)) + 1 });
    }
    const old = f.id && state.items.find(i => i.id === f.id);
    await store.saveItem({ id: f.id ?? store.uuid(), name, categoryId, photo: f.photo, hidden: old ? old.hidden : false });
    toast('登録しました'); goto('#/items');
  },
  async hideItem() {
    const it = state.items.find(i => i.id === ui.form.id);
    const hidden = !it.hidden;
    await store.hideItem(it.id, hidden);
    toast(hidden ? '非表示にしました' : '表示に戻しました'); goto('#/items');
  },
  editCat: el => goto('#/cat/' + encodeURIComponent(el.dataset.id)),
  async saveCat() {
    const name = $('cname').value.trim();
    if (!name) return toast('名前を入れてください');
    await store.saveCategory({ ...state.categories.find(c => c.id === ui.catForm.id), name });
    toast('種類を保存しました'); goto('#/items');
  },
  async hideCat() {
    const c = state.categories.find(x => x.id === ui.catForm.id);
    const hidden = !c.hidden;
    await store.saveCategory({ ...c, hidden });
    toast(hidden ? '非表示にしました' : '表示に戻しました'); goto('#/items');
  },
  catDelAsk() {
    if (state.items.some(i => i.categoryId === ui.catForm.id)) return toast('服が残っています。先に別の種類へ移してください');
    ui.catDelAsk = true;
  },
  catDelNo: () => { ui.catDelAsk = false; },
  async catDelYes() { await store.deleteCategory(ui.catForm.id); ui.catDelAsk = false; toast('種類を消しました'); goto('#/items'); },
  delAsk: el => { ui.delAsk = el.dataset.id; },
  delNo: () => { ui.delAsk = null; },
  async delYes(el) { await store.deleteFeeling(el.dataset.id); ui.delAsk = null; toast('削除しました'); },
  csv: exportCsv,
};

document.addEventListener('click', async e => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  try {
    await actions[el.dataset.act]?.(el);
  } catch (err) {
    console.error(err); toast('うまく保存できませんでした');
  }
  render();
});

/* ---------- 起動 ---------- */
(async () => {
  navigator.storage?.persist?.().catch(() => {});
  await store.load();
  if (new URLSearchParams(location.search).get('demo') === '1' && store.isEmpty()) {
    await (await import('./demo.js')).importDemo();
  }
  await render();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(err => console.warn('sw', err));
})();
