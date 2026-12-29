process.env.TZ = 'Europe/Istanbul';
import test from 'node:test';
import assert from 'node:assert/strict';
import { dateKey, monthGrid, matches, hitsStroke, mergeEntries, parseEntry, applyEdit, blank, sync, eraseStroke, shapePoints, hitsItem, shiftAnchors, isEmpty, pickInside } from '../core.js';

const stroke = (x) => ({ c: '#1e2a5c', w: 3, p: [[x, 0, 0.5], [x, 100, 0.5]] });

// Bellekte çalışan Drive: içerik değişince md5 değişir, gerçek API gibi.
function fakeDrive() {
  const files = [];
  let n = 0;
  const meta = (f) => ({ id: f.id, name: f.name, md5Checksum: 'md5:' + f.body });
  const find = (id) => files.find((f) => f.id === id);
  return {
    files,
    list: async (dates) => files.filter((f) => !f.trashed && (!dates || dates.includes(f.name.replace('.json', '')))).map(meta),
    meta: async (id) => { const f = find(id); return f && !f.trashed ? meta(f) : null; },
    read: async (id) => find(id).body,
    create: async (name, body) => { const f = { id: 'f' + ++n, name, body }; files.push(f); return meta(f); },
    update: async (id, body) => { find(id).body = body; return meta(find(id)); },
    trash: async (id) => { find(id).trashed = true; },
    photos: [],
    putPhoto: async function (id) { this.photos.push(id); },
  };
}

function device(drive) {
  const days = new Map(), unsent = new Set();
  const store = {
    unsent: async (id) => (unsent.has(id) ? 'veri' : null),
    sent: async (id) => { unsent.delete(id); },
    days: async () => [...days.values()],
    get: async (date) => days.get(date),
    update: async (date, fn) => { const r = fn(days.get(date) ?? blank(date)); days.set(date, r); return r; },
  };
  return {
    days,
    unsent,
    write(date, content) {
      const r = days.get(date) ?? blank(date);
      days.set(date, applyEdit(r, r.rev, { mood: r.mood, text: r.text, strokes: r.strokes, ...content }));
    },
    text: (date) => days.get(date)?.text,
    sync: (dates) => sync(store, drive, dates),
  };
}

const D = '2026-12-29';

test('dateKey yerel günü verir, UTC gününü değil', () => {
  assert.equal(dateKey(new Date(2026, 11, 29, 0, 30)), '2026-12-29');
});

test('monthGrid pazartesiden başlar ve ayın tüm günlerini içerir', () => {
  const grid = monthGrid(2026, 11); // 1 Aralık 2026 salı
  assert.deepEqual(grid.slice(0, 2), [null, '2026-12-01']);
  assert.equal(grid.at(-1), '2026-12-31');
});

test('arama Türkçe büyük-küçük harfi tanır', () => {
  assert.ok(matches({ text: 'İstanbul ve IŞIK' }, 'istanbul'));
  assert.ok(matches({ text: 'İstanbul ve IŞIK' }, 'ışık'));
  assert.ok(!matches({ text: 'İstanbul' }, 'ankara'));
});

test('silgi iki seyrek noktanın arasındaki çizgiye de değer', () => {
  assert.ok(hitsStroke(stroke(10), 14, 50, 6));
  assert.ok(!hitsStroke(stroke(10), 30, 50, 6));
  assert.ok(hitsStroke({ p: [[5, 5, 0.5]] }, 6, 6, 6), 'tek noktalık çizgi');
});

test('birleştirme iki yazıyı da korur, buradaki önce gelir', () => {
  const m = mergeEntries({ ...blank(D), text: 'sabah', mood: 'mutlu', strokes: [stroke(1)] }, { ...blank(D), text: 'akşam', mood: 'uzgun', strokes: [stroke(1), stroke(2)] });
  assert.ok(m.text.startsWith('sabah') && m.text.includes('akşam'));
  assert.equal(m.mood, 'mutlu');
  assert.equal(m.strokes.length, 2, 'aynı çizgi iki kez eklenmez');
});

