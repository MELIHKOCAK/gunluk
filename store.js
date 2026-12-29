import { blank } from './core.js';

// Cihazdaki depo. Çizimler ayrı durur ki takvim ve arama onları belleğe almasın.
const db = new Promise((resolve, reject) => {
  const q = indexedDB.open('gunluk', 2);
  q.onupgradeneeded = (e) => {
    if (e.oldVersion < 1) {
      q.result.createObjectStore('gunler', { keyPath: 'date' });
      q.result.createObjectStore('cizimler');
    }
    q.result.createObjectStore('fotolar', { keyPath: 'id' });
  };
  q.onsuccess = () => {
    q.result.onversionchange = () => q.result.close(); // yeni sürüm açılan pencereyi bekletme
    resolve(q.result);
  };
  q.onerror = () => reject(q.error);
});

async function tx(mode, run) {
  const t = (await db).transaction(['gunler', 'cizimler', 'fotolar'], mode);
  return new Promise((resolve, reject) => {
    let result;
    t.oncomplete = () => resolve(result);
    t.onabort = () => reject(t.error ?? new Error('Kayıt iptal edildi'));
    run(t.objectStore('gunler'), t.objectStore('cizimler'), (value) => { result = value; }, t.objectStore('fotolar'));
  });
}

// Çizimsiz kayıtlar, tarihe göre sıralı; sınır verilmezse tahta da gelir.
export const days = (from = '0', to = 'z') => tx('readonly', (gunler, _, done) => {
  gunler.getAll(IDBKeyRange.bound(from, to)).onsuccess = (e) => done(e.target.result);
});

function read(gunler, cizimler, date, then) {
  gunler.get(date).onsuccess = (g) => {
    cizimler.get(date).onsuccess = (c) => then(g.target.result && { ...blank(date), ...g.target.result, strokes: c.target.result ?? [] });
  };
}

export const get = (date) => tx('readonly', (gunler, cizimler, done) => read(gunler, cizimler, date, done));

// Oku-değiştir-yaz tek işlemdir; eşitleme ile klavye birbirinin üstüne yazamaz.
export const update = (date, change) => tx('readwrite', (gunler, cizimler, done) => {
  read(gunler, cizimler, date, (old) => {
    const next = change(old ?? blank(date));
    const { strokes, ...day } = next;
    gunler.put({ ...day, drawn: strokes.length + next.items.length > 0 });
    if (strokes !== old?.strokes) cizimler.put(strokes, date);
    done(next);
  });
});

export const addPhoto = (id, blob, sent) => tx('readwrite', (_, __, ___, fotolar) => fotolar.put({ id, blob, sent }));

// Başka bir Drive hesabına geçildi: her şey yeniden gönderilecek sayılır. there: orada zaten duran fotoğraflar.
export const restart = (there) => tx('readwrite', (gunler, _, __, fotolar) => {
  const each = (from, change) => {
    from.openCursor().onsuccess = ({ target: { result: at } }) => {
      if (!at) return;
      change(at);
      at.continue();
    };
  };
  each(gunler, (at) => at.update({ ...at.value, dirty: true, base: null, fileId: null }));
  each(fotolar, (at) => { if (at.value.sent !== there.has(at.key)) at.update({ ...at.value, sent: there.has(at.key) }); });
});

const photo = (id) => tx('readonly', (_, __, done, fotolar) => { fotolar.get(id).onsuccess = (e) => done(e.target.result); });
export const getPhoto = async (id) => (await photo(id))?.blob;

export async function unsent(id) {
  const p = await photo(id);
  return p && !p.sent ? p.blob : null;
}
export const sent = async (id) => addPhoto(id, await getPhoto(id), true);
