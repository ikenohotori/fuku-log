// メモリ上の全データの唯一の持ち主。変更したら必ず db へ書く。
import * as db from './db.js';
import { DEFAULT_TEMP } from './config.js';
import { recBest, fallbackPick, groupByCategory, isoWithOffset, ymd } from './logic.js';

export const state = { categories: [], items: [], days: {}, feelings: [], recommend: null };

const DEFAULT_CATEGORIES = [['outer', '上着'], ['top', '中の服'], ['inner', 'インナー'], ['bottom', 'ボトムス']]
  .map(([id, name], order) => ({ id, name, hidden: false, order }));

export const uuid = () => crypto.randomUUID?.() ?? 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
  const r = Math.random() * 16 | 0;
  return (c === 'x' ? r : (r & 3) | 8).toString(16);
});

async function loadRecommend() {
  try {
    const res = await fetch('recommend.json');
    if (!res.ok) return null;
    const j = await res.json();
    if (![j.tempMean, j.intercept, j.tempCoef].every(Number.isFinite) || !Array.isArray(j.items)) return null;
    return { tempMean: j.tempMean, intercept: j.intercept, tempCoef: j.tempCoef, effects: Object.fromEntries(j.items.map(i => [i.id, i.effect])) };
  } catch {
    return null;
  }
}

export async function load() {
  let [categories, items, days, feelings] = await Promise.all(['categories', 'items', 'days', 'feelings'].map(db.getAll));
  if (!categories.length) {
    categories = DEFAULT_CATEGORIES;
    await db.bulkPut('categories', categories);
  }
  state.categories = categories.sort((a, b) => a.order - b.order);
  state.items = items;
  state.days = Object.fromEntries(days.map(d => [d.date, d]));
  state.feelings = feelings;
  state.recommend = await loadRecommend();
}

export const isEmpty = () => !state.items.length && !state.feelings.length && !Object.keys(state.days).length;

/** デモ用: まとめて取り込む */
export async function bulkImport(data) {
  await Promise.all([
    db.bulkPut('categories', data.categories), db.bulkPut('items', data.items),
    db.bulkPut('days', data.days), db.bulkPut('feelings', data.feelings),
  ]);
  await load();
}

export async function setTodayItems(date, itemIds) {
  state.days[date] = { date, itemIds };
  await db.put('days', state.days[date]);
}

/** 今日がまだなければ、おすすめ(なければ直近の日の服)で作って保存する。服が0着なら作らない */
export async function ensureToday(date) {
  if (state.days[date]) return;
  const groups = groupByCategory(state.categories, state.items, []);
  if (!groups.length) return;
  const ids = state.recommend
    ? recBest(state.recommend, DEFAULT_TEMP, groups)
    : fallbackPick(state.categories, state.items, state.days, date);
  await setTodayItems(date, ids);
}

/** 非表示になった服・種類を今日の服から外す */
async function pruneToday() {
  const date = ymd(new Date()), day = state.days[date];
  if (!day) return;
  const shown = new Set(groupByCategory(state.categories, state.items, []).flatMap(g => g.list.map(i => i.id)));
  const ids = day.itemIds.filter(id => shown.has(id));
  if (ids.length !== day.itemIds.length) await setTodayItems(date, ids);
}

export async function recordFeeling(feeling, temp, now = new Date()) {
  const record = { id: uuid(), recordedAt: isoWithOffset(now), feeling, temp, wornItemIds: [...(state.days[ymd(now)]?.itemIds ?? [])] };
  state.feelings.push(record);
  await db.put('feelings', record);
  return record;
}

export async function deleteFeeling(id) {
  state.feelings = state.feelings.filter(f => f.id !== id);
  await db.del('feelings', id);
}

export async function saveItem(item) {
  const k = state.items.findIndex(i => i.id === item.id);
  if (k >= 0) state.items[k] = item; else state.items.push(item);
  await db.put('items', item);
  await pruneToday();
}

export const hideItem = (id, hidden) => saveItem({ ...state.items.find(i => i.id === id), hidden });

export async function saveCategory(cat) {
  const k = state.categories.findIndex(c => c.id === cat.id);
  if (k >= 0) state.categories[k] = cat; else state.categories.push(cat);
  state.categories.sort((a, b) => a.order - b.order);
  await db.put('categories', cat);
  await pruneToday();
}

/** 服が1着もない種類だけ消せる(記録の服の名前を失わないため) */
export async function deleteCategory(id) {
  if (state.items.some(i => i.categoryId === id)) throw new Error('category not empty');
  state.categories = state.categories.filter(c => c.id !== id);
  await db.del('categories', id);
  await pruneToday();
}