test('birleştirme, biri diğerini içeriyorsa yazıyı tekrarlamaz', () => {
  const a = { ...blank(D), text: 'sabah' };
  const b = { ...blank(D), text: 'sabah ve akşam', mood: 'uzgun' };
  assert.equal(mergeEntries(a, b).text, 'sabah ve akşam');
  assert.equal(mergeEntries(b, a).text, 'sabah ve akşam');
  assert.equal(mergeEntries(a, b).mood, 'uzgun');
});

test('parseEntry bozuk içeriği reddeder', () => {
  assert.throws(() => parseEntry('{yarım'));
  assert.throws(() => parseEntry('{"text":5,"strokes":[]}'));
  assert.throws(() => parseEntry('{"text":"a","strokes":[{"c":"red","w":3,"p":[[1,2,"x"]]}]}'));
});

test('bir cihazda yazılan gün diğerinde görünür', async () => {
  const drive = fakeDrive(), pc = device(drive), tablet = device(drive);
  pc.write(D, { text: 'merhaba', mood: 'mutlu', strokes: [stroke(1)] });
  await pc.sync();
  await tablet.sync();
  assert.equal(tablet.text(D), 'merhaba');
  assert.equal(tablet.days.get(D).mood, 'mutlu');
  assert.equal(tablet.days.get(D).strokes.length, 1);
  assert.equal(pc.days.get(D).dirty, false);
});

test('aynı gün iki cihazda değişirse iki yazı da iki cihazda kalır', async () => {
  const drive = fakeDrive(), pc = device(drive), phone = device(drive);
  pc.write(D, { text: 'ortak' });
  await pc.sync(); await phone.sync();
  pc.write(D, { text: 'ortak bilgisayar' });
  phone.write(D, { text: 'ortak telefon' });
  await pc.sync(); await phone.sync(); await pc.sync();
  for (const d of [pc, phone]) {
    assert.ok(d.text(D).includes('ortak bilgisayar'));
    assert.ok(d.text(D).includes('ortak telefon'));
  }
  assert.equal(drive.files.length, 1);
});

test('internetsiz iki cihazda ayrı ayrı başlanan gün birleşir', async () => {
  const drive = fakeDrive(), pc = device(drive), phone = device(drive);
  pc.write(D, { text: 'pc' }); phone.write(D, { text: 'telefon' });
  await pc.sync(); await phone.sync();
  assert.ok(phone.text(D).includes('pc') && phone.text(D).includes('telefon'));
  assert.equal(drive.files.length, 1);
});

test('yükleme sürerken yazılanlar kaybolmaz ve sonra yüklenir', async () => {
  const drive = fakeDrive(), pc = device(drive);
  const create = drive.create;
  drive.create = async (...a) => { const r = await create(...a); pc.write(D, { text: 'bir iki' }); return r; };
  pc.write(D, { text: 'bir' });
  await pc.sync();
  assert.equal(pc.text(D), 'bir iki');
  assert.equal(pc.days.get(D).dirty, true);
  await pc.sync();
  assert.equal(JSON.parse(drive.files[0].body).text, 'bir iki');
});

test('indirme sürerken yazılanlar kaybolmaz', async () => {
  const drive = fakeDrive(), pc = device(drive), phone = device(drive);
  pc.write(D, { text: 'uzak' }); await pc.sync();
  const read = drive.read;
  drive.read = async (id) => { const b = await read(id); phone.write(D, { text: 'yerel' }); return b; };
  await phone.sync();
  assert.ok(phone.text(D).includes('uzak') && phone.text(D).includes('yerel'));
});

test('boş gün Drive\'a yüklenmez', async () => {
  const drive = fakeDrive(), pc = device(drive);
  pc.write(D, { text: '  ' });
  await pc.sync();
  assert.equal(drive.files.length, 0);
});

