// 画面ごとの描画。(state, ui) → HTML文字列。副作用なし。
// <header class="top fixed"> は上に、<div class="fixbar ..."> は下に固定される(app.js が切り出す)。
import { DEFAULT_TEMP } from './config.js';
import { urlFor } from './photo.js';
import { dateParts, feelingKey, groupByCategory, historyDays, recBest, recScore, timeOf } from './logic.js';

const FEEL = {
  '-2': { t: '寒い', k: 'vcold', color: '#2c5878' },
  '-1': { t: '少し寒い', k: 'cold', color: '#46708c' },
  '0': { t: 'ちょうど', k: 'ok', color: '#1f2224' },
  '1': { t: '少し暑い', k: 'hot', color: '#c0622f' },
  '2': { t: '暑い', k: 'vhot', color: '#c23f0a' },
};
export const FEEL_NAME = f => FEEL[f].t;

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const weekdayColor = wd => (wd === 6 ? '#46708c' : wd === 0 ? '#c23f0a' : 'inherit');
const bgOf = item => { const u = urlFor(item); return u ? `background:center/cover url(${u})` : ''; };

const svg = p => `<svg viewBox="0 0 24 24">${p}</svg>`;
const ICON = {
  history: svg('<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>'),
  today: svg('<rect x="4" y="5" width="16" height="15" rx="1.5"/><path d="M4 10h16M9 3v4M15 3v4"/>'),
  items: svg('<path d="M12 8V6.5a2 2 0 1 1 2 2M12 8l8.2 6c1 .8.5 2.2-.8 2.2H4.6c-1.3 0-1.8-1.4-.8-2.2L12 8z"/>'),
  trash: svg('<path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"/>'),
  edit: svg('<path d="M4 20h4L18.5 9.5l-4-4L4 16v4zM13.5 6.5l4 4"/>'),
  swap: svg('<path d="M20 11a8 8 0 0 0-14-4M4 4v4h4M4 13a8 8 0 0 0 14 4M20 20v-4h-4"/>'),
  bulb: svg('<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2V16h5v-.1c0-.8.4-1.5 1-2A6 6 0 0 0 12 3z"/>'),
};

export const tabsHtml = tab => [['history', '履歴', ICON.history], ['today', '今日', ICON.today], ['items', '服', ICON.items]]
  .map(([k, t, i]) => `<a href="#/${k}" class="${tab === k ? 'on' : ''}">${i}${t}</a>`).join('');

/** item = {name, photo} または {name}(写真なし) */
function tile(item, cls = '', act = '', extra = '') {
  const bg = bgOf(item);
  return `<button class="tile ${bg ? '' : 'nophoto'} ${cls}" style="${bg}" ${act}><span class="nm">${esc(item.name)}</span>${extra}</button>`;
}

function thumbs(state, ids) {
  const html = ids.map(id => state.items.find(i => i.id === id)).filter(Boolean)
    .map(i => `<span class="th ${i.hidden ? 'hid' : ''}" style="${bgOf(i) || 'background:var(--chip)'}" title="${esc(i.name)}"></span>`).join('');
  return `<div class="thumbs">${html || '<span class="note">服なし</span>'}</div>`;
}

const NONE = { name: 'なし' };

function todayCard(state, ui, groups) {
  const rec = state.recommend;
  const ids = groups.flatMap(g => g.ids);
  const base = rec ? recBest(rec, DEFAULT_TEMP, groups) : null;
  let pr = '', scale = '';
  if (rec) {
    const sc = recScore(rec, DEFAULT_TEMP, ids), f = FEEL[feelingKey(sc)];
    const pos = Math.max(2, Math.min(98, (sc + 2) / 4 * 100));
    pr = `<div class="pr"><b style="color:${f.color}">${f.t}</b><span>${sc < 0 ? '−' : '+'}${Math.abs(sc).toFixed(2)}</span></div>`;
    scale = `<div class="scale"><i style="left:${pos}%"></i></div>`;
  }
  const tiles = groups.map(g => {
    const picked = g.ids.map(id => g.list.find(i => i.id === id));
    const chg = base && JSON.stringify(g.ids) !== JSON.stringify(g.list.filter(i => base.includes(i.id)).map(i => i.id));
    const item = picked.length ? { ...picked[0], name: picked.map(i => i.name).join(' + ') } : NONE;
    const btns = `<span class="sw ed" data-act="recOpen" data-c="${esc(g.category.id)}">${ICON.edit}</span><span class="sw">${ICON.swap}</span>`;
    return `<div class="rtile"><div class="cl">${esc(g.category.name)}</div>${tile(item, chg ? 'chg' : '', `data-act="recSwap" data-c="${esc(g.category.id)}"`, btns)}</div>`;
  }).join('');
  return `<div class="card"><div class="tempbox"><div><div class="n">${DEFAULT_TEMP}<small>°C</small></div></div>${pr}</div>${scale}
    <div class="grid g2">${tiles}</div><button class="chip-rec" data-act="recReset">${ICON.bulb}おすすめ</button></div>`;
}

