import { IMAGE_LONG_SIDE } from './config.js';

/** 撮影ファイルを長辺800pxのJPEG Blobに縮小する */
export async function shrink(file) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, IMAGE_LONG_SIDE / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  canvas.getContext('2d').drawImage(bmp, 0, 0, w, h);
  bmp.close();
  return new Promise((resolve, reject) => canvas.toBlob(b => (b ? resolve(b) : reject(new Error('toBlob'))), 'image/jpeg', 0.85));
}

const urls = new Map(); // item.id → {blob, url}

/** 服の写真の表示用URL。Blobが同じ間は同じURLを返す。写真がなければ null */
export function urlFor(item) {
  if (!item || !item.photo) return null;
  const hit = urls.get(item.id);
  if (hit && hit.blob === item.photo) return hit.url;
  if (hit) URL.revokeObjectURL(hit.url);
  const url = URL.createObjectURL(item.photo);
  urls.set(item.id, { blob: item.photo, url });
  return url;
}