test('aynı günün iki dosyası teke iner, içerik korunur', async () => {
  const drive = fakeDrive(), pc = device(drive);
  const body = (text) => JSON.stringify({ date: D, mood: null, text, strokes: [] });
  await drive.create(D + '.json', body('ilk')); await drive.create(D + '.json', body('ikinci'));
  await pc.sync();
  const left = drive.files.filter((f) => !f.trashed);
  assert.equal(left.length, 1);
  assert.ok(left[0].body.includes('ilk') && left[0].body.includes('ikinci'));
});

test('Drive\'dan silinen gün cihazdan silinmez, geri yüklenir', async () => {
  const drive = fakeDrive(), pc = device(drive);
  pc.write(D, { text: 'değerli' }); await pc.sync();
  drive.files.length = 0;
  await pc.sync();
  assert.equal(pc.text(D), 'değerli');
  assert.equal(drive.files.length, 1);
});

test('okunamayan dosyanın üstüne yazılmaz, diğer günler eşitlenir', async () => {
  const drive = fakeDrive(), pc = device(drive);
  await drive.create(D + '.json', '{bozuk');
  await drive.create('2026-12-28.json', JSON.stringify({ mood: null, text: 'dün', strokes: [] }));
  pc.write(D, { text: 'yerel' });
  const { failed } = await pc.sync();
  assert.deepEqual(failed, [D]);
  assert.equal(drive.files[0].body, '{bozuk');
  assert.equal(pc.text(D), 'yerel');
  assert.equal(pc.text('2026-12-28'), 'dün');
});

test('kayıt ile ekran arasında eşitleme girdiyse düzenleme onu ezmez', () => {
  const r = { ...blank(D), text: 'uzaktan gelen', rev: 4 };
  assert.equal(applyEdit(r, 4, { text: 'yeni', mood: null, strokes: [] }).text, 'yeni');
  const merged = applyEdit(r, 3, { text: 'yeni', mood: null, strokes: [] }).text;
  assert.ok(merged.includes('uzaktan gelen') && merged.includes('yeni'));
});

test('Drive listesi geriden gelse de silinen yazı geri gelmez, dosya çoğalmaz', async () => {
  const drive = fakeDrive(), pc = device(drive), list = drive.list;
  drive.list = async () => [];              // yeni dosya henüz listede yok
  pc.write(D, { text: 'bir iki' }); await pc.sync([D]);
  const stale = await list();
  pc.write(D, { text: 'bir iki üç' }); await pc.sync([D]);
  drive.list = async () => stale;           // liste eski md5'i gösteriyor
  pc.write(D, { text: 'bir' }); await pc.sync([D]);
  assert.equal(drive.files.length, 1);
  assert.equal(pc.text(D), 'bir');
  assert.equal(JSON.parse(drive.files[0].body).text, 'bir');
});

test('kısmi eşitleme diğer günlere dokunmaz', async () => {
  const drive = fakeDrive(), pc = device(drive);
  pc.write(D, { text: 'bugün' }); pc.write('2026-12-28', { text: 'dün' });
  await pc.sync([D]);
  assert.deepEqual(drive.files.map((f) => f.name), [D + '.json']);
});

test('ağ hatası bildirilir ve yerel yazı kalır', async () => {
  const drive = fakeDrive(), pc = device(drive);
  drive.create = async () => { throw new Error('ağ'); };
  pc.write(D, { text: 'yerel' });
  await assert.rejects(pc.sync(), /ağ/);
  assert.equal(pc.text(D), 'yerel');
  assert.equal(pc.days.get(D).dirty, true);
});

const item = (id, more) => ({ id, x: 0.5, y: 1, w: 5, a: 1, r: 0, p: 0, cikartma: 'kalp', ...more });
const PHOTO = 'a'.repeat(32);

