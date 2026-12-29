import { MOODS, isEmpty, parseEntry, restore, serialize } from './core.js';
import * as photos from './photos.js';
import * as store from './store.js';
import { unzip, zip } from './zip.js';

// Bütün günlük tek dosyada. İçindeki adlar Drive'daki Günlük klasörüyle aynıdır;
// o klasör Drive'dan ZIP olarak indirilirse o da geri yüklenebilir.

const photoIds = (days) => new Set(days.flatMap((d) => d.items ?? []).map((i) => i.foto).filter(Boolean));

// Bu cihazda olmayan fotoğrafları Drive'dan indirir, alınamayanların sayısını döner.
export async function gather() {
  let missing = 0;
  for (const id of photoIds(await store.days())) await photos.fetch(id).catch(() => missing++);
  return missing;
}

export async function save() {
  const all = await store.days(), done = { days: 0, photos: 0, missing: 0 };
  async function* files() {
    let text = '';
    for (const { date } of all) {
      const r = await store.get(date);
      if (isEmpty(r)) continue;
      done.days++;
      if (r.text.trim()) text += `${date}${r.mood ? ` (${MOODS[r.mood]})` : ''}\n\n${r.text}\n\n\n`;
      yield { name: `${date}.json`, blob: new Blob([serialize(r)]) };
    }
    yield { name: 'gunluk.txt', blob: new Blob([text]) };
    for (const id of photoIds(all)) {
      const blob = await photos.fetch(id).catch(() => null);
      if (!blob) { done.missing++; continue; }
      done.photos++;
      yield { name: `foto-${id}.${blob.type.slice(6)}`, blob };
    }
  }
  return { file: await zip(files()), ...done };
}

const TYPES = { 0xff: 'image/jpeg', 0x89: 'image/png', 0x52: 'image/webp' }; // dosyanın ilk baytı

// Cihazdaki hiçbir yazıyı silmez; farklı olan günü birleştirir.
export async function load(file) {
  const done = { days: 0, photos: 0, bad: 0 };
  for await (const { name, read } of unzip(file)) {
    const date = /(?:^|\/)(\d{4}-\d\d-\d\d|tahta)(?: ?\(\d+\))?\.json$/.exec(name)?.[1];
    const foto = /(?:^|\/)foto-([0-9a-f]{32})(?:\.\w+)?$/.exec(name)?.[1];
    if (!date && !foto) continue;
    let entry, bytes;
    try {
      bytes = await read();
      if (date) entry = parseEntry(new TextDecoder().decode(bytes));
      else if (await photos.nameOf(bytes) !== foto) throw new Error('Fotoğraf bozuk');
    } catch (e) {
      console.warn(name, e);
      done.bad++;
      continue;
    }
    if (date) {
      await store.update(date, (r) => restore(r, entry));
      done.days++;
    } else {
      if (!await store.getPhoto(foto)) await store.addPhoto(foto, new Blob([bytes], { type: TYPES[bytes[0]] ?? 'image/webp' }), false);
      done.photos++;
    }
  }
  return done;
}
