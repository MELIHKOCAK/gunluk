import * as store from './store.js';
import * as drive from './drive.js';
import { stickerUrl } from './stickers.js';

const LONGEST = 1600;

// Küçültüp yeniden kodlar; böylece konum gibi gizli bilgiler de dosyada kalmaz.
export async function add(file) {
  let bitmap;
  try { bitmap = await createImageBitmap(file); } catch { throw new Error(`“${file.name}” açılamadı. JPEG, PNG ya da WebP dene`); }
  const k = Math.min(1, LONGEST / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * k));
  canvas.height = Math.max(1, Math.round(bitmap.height * k));
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const encode = (type) => new Promise((resolve) => canvas.toBlob(resolve, type, 0.82));
  let blob = await encode('image/webp');
  if (blob.type !== 'image/webp' && file.type !== 'image/png') blob = await encode('image/jpeg');
  const foto = await nameOf(await blob.arrayBuffer());
  if (!await store.getPhoto(foto)) await store.addPhoto(foto, blob, false);
  return { foto, a: Math.round(canvas.height / canvas.width * 1000) / 1000 };
}

export async function nameOf(bytes) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return [...hash.slice(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const urls = new Map();

// Cihazdaki fotoğraf; yoksa Drive'dan iner ve cihazda kalır.
export async function fetch(id) {
  let blob = await store.getPhoto(id);
  if (!blob) {
    blob = await drive.getPhoto(id);
    await store.addPhoto(id, blob, true);
  }
  return blob;
}

// Fotoğraf yalnızca ekrana gelince indirilir ve belleğe alınır.
export function url(item) {
  if (!item.foto) return Promise.resolve(stickerUrl(item.cikartma));
  if (!urls.has(item.foto)) {
    const wait = fetch(item.foto).then((blob) => URL.createObjectURL(blob));
    urls.set(item.foto, wait);
    wait.catch(() => urls.delete(item.foto)); // sonraki eşitlemede yeniden denensin
  }
  return urls.get(item.foto);
}

export function release(items) {
  const keep = new Set(items.map((i) => i.foto));
  for (const [id, wait] of urls) {
    if (keep.has(id)) continue;
    urls.delete(id);
    wait.then(URL.revokeObjectURL, () => {});
  }
}