test('silgi çizginin yalnız dokunduğu parçayı siler', () => {
  const pieces = eraseStroke({ c: '#1e2a5c', w: 3, s: 'kesik', p: [[0, 0, 0.5], [100, 0, 0.5]] }, 50, 0, 10, false);
  assert.equal(pieces.length, 2);
  const [left, right] = pieces;
  assert.equal(left.s, 'kesik', 'çizgi tipi korunur');
  assert.ok(left.p.at(-1)[0] <= 40 && left.p.at(-1)[0] >= 35);
  assert.ok(right.p[0][0] >= 60 && right.p[0][0] <= 65);
});

test('silgi dokunmadığı çizgiyi değiştirmez, tamamını sil seçiliyse hepsini siler', () => {
  const s = { c: '#1e2a5c', w: 3, p: [[0, 0, 0.5], [100, 0, 0.5]] };
  assert.equal(eraseStroke(s, 50, 40, 10, false), null);
  assert.deepEqual(eraseStroke(s, 50, 0, 10, true), []);
  assert.deepEqual(eraseStroke({ ...s, p: [[5, 5, 0.5]] }, 5, 5, 10, false), []);
});

test('şekiller sürüklenen kutuyu doldurur', () => {
  const span = (p, i) => [Math.min(...p.map((q) => q[i])), Math.max(...p.map((q) => q[i]))].map(Math.round);
  for (const kind of ['daire', 'kare', 'ucgen']) {
    const p = shapePoints(kind, [10, 20], [110, 220], false);
    assert.deepEqual([span(p, 0), span(p, 1)], [[10, 110], [20, 220]], kind);
    assert.deepEqual(p[0], p.at(-1), kind + ' kapalı');
  }
  assert.deepEqual(shapePoints('cizgi', [0, 0], [50, 10], false).map((q) => q.slice(0, 2)), [[0, 0], [50, 10]]);
});

test('kareye yakın kutu tam kare olur, eşit istenirse hep olur', () => {
  const size = (p) => Math.round(Math.max(...p.map((q) => q[0])) - Math.min(...p.map((q) => q[0]))) - Math.round(Math.max(...p.map((q) => q[1])) - Math.min(...p.map((q) => q[1])));
  assert.equal(size(shapePoints('kare', [0, 0], [100, 95], false)), 0);
  assert.notEqual(size(shapePoints('kare', [0, 0], [100, 50], false)), 0);
  assert.equal(size(shapePoints('daire', [0, 0], [-100, 50], true)), 0);
});

test('okun ucu sürüklemenin bittiği yerdedir', () => {
  const p = shapePoints('ok', [0, 0], [100, 0], false).map((q) => q.slice(0, 2));
  assert.deepEqual(p[0], [0, 0]);
  assert.equal(p.filter(([x, y]) => x === 100 && y === 0).length, 2, 'gövde ve iki kanat uçta birleşir');
  assert.ok(p.some(([x, y]) => x < 100 && y > 0) && p.some(([x, y]) => x < 100 && y < 0));
});

test('dönmüş resme dokunma doğru algılanır', () => {
  const i = { x: 0, y: 0, w: 100, a: 0.2, r: 90 };
  assert.ok(hitsItem(i, 0, 45));
  assert.ok(!hitsItem(i, 45, 0));
});

test('çıkartma bağlı olduğu paragrafı izler', () => {
  const at = (p) => [item('a', { p })];
  assert.equal(shiftAnchors(at(2), 'a\nb\nc', 'yeni\na\nb\nc')[0].p, 3, 'öne paragraf eklendi');
  assert.equal(shiftAnchors(at(0), 'a\nb', 'a\nb\nc')[0].p, 0, 'sona eklenince yerinde kalır');
  assert.equal(shiftAnchors(at(2), 'a\nb\nc', 'a')[0].p, 0, 'paragrafı silinirse kalan sona bağlanır');
  assert.equal(shiftAnchors(at(-1), 'a', 'b\na')[0].p, -1, 'kalem alanındaki yerinde kalır');
  const same = at(1);
  assert.equal(shiftAnchors(same, 'a\nb', 'a\nbc'), same, 'satır sayısı aynıysa iş yapılmaz');
});