function sheet(state, ui, groups) {
  const g = groups.find(x => x.category.id === ui.sheet?.categoryId);
  if (!g) return '';
  const base = state.recommend ? recBest(state.recommend, DEFAULT_TEMP, groups) : null;
  const baseHere = base ? g.list.filter(i => base.includes(i.id)).map(i => i.id) : null;
  const badge = '<span class="recbadge">REC</span>';
  return `<div class="sheetbg" data-act="recCancel"></div><div class="sheet"><div class="row" style="margin-bottom:10px"><h2 style="margin:0;flex:1">${esc(g.category.name)}</h2><button class="btn small line" data-act="recCancel">キャンセル</button><button class="btn small" data-act="recClose">OK</button></div>
    <div class="grid"><div style="position:relative">${tile(NONE, g.ids.length ? '' : 'sel', 'data-act="recNone"')}${baseHere && !baseHere.length ? badge : ''}</div>${g.list.map(it => `<div style="position:relative">${tile(it, g.ids.includes(it.id) ? 'sel' : '', `data-act="recItem" data-id="${esc(it.id)}"`)}${baseHere && baseHere.includes(it.id) ? badge : ''}</div>`).join('')}</div></div>`;
}

export function viewToday(state, ui) {
  const p = dateParts(ui.today);
  const head = `<header class="top fixed"><div class="d8"><div class="d8a"><span class="d8n">${p.md}</span><span class="d8w" style="color:${weekdayColor(p.wd)}">${p.w}</span></div></div></header>`;
  const groups = groupByCategory(state.categories, state.items, state.days[ui.today]?.itemIds ?? []);
  const body = groups.length
    ? todayCard(state, ui, groups) + sheet(state, ui, groups)
    : `<div class="emptybox"><span>服を登録してください</span><button class="btn small" data-act="newItem">＋ 服を追加</button></div>`;
  const canRecord = ui.feelSel !== null && groups.length > 0;
  const foot = `<div class="fixbar feel big">${[-2, -1, 0, 1, 2].map(v => [v, FEEL[v]]).map(([v, f]) => `<button class="${f.k} ${ui.feelSel !== null && ui.feelSel !== v ? 'dim' : ''} ${ui.feelSel === v ? 'pick' : ''}" data-act="feelSel" data-f="${v}">${f.t.replace('少し', '少し<br>')}</button>`).join('')}<button class="rec-btn" data-act="feel" ${canRecord ? '' : 'disabled'}>記録</button></div>`;
  return head + body + foot;
}

export function viewHistory(state, ui) {
  const head = `<header class="top fixed"><h1>履歴</h1><button class="btn small sec" data-act="csv">CSV書き出し</button></header>`;
  const days = historyDays(state.days, state.feelings);
  if (!days.length) return head + `<div class="empty">まだ記録がありません</div>`;
  return head + days.map(d => {
    const p = dateParts(d.date);
    const rows = d.feelings.map(f => ui.delAsk === f.id
      ? `<div class="fr ask"><span class="ft">${timeOf(f.recordedAt)}</span><span class="aq">この記録を消しますか</span><button class="del no" data-act="delNo">やめる</button><button class="del yes" data-act="delYes" data-id="${esc(f.id)}">消す</button></div>`
      : `<div class="fr"><span class="ft">${timeOf(f.recordedAt)}</span><span class="fte">${f.temp != null ? f.temp + '°C' : '—'}</span><span class="badge ${FEEL[f.feeling].k}">${FEEL[f.feeling].t}</span><button class="del" data-act="delAsk" data-id="${esc(f.id)}" aria-label="削除">${ICON.trash}</button></div>`).join('');
    return `<div class="card hday">
      <div class="hd"><b><span class="dn">${p.md}</span> <span class="dw" style="color:${weekdayColor(p.wd)}">${p.w}</span></b>${d.date === ui.today ? '<span>今日</span>' : ''}</div>
      ${thumbs(state, d.itemIds)}
      <div class="fl">${rows}</div>
    </div>`;
  }).join('');
}

