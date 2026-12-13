// 純粋関数だけ。DOM・IndexedDBには触れない。
// category = {id, name, hidden, order} / item = {id, name, categoryId, photo, hidden}
// rec = {tempMean, intercept, tempCoef, effects}

const pad = n => String(n).padStart(2, '0');

export const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** '2026-12-14T08:05:00+09:00' 形式(端末のオフセット) */
export function isoWithOffset(d) {
  const off = -d.getTimezoneOffset(), sign = off < 0 ? '-' : '+', a = Math.abs(off);
  return `${ymd(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}${sign}${pad(Math.floor(a / 60))}:${pad(a % 60)}`;
}

export const dayOf = recordedAt => recordedAt.slice(0, 10);
export const timeOf = recordedAt => recordedAt.slice(11, 16);

const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];
/** 'YYYY-MM-DD' → {md:'12/14', w:'月', wd:1} */
export function dateParts(date) {
  const [y, m, d] = date.split('-').map(Number);
  const wd = new Date(y, m - 1, d).getDay();
  return { md: `${m}/${d}`, w: WEEKDAYS[wd], wd };
}

/** 予測の点数 = 基準 + 気温の係数 × (気温 − 平均気温) + 着る服の効きの合計 */
export function recScore(rec, temp, ids) {
  return rec.intercept + rec.tempCoef * (temp - rec.tempMean) + ids.reduce((a, id) => a + (rec.effects[id] || 0), 0);
}

/** 点数 → -2..2 */
export function feelingKey(score) {
  return score < -1.5 ? -2 : score < -0.5 ? -1 : score <= 0.5 ? 0 : score <= 1.5 ? 1 : 2;
}

/**
 * 表示できる種類ごとに、服の一覧(list)と、itemIds のうちその種類の服(ids)を出す。
 * 非表示の種類・服は除く。服が1着もない種類は出さない。
 */
export function groupByCategory(categories, items, itemIds) {
  return [...categories].filter(c => !c.hidden).sort((a, b) => a.order - b.order)
    .map(category => {
      const list = items.filter(i => i.categoryId === category.id && !i.hidden);
      return { category, list, ids: list.filter(i => itemIds.includes(i.id)).map(i => i.id) };
    })
    .filter(g => g.list.length);
}

/**
 * 種類ごとに1着(上着は「なし」も可)の全組み合わせから、点数が0に一番近い服のidを返す。
 * 点数は足し算なので、残りの種類で届く範囲(最小〜最大)を使って、改善できない枝を打ち切る。
 * 同点のときは、列挙の順で最初のものを選ぶ(全探索と同じ答え)。
 */
export function recBest(rec, temp, groups) {
  const levels = groups.map(g => {
    const ch = g.list.map(it => ({ ids: [it.id], e: rec.effects[it.id] || 0 }));
    if (g.category.id === 'outer') ch.push({ ids: [], e: 0 });
    return ch;
  });
  const n = levels.length;
  const sufMin = new Array(n + 1).fill(0), sufMax = new Array(n + 1).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    sufMin[i] = sufMin[i + 1] + Math.min(...levels[i].map(c => c.e));
    sufMax[i] = sufMax[i + 1] + Math.max(...levels[i].map(c => c.e));
  }
  const base = rec.intercept + rec.tempCoef * (temp - rec.tempMean);
  let best = null;
  const acc = [];
  (function walk(i, sum) {
    if (i === n) {
      const sc = Math.abs(base + sum);
      if (!best || sc < best.sc) best = { sc, ids: acc.flat() };
      return;
    }
    if (best) {
      const lo = base + sum + sufMin[i], hi = base + sum + sufMax[i];
      const bound = lo <= 0 && hi >= 0 ? 0 : Math.min(Math.abs(lo), Math.abs(hi));
      if (bound >= best.sc) return;
    }
    for (const c of levels[i]) { acc.push(c.ids); walk(i + 1, sum + c.e); acc.pop(); }
  })(0, 0);
  return best ? best.ids : [];
}

/** おすすめがないとき: beforeDate より前で一番新しい日の服(非表示を除く)。なければ各種類の先頭1着 */
export function fallbackPick(categories, items, days, beforeDate) {
  const groups = groupByCategory(categories, items, []);
  const visible = new Set(groups.flatMap(g => g.list.map(i => i.id)));
  for (const d of Object.keys(days).filter(d => d < beforeDate).sort().reverse()) {
    const ids = days[d].itemIds.filter(id => visible.has(id));
    if (ids.length) return ids;
  }
  return groups.map(g => g.list[0].id);
}

/** 写真タップで次の服へ。巡回は 服1 → 服2 → … →(上着だけ)なし → 服1。選択が複数・なしのときは先頭へ */
export function nextInCategory(group, curIds) {
  const seq = group.list.map(i => [i.id]);
  if (group.category.id === 'outer') seq.push([]);
  const k = seq.findIndex(s => s.length === curIds.length && s.every((v, j) => v === curIds[j]));
  return seq[(k + 1) % seq.length];
}

/** itemIds のうち、この種類の服を ids に置き換える */
export function withCategory(itemIds, group, ids) {
  const own = new Set(group.list.map(i => i.id));
  return [...itemIds.filter(id => !own.has(id)), ...ids];
}

/** 体感の記録がある日だけ、新しい順。服は days[日] が基本で、なければその日の最後の記録の服 */
export function historyDays(days, feelings) {
  const byDay = new Map();
  for (const f of [...feelings].sort((a, b) => a.recordedAt.localeCompare(b.recordedAt))) {
    const d = dayOf(f.recordedAt);
    if (!byDay.has(d)) byDay.set(d, []);
    byDay.get(d).push(f);
  }
  return [...byDay.keys()].sort().reverse().map(date => {
    const fs = byDay.get(date);
    return { date, itemIds: days[date] ? days[date].itemIds : fs[fs.length - 1].wornItemIds, feelings: fs };
  });
}

const esc = v => {
  const s = String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** feelings.csv。UTF-8のBOMつきの文字列。服1着につき1行、服がなければ服の列を空にして1行 */
export function buildCsv(feelings, items, categories) {
  const itemById = new Map(items.map(i => [i.id, i]));
  const catName = new Map(categories.map(c => [c.id, c.name]));
  const rows = [['record_id', 'recorded_at', 'feeling', 'category', 'item_id', 'item_name']];
  for (const f of [...feelings].sort((a, b) => a.recordedAt.localeCompare(b.recordedAt))) {
    if (!f.wornItemIds.length) rows.push([f.id, f.recordedAt, f.feeling, '', '', '']);
    for (const id of f.wornItemIds) {
      const it = itemById.get(id);
      rows.push([f.id, f.recordedAt, f.feeling, it ? catName.get(it.categoryId) ?? '' : '', id, it ? it.name : '']);
    }
  }
  return '﻿' + rows.map(r => r.map(esc).join(',')).join('\r\n') + '\r\n';
}