test('birleştirmede çıkartmalar çoğalmaz, diğer yazınınkiler paragrafıyla gelir', () => {
  const mine = { ...blank(D), text: 'bir', items: [item('a', { x: 0.1 })], style: null };
  const other = { ...blank(D), text: 'iki', items: [item('a', { x: 0.9 }), item('b')], style: { zemin: 'kareli', kagit: '#ffffff', yazi: '#1e2a5c' } };
  const m = mergeEntries(mine, other);
  assert.deepEqual(m.items.map((i) => i.id), ['a', 'b']);
  assert.equal(m.items[0].x, 0.1);
  assert.equal(m.text.split('\n')[m.items[1].p], 'iki');
  assert.equal(m.style.zemin, 'kareli');
});

test('eski günlük dosyaları açılır, bozuk eklentiler reddedilir', () => {
  const old = parseEntry('{"mood":null,"text":"a","strokes":[]}');
  assert.deepEqual([old.items, old.style], [[], null]);
  const body = (more) => JSON.stringify({ text: 'a', strokes: [], ...more });
  assert.equal(parseEntry(body({ items: [item('x')] })).items.length, 1);
  assert.throws(() => parseEntry(body({ items: [{ ...item('x'), w: 'geniş' }] })));
  assert.throws(() => parseEntry(body({ items: [{ ...item('x'), cikartma: undefined, foto: '../gizli' }] })));
  assert.throws(() => parseEntry(body({ style: { zemin: 'kareli', kagit: 'url(x)', yazi: '#000000' } })));
});

test('yalnız çıkartması olan gün boş sayılmaz', () => {
  assert.ok(isEmpty(blank(D)));
  assert.ok(!isEmpty({ ...blank(D), items: [item('a')] }));
});

test('fotoğraf günden önce ve bir kez yüklenir', async () => {
  const drive = fakeDrive(), pc = device(drive);
  pc.unsent.add(PHOTO);
  pc.write(D, { items: [item('a', { cikartma: undefined, foto: PHOTO })] });
  const create = drive.create;
  drive.create = async (...a) => { assert.deepEqual(drive.photos, [PHOTO]); return create(...a); };
  await pc.sync();
  pc.write(D, { text: 'sonra' }); await pc.sync();
  assert.deepEqual(drive.photos, [PHOTO]);
});

test('fotoğraf yüklenemezse gün de yüklenmez', async () => {
  const drive = fakeDrive(), pc = device(drive);
  pc.unsent.add(PHOTO);
  drive.putPhoto = async () => { throw new Error('ağ'); };
  pc.write(D, { items: [item('a', { cikartma: undefined, foto: PHOTO })] });
  await assert.rejects(pc.sync(), /ağ/);
  assert.equal(drive.files.length, 0);
  assert.equal(pc.days.get(D).dirty, true);
});

test('tahta da günler gibi eşitlenir', async () => {
  const drive = fakeDrive(), pc = device(drive), tablet = device(drive);
  pc.write('tahta', { strokes: [stroke(1)] }); await pc.sync();
  await tablet.sync();
  assert.equal(drive.files[0].name, 'tahta.json');
  assert.equal(tablet.days.get('tahta').strokes.length, 1);
});

test('kutuya alınan çizimler bütün seçilir, komşusu seçilmez', () => {
  const boxes = [[0, 0, 100, 100], [90, 0, 300, 100], [20, 20, 60, 130]];
  assert.deepEqual(pickInside(boxes, [-10, -10, 110, 110]), { picked: [0, 2], box: [0, 0, 100, 130] });
  assert.deepEqual(pickInside(boxes, [110, 110, -10, -10]).picked, [0, 2], 'ters yöne sürüklenen kutu da aynı');
  assert.equal(pickInside(boxes, [400, 400, 500, 500]), null);
});
