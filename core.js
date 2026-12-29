// Saf mantık: tarayıcıya ve ağa dokunmaz, node --test ile sınanır.

export const MOODS = {
  mutlu: 'Mutlu',
  huzurlu: 'Huzurlu',
  durgun: 'Durgun',
  uzgun: 'Üzgün',
  kizgin: 'Kızgın',
};

const pad = (n) => String(n).padStart(2, '0');

export const dateKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function monthGrid(year, month) {
  const lead = (new Date(year, month, 1).getDay() + 6) % 7;
  const count = new Date(year, month + 1, 0).getDate();
  return [...Array(lead).fill(null), ...Array.from({ length: count }, (_, i) => dateKey(new Date(year, month, i + 1)))];
}

export const matches = (day, query) => day.text.toLocaleLowerCase('tr').includes(query.toLocaleLowerCase('tr'));

export function hitsStroke(stroke, x, y, radius) {
  const p = stroke.p;
  return p.some(([bx, by], i) => {
    const [ax, ay] = p[Math.max(0, i - 1)];
    const dx = bx - ax, dy = by - ay;
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(x - ax - t * dx, y - ay - t * dy) <= radius;
  });
}

// Silginin değdiği yeri keser. Değmediyse null, değdiyse kalan parçalar.
export function eraseStroke(s, x, y, radius, whole) {
  if (!hitsStroke(s, x, y, radius)) return null;
  if (whole) return [];
  const pieces = [[]];
  const visit = (q) => {
    if (Math.hypot(q[0] - x, q[1] - y) > radius) pieces.at(-1).push(q);
    else if (pieces.at(-1).length) pieces.push([]);
  };
  s.p.forEach((b, i) => {
    const a = s.p[i - 1];
    if (a && hitsStroke({ p: [a, b] }, x, y, radius)) { // uzun kenarı ara noktalara böl
      const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (radius / 2));
      for (let j = 1; j < n; j++) visit(a.map((v, k) => Math.round((v + (b[k] - v) * j / n) * 100) / 100));
    }
    visit(b);
  });
  return pieces.filter((p) => p.length > 1).map((p) => ({ ...s, p }));
}

const round = (v) => Math.round(v * 10) / 10;

// Şekiller düz birer çizgidir; silgi, geri alma ve eşitleme onları ayrıca bilmez.
export function shapePoints(kind, [ax, ay], [bx, by], equal) {
  let w = bx - ax, h = by - ay;
  if (kind === 'cizgi' || kind === 'ok') {
    const angle = Math.atan2(h, w), length = Math.hypot(w, h), snapped = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
    const t = equal || Math.abs(angle - snapped) < 0.05 ? snapped : angle; // elle çizilen düz çizgi eğri kalmasın
    const at = (d, turn) => [round(ax + w + d * Math.cos(t + turn)), round(ay + h + d * Math.sin(t + turn)), 0.5];
    w = length * Math.cos(t);
    h = length * Math.sin(t);
    const line = [[ax, ay, 0.5], at(0, 0)], head = Math.min(28, length * 0.4);
    return kind === 'cizgi' ? line : [...line, at(head, Math.PI * 5 / 6), at(0, 0), at(head, -Math.PI * 5 / 6)];
  }
  const side = Math.max(Math.abs(w), Math.abs(h));
  if (equal || Math.abs(Math.abs(w) - Math.abs(h)) < side * 0.08) {
    w = side * (Math.sign(w) || 1);
    h = side * (Math.sign(h) || 1);
  }
  const unit = {
    kare: [[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]],
    ucgen: [[0.5, 0], [1, 1], [0, 1], [0.5, 0]],
    daire: Array.from({ length: 49 }, (_, i) => [0.5 + Math.cos(i % 48 * Math.PI / 24) / 2, 0.5 + Math.sin(i % 48 * Math.PI / 24) / 2]),
  }[kind];
  return unit.map(([x, y]) => [round(ax + w * x), round(ay + h * y), 0.5]);
}