export function viewItems(state) {
  let h = `<header class="top fixed"><h1>服</h1><button class="btn small" data-act="newItem">＋ 追加</button></header>`;
  for (const c of state.categories) {
    const list = state.items.filter(i => i.categoryId === c.id);
    h += `<div class="cat" ${c.hidden ? 'style="opacity:.5"' : ''}><h2><span>${esc(c.name)}<button class="iconbtn" data-act="editCat" data-id="${esc(c.id)}" aria-label="${esc(c.name)}を編集">${ICON.edit}</button></span></h2><div class="grid">
      ${list.map(i => tile(i, i.hidden ? 'hiddenitem' : '', `data-act="editItem" data-id="${esc(i.id)}"`)).join('') || '<div class="empty" style="grid-column:1/-1">まだありません</div>'}
    </div></div>`;
  }
  return h;
}

export function viewCat(state, ui) {
  const c = ui.catForm, cur = state.categories.find(x => x.id === c.id);
  return `<header class="top fixed"><button class="back" data-act="go" data-to="#/items">‹ 戻る</button><h1>種類</h1></header>
    <div class="field"><label>名前<span class="req">*</span></label><input type="text" id="cname" value="${esc(c.name)}"></div>
    <button class="btn danger" data-act="hideCat">${cur.hidden ? '表示に戻す' : '非表示にする'}</button>
    ${ui.catDelAsk ? `<div class="fr ask" style="margin-top:12px"><span class="aq">この種類を消しますか</span><button class="del no" data-act="catDelNo">やめる</button><button class="del yes" data-act="catDelYes">消す</button></div>` : `<button class="btn danger" style="margin-top:10px" data-act="catDelAsk">削除する</button>`}
    <div class="fixbar"><button class="btn" data-act="saveCat">保存</button></div>`;
}

export function viewForm(state, ui) {
  const f = ui.form, it = f.id && state.items.find(i => i.id === f.id);
  const cats = state.categories.filter(c => !c.hidden || c.id === f.categoryId);
  return `<header class="top fixed"><button class="back" data-act="go" data-to="#/items">‹ 戻る</button><h1>${f.id ? '編集' : '追加'}</h1></header>
    <div class="field"><label>写真(任意)</label>
      <div class="row" style="align-items:flex-start;gap:12px">
        <div class="photo-box" style="flex:none">${f.preview ? `<img src="${f.preview}">` : '写真なし<br>(名前だけ表示)'}</div>
        <div style="flex:1">
          <label class="btn sec" for="photocam" style="text-align:center;margin-bottom:8px">${f.preview ? '撮り直す' : '撮影する'}</label>
          ${f.preview ? `<button class="btn small danger" data-act="rmPhoto">写真を外す</button>` : ''}
        </div>
      </div>
      <input id="photocam" type="file" accept="image/*" capture="environment" hidden>
      </div>
    <div class="field"><label>名前<span class="req">*</span></label><input type="text" id="fname" value="${esc(f.name)}" placeholder="例: 青ニット"></div>
    <div class="field"><label>種類<span class="req">*</span></label><select id="fcat">${cats.map(c => `<option value="${esc(c.id)}" ${f.categoryId === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}<option value="__new" ${f.categoryId === '__new' ? 'selected' : ''}>＋ 新しい種類をつくる</option></select>
      <input type="text" id="fnewcat" value="${esc(f.newName)}" placeholder="新しい種類の名前(例: マフラー)" style="margin-top:8px;${f.categoryId === '__new' ? '' : 'display:none'}"></div>
    ${it ? `<button class="btn danger" data-act="hideItem">${it.hidden ? '表示に戻す' : '非表示にする'}</button>` : ''}
    <div class="fixbar"><button class="btn" data-act="saveItem">保存</button></div>`;
}
