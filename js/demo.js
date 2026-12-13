// ?demo=1 かつDBが空のとき、demo.json を取り込む。写真の代わりに、服ごとの色で200x200のJPEGを描く。
import { bulkImport } from './store.js';

function swatch(hue) {
  const c = document.createElement('canvas');
  c.width = c.height = 200;
  const g = c.getContext('2d');
  g.fillStyle = `hsl(${hue} 22% 56%)`;
  g.fillRect(0, 0, 200, 200);
  return new Promise(resolve => c.toBlob(resolve, 'image/jpeg', 0.85));
}

export async function importDemo() {
  const data = await (await fetch('demo.json')).json();
  const items = await Promise.all(data.items.map(async ({ hue, ...it }) => ({ ...it, photo: hue == null ? null : await swatch(hue) })));
  await bulkImport({ ...data, items });
}