// Fotoğraf ve çıkartma: x, y orta nokta, w genişlik, a boy/en oranı, r derece.
export function hitsItem(i, x, y) {
  const t = -i.r * Math.PI / 180, dx = x - i.x, dy = y - i.y;
  return Math.abs(dx * Math.cos(t) - dy * Math.sin(t)) <= i.w / 2 && Math.abs(dx * Math.sin(t) + dy * Math.cos(t)) <= i.w * i.a / 2;
}

// Ortası seçim kutusunda kalanlar bütün olarak seçilir; box hepsini saran alandır.
export function pickInside(boxes, [ax, ay, bx, by]) {
  const within = (v, a, b) => v >= Math.min(a, b) && v <= Math.max(a, b);
  const picked = [...boxes.keys()].filter((i) => within((boxes[i][0] + boxes[i][2]) / 2, ax, bx) && within((boxes[i][1] + boxes[i][3]) / 2, ay, by));
  if (!picked.length) return null;
  const all = (k, best) => best(...picked.map((i) => boxes[i][k]));
  return { picked, box: [all(0, Math.min), all(1, Math.min), all(2, Math.max), all(3, Math.max)] };
}

// Günlük sayfasındaki resimler bir paragrafa (p) bağlıdır; yazı değişince paragrafıyla kayar. p = -1: kalem alanı.
export function shiftAnchors(items, before, after) {
  const a = before.split('\n'), b = after.split('\n');
  if (!items.length || a.length === b.length) return items;
  const most = Math.min(a.length, b.length);
  let head = 0, tail = 0;
  while (head < most && a[head] === b[head]) head++;
  while (tail < most - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  return items.map((i) => i.p < head ? i
    : { ...i, p: i.p >= a.length - tail ? i.p + b.length - a.length : Math.min(i.p, b.length - 1) });
}

// rev her içerik değişiminde artar; base, bu cihazın en son gördüğü Drive md5'idir.
export const blank = (date) => ({ date, mood: null, text: '', strokes: [], items: [], style: null, dirty: false, rev: 0, base: null, fileId: null });

export const isEmpty = (r) => !r.mood && !r.text.trim() && !r.strokes.length && !r.items.length;

function mergeText(a, b, from) {
  if (a.includes(b)) return a;
  if (b.includes(a)) return b;
  return `${a}\n\n(${from})\n${b}`;
}

export function mergeEntries(mine, other, from = 'Diğer cihazdan') {
  const known = new Set(mine.strokes.map((s) => JSON.stringify(s)));
  const ids = new Set(mine.items.map((i) => i.id));
  const text = mergeText(mine.text, other.text, from);
  const below = text === mine.text || text === other.text ? 0 : mine.text.split('\n').length + 2;
  return {
    mood: mine.mood ?? other.mood,
    style: mine.style ?? other.style,
    text,
    items: [...mine.items, ...other.items.filter((i) => !ids.has(i.id)).map((i) => (i.p >= 0 ? { ...i, p: i.p + below } : i))],
    strokes: [...mine.strokes, ...other.strokes.filter((s) => !known.has(JSON.stringify(s)))],
  };
}

// seenRev: ekranın en son gördüğü rev. Arada eşitleme yazdıysa üstüne yazmak yerine birleştirir.
export const applyEdit = (r, seenRev, content) => ({
  ...r,
  ...(r.rev === seenRev ? content : mergeEntries({ ...r, ...content }, r)),
  dirty: true,
  rev: r.rev + 1,
});

export const serialize = ({ date, mood, text, style, items, strokes }) => JSON.stringify({ date, mood, text, style, items, strokes });

// Yedekten dönen gün. Cihazdaki yazı silinmez; içerik zaten aynıysa kayda dokunulmaz.
export function restore(r, saved) {
  const next = { ...r, ...mergeEntries(r, saved, 'Yedekten') };
  return serialize(next) === serialize(r) ? r : { ...next, dirty: true, rev: r.rev + 1 };
}

const isColor = (c) => /^#[0-9a-f]{6}$/i.test(c);

const validStroke = (s) =>
  isColor(s?.c) && Number.isFinite(s.w) && Array.isArray(s.p) && s.p.length > 0 &&
  s.p.every((q) => Array.isArray(q) && q.length === 3 && q.every(Number.isFinite));

const validItem = (i) =>
  typeof i?.id === 'string' && [i.x, i.y, i.w, i.a, i.r].every(Number.isFinite) && i.w > 0 && i.a > 0 &&
  (i.p === undefined || (Number.isInteger(i.p) && i.p >= -1)) &&
  (i.foto === undefined ? /^[a-z]+$/.test(i.cikartma) : /^[0-9a-f]{32}$/.test(i.foto));

const validStyle = (s) => s === null || (/^[a-z]+$/.test(s?.zemin) && isColor(s.kagit) && isColor(s.yazi));

export function parseEntry(body) {
  const { mood, text, strokes, items = [], style = null } = JSON.parse(body);
  if (!Array.isArray(items) || !items.every(validItem) || !validStyle(style)) throw new Error('Geçersiz günlük dosyası');
  if (typeof text !== 'string' || !Array.isArray(strokes) || !strokes.every(validStroke)) throw new Error('Geçersiz günlük dosyası');
  return { mood: Object.hasOwn(MOODS, mood) ? mood : null, text, strokes, items, style };
}

// dates verilirse yalnızca o günler eşitlenir. Yerel yazı hiçbir durumda silinmez.
export async function sync(store, drive, dates) {
  const groups = new Map();
  for (const f of await drive.list(dates)) {
    const date = /^(\d{4}-\d\d-\d\d|tahta)\.json$/.exec(f.name)?.[1];
    if (date) groups.set(date, [...(groups.get(date) ?? []), f]);
  }
  const local = new Map((await store.days()).map((d) => [d.date, d]));
  const failed = [];

  async function syncDay(date) {
    const day = local.get(date);
    let files = groups.get(date) ?? [];
    // Drive listesi birkaç saniye geriden gelebilir; bilinen dosyanın son halini doğrudan sor.
    if (day?.fileId && (day.dirty || files[0]?.md5Checksum !== day.base)) {
      const known = await drive.meta(day.fileId);
      files = [...(known ? [known] : []), ...files.filter((f) => f.id !== day.fileId)];
    }
    // Her cihaz aynı dosyayı asıl saysın diye id'ye göre sıralı.
    const [main, ...extras] = files.sort((a, b) => (a.id < b.id ? -1 : 1));
    const changed = main && main.md5Checksum !== day?.base;

    if (changed || extras.length) {
      const bodies = await Promise.all([...(changed ? [main] : []), ...extras].map((f) => drive.read(f.id)));
      let remotes;
      try { remotes = bodies.map(parseEntry); } catch { failed.push(date); return; }
      await store.update(date, (r) => ({
        ...r,
        ...(r.dirty || extras.length
          ? remotes.reduce((a, b) => mergeEntries(a, b), r.dirty || !changed ? r : blank(date))
          : remotes[0]),
        dirty: r.dirty || extras.length > 0,
        rev: r.rev + 1,
        base: main.md5Checksum,
        fileId: main.id,
      }));
    } else if (main && !day.dirty) return;

    const r = await store.get(date);
    if (!r || (main ? !r.dirty : isEmpty(r))) return;
    // Önce fotoğraflar: diğer cihaz, dosyası henüz olmayan bir fotoğrafa rastlamasın.
    for (const { foto } of r.items) {
      const blob = foto && await store.unsent(foto);
      if (!blob) continue;
      await drive.putPhoto(foto, blob);
      await store.sent(foto);
    }
    const saved = main ? await drive.update(main.id, serialize(r)) : await drive.create(`${date}.json`, serialize(r));
    await store.update(date, (now) => ({ ...now, base: saved.md5Checksum, fileId: saved.id, dirty: now.rev !== r.rev }));
    for (const f of extras) await drive.trash(f.id);
  }

  const queue = new Set(dates ?? [...groups.keys(), ...local.keys()]).values();
  let error;
  const worker = async () => {
    for (const date of queue) {
      if (error) return;
      try { await syncDay(date); } catch (e) { error = e; }
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  if (error) throw error;
  return { failed };
}

