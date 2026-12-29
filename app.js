import { MOODS, applyEdit, blank, dateKey, matches, monthGrid, shiftAnchors, sync } from './core.js';
import * as store from './store.js';
import * as drive from './drive.js';
import * as frame from './frame.js';
import * as photos from './photos.js';
import { pageItems } from './pageitems.js';
import { sheet } from './sheet.js';
import { setTool, tool } from './tool.js';
import { icon, toolbar } from './toolbar.js';

const $ = (id) => document.getElementById(id);
const toDate = (key) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d); };
const today = () => dateKey(new Date());
const say = (key, options) => toDate(key).toLocaleDateString('tr-TR', options);
const LONG = { day: 'numeric', month: 'long', weekday: 'long' };

function shift(key, n) {
  const d = toDate(key);
  d.setDate(d.getDate() + n);
  return dateKey(d);
}

const face = (mood) => icon(`yuz-${mood}`, 'yuz');

function warn(text) {
  $('uyari').textContent = text;
  $('uyari').hidden = !text;
}

/* Açık gün ya da tahta */

const BOARD = 'tahta';
let open = null;      // ekrandaki kayıt
let patch = null;     // henüz depoya yazılmamış değişiklik
let writing = null;   // süren yazma işi

const drawing = sheet($('tuval'), { onChange: edit });
const board = sheet($('tahta-tuval'), { infinite: true, onChange: edit, onPick: pick, onCut: cutToDay, onView: frame.place, image: picture });
const page = pageItems({
  page: $('gun'), text: $('yazi'), mirror: $('ayna'), canvas: $('tuval'),
  get: () => (open && open.date !== BOARD ? open.items : []),
  change(items, done) { open.items = items; if (done) edit({ items }); },
});

// Yeni gün, bu cihazda en son seçilen sayfa görünümüyle açılır.
const PLAIN = { zemin: 'cizgili', kagit: '#ffffff', yazi: '#1e2a5c' };
const look = (r) => r.style ?? (r.date === BOARD ? { ...PLAIN, zemin: 'noktali' } : JSON.parse(localStorage.getItem('sayfa')) ?? PLAIN);

function showLook() {
  const now = look(open);
  if (open.date === BOARD) return board.setStyle(now);
  $('gun').dataset.zemin = now.zemin;
  $('gun').style.setProperty('--kagit', now.kagit);
  $('yazi').style.color = now.yazi;
  drawing.setStyle(now);
}

function edit(change) {
  if (!open.style) change = { ...change, style: change.style ?? look(open) };
  Object.assign(open, change);
  patch = { ...patch, ...change };
  writing ??= flush();
}

async function flush() {
  const day = open;
  try {
    while (patch) {
      const change = patch;
      patch = null;
      let r;
      try {
        r = await store.update(day.date, (old) => applyEdit(old, day.rev, change));
      } catch (e) {
        patch = { ...change, ...patch };
        throw e;
      }
      const merged = r.rev !== day.rev + 1;
      if (!merged || !patch) day.rev = r.rev;
      if (merged && !patch) show(r);
    }
    warn('');
    want.add(day.date);
    scheduleSync();
  } catch (e) {
    console.error(e);
    warn('Yazın bu cihaza kaydedilemedi. Sayfayı kapatmadan yazını kopyala; cihazda boş yer olup olmadığına bak.');
  } finally {
    writing = null;
  }
}

function fitText() {
  if (CSS.supports('field-sizing', 'content')) return;
  $('yazi').style.height = 'auto';
  $('yazi').style.height = `${$('yazi').scrollHeight}px`;
}

function showMood() {
  for (const b of $('duygular').children) {
    const on = b.dataset.duygu === open.mood;
    b.setAttribute('aria-pressed', on);
    b.className = on ? `iz ${open.mood}` : '';
  }
}

function show(r) {
  const same = open?.date === r.date;
  open = r;
  if (!same) { pictures.clear(); board.release(); }
  photos.release(r.items);
  if (r.date === BOARD) {
    board.set(r, look(r));
    if (!same && !board.placed) {
      board.placed = true;
      const seen = JSON.parse(localStorage.getItem('tahta-gorunum'));
      if (seen) Object.assign(board.view, seen); else requestAnimationFrame(board.showAll);
    }
    return;
  }
  const box = $('yazi');
  if (box.value !== r.text) {
    const at = box.selectionStart;
    box.value = r.text;
    if (same) box.setSelectionRange(at, at);
    fitText();
  }
  showMood();
  const drawn = r.strokes.length > 0 || r.items.some((i) => i.p === -1);
  if (!same || drawn) showPen(drawn);
  drawing.set(r, look(r), Math.max(0, ...r.items.filter((i) => i.p === -1).map((i) => i.y + i.w * i.a / 2)));
  showLook();
  page.render();
}

function showPen(on) {
  $('kalem').hidden = !on;
  document.body.classList.toggle('kalem-acik', on);
}

// Kaydı açar; beklerken başka yere geçildiyse ya da kaydedilmemiş yazı varsa ekrana dokunmaz.
async function openRecord(date) {
  const r = (await store.get(date)) ?? blank(date);
  while (writing) await writing;
  if (route().date !== date) return false;
  if (open?.date === date && open.rev === r.rev) return true;
  if (patch) { // son yazma başarısız olduysa yazıyı ekranda tut
    warn('Son yazın kaydedilemedi. Başka yere geçmeden önce kopyala.');
    return false;
  }
  show(r);
  return true;
}

let lastDay = null; // tahtadan alınan çizimin gideceği gün

async function showDay(date) {
  if (!await openRecord(date)) return;
  lastDay = date;
  const now = today();
  $('tarih').textContent = say(date, date.slice(0, 4) === now.slice(0, 4) ? LONG : { ...LONG, year: 'numeric' });
  $('soru').textContent = date === now ? 'Bugün nasılsın?' : 'O gün nasıldın?';
  $('yazi').placeholder = date === now ? 'Bugün neler oldu, ne hissettin?' : 'O gün neler olmuştu?';
  $('onceki').href = `#${shift(date, -1)}`;
  if (date < now) $('sonraki').href = `#${shift(date, 1)}`; else $('sonraki').removeAttribute('href');
}

/* Fotoğraf ve çıkartma */

const newId = () => crypto.randomUUID().slice(0, 8);
const pictures = new Map(); // tahtada çizilen resimler

function picture(i, again) {
  const key = i.foto ?? i.cikartma;
  let img = pictures.get(key);
  if (!img) {
    img = new Image();
    pictures.set(key, img);
    photos.url(i).then((src) => { img.onload = again; img.src = src; },
      () => setTimeout(() => pictures.delete(key), 10000)); // Drive'a her karede sorma
  }
  return img.naturalWidth ? img : null;
}

function pick(item, e) {
  const find = () => board.items.find((i) => i.id === item.id);
  frame.show($('tahta-tuval').parentElement, {
    get: () => { const i = find(); return i && board.toScreen(i); },
    set: (q) => { const old = find(), next = { ...old, ...board.fromScreen(q) }; board.changeItems(board.items.map((i) => (i === old ? next : i)), false); },
    done: () => board.changeItems(board.items, true),
    remove: () => board.changeItems(board.items.filter((i) => i.id !== item.id), true),
  }, e);
}

function addToBoard(content, width) {
  const area = $('tahta-tuval'), step = (board.items.length % 5) * 18;
  const item = { id: newId(), ...content, ...board.fromScreen({ x: area.clientWidth / 2 + step, y: area.clientHeight / 2 + step, w: width, r: 0 }) };
  board.changeItems([...board.items, item], true);
  setTool({ name: 'el' });
  pick(item);
}

function addToDay(content, width) {
  const at = $('gun').getBoundingClientRect(), step = (open.items.length % 5) * 18;
  const item = { id: newId(), ...content, ...page.fromScreen({ x: at.width / 2 + step, y: innerHeight * 0.4 - at.top + step, w: width, r: 0 }) };
  edit({ items: [...open.items, item] });
  page.render();
  page.select(item.id);
}

const addSticker = (cikartma) => (open.date === BOARD ? addToBoard({ cikartma, a: 1 }, 110) : addToDay({ cikartma, a: 1 }, 96));

// Tahtada kutuya alınan çizim, saydam bir resim olarak son açılan güne taşınır. Tahtadaki çizim yerinde kalır.
let arriving = null;
async function cutToDay(area) {
  const cut = board.cut(area);
  if (!cut) return warn('Kutunun içinde çizim yok. Çizimin çevresine bir kutu çiz.');
  if (cut === 'bekle') return warn('Kutudaki fotoğraf daha yüklenmedi. Birkaç saniye sonra yeniden dene.');
  try {
    const blob = await new Promise((resolve) => cut.canvas.toBlob(resolve, 'image/png'));
    arriving = { content: await photos.add(new File([blob], 'Tahta çizimi', { type: 'image/png' })), width: cut.width };
  } catch (e) {
    console.error(e);
    return warn('Çizim güne eklenemedi. Cihazda boş yer olup olmadığına bak.');
  }
  warn('');
  setTool({ name: 'kalem' });
  location.hash = !lastDay || lastDay === today() ? '' : lastDay;
}

function land() {
  if (!arriving || open.date === BOARD) return;
  const { content, width } = arriving, most = Math.min($('gun').clientWidth * 0.86, 360, 360 / content.a);
  arriving = null;
  addToDay(content, Math.min(most, Math.max(64, width)));
}

async function addPhoto(file) {
  let content;
  try { content = await photos.add(file); } catch (e) { return warn(`${e.message}.`); }
  if (open.date === BOARD) return addToBoard(content, Math.min(380, $('tahta-tuval').clientWidth * 0.7));
  // Fotoğraf imlecin olduğu yere girer, altına yazmaya devam edilsin diye yeri boş satırla açılır.
  const box = $('yazi'), rem = parseFloat(getComputedStyle(document.documentElement).fontSize), line = parseFloat(getComputedStyle(box).lineHeight);
  const w = Math.min(20 * rem, 18 * rem / content.a, $('gun').clientWidth * 0.86), gap = Math.ceil(w * content.a / line) + 1;
  const end = box.value.indexOf('\n', box.selectionStart), at = end < 0 ? box.value.length : end;
  const head = box.value.slice(0, at), text = `${head}${head && !head.endsWith('\n') ? '\n' : ''}`;
  const p = text.split('\n').length - 1, next = `${text}${'\n'.repeat(gap)}${box.value.slice(at)}`;
  const item = { id: newId(), ...content, p, x: 0.5, y: Math.round((w * content.a / 2 / line + 0.3) * 1000) / 1000, w: Math.round(w / rem * 1000) / 1000, r: 0 };
  edit({ items: [...shiftAnchors(open.items, open.text, next), item], text: next });
  box.value = next;
  box.setSelectionRange(text.length + gap, text.length + gap);
  fitText();
  page.render();
}

toolbar({
  board: () => open.date === BOARD,
  style: () => look(open),
  setStyle(style) {
    if (open.date !== BOARD) localStorage.setItem('sayfa', JSON.stringify(style));
    edit({ style });
    showLook();
  },
  addSticker,
  photo: addPhoto,
  undo: () => (open.date === BOARD ? board : drawing).undo(),
  showAll: board.showAll,
  fromBoard() { setTool({ name: 'kes' }); location.hash = BOARD; },
  pen() { showPen(true); $('tuval').scrollIntoView({ block: 'center' }); },
});
document.addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z' || e.target.matches('textarea, input')) return;
  e.preventDefault();
  (open.date === BOARD ? board : drawing).undo();
});

// Eşitleme açık günü değiştirdiyse ekranı tazele; yazan varsa birleştirmeyi flush yapar.
async function refresh() {
  if (!open || patch || writing) return;
  const r = await store.get(open.date);
  if (r && r.date === open.date && r.rev !== open.rev && !patch && !writing) show(r);
}

for (const [mood, name] of Object.entries(MOODS)) {
  const b = document.createElement('button');
  b.type = 'button';
  b.dataset.duygu = mood;
  b.append(face(mood), name);
  b.onclick = () => { edit({ mood: open.mood === mood ? null : mood }); showMood(); };
  $('duygular').append(b);
}

$('yazi').addEventListener('input', () => {
  const text = $('yazi').value, items = shiftAnchors(open.items, open.text, text);
  edit(items === open.items ? { text } : { text, items });
  fitText();
  if (items.length) page.layout();
});

/* Takvim */

let month = null;

async function showMonth() {
  const { y, m } = month;
  const grid = monthGrid(y, m);
  const known = new Map((await store.days(dateKey(new Date(y, m, 1)), grid.at(-1))).map((d) => [d.date, d]));
  const now = today();
  $('ay').textContent = new Date(y, m, 1).toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' });
  $('sonraki-ay').disabled = grid.at(-1) >= now;
  $('gunler').replaceChildren(...grid.map((date) => {
    if (!date || date > now) {
      const span = document.createElement('span');
      if (date) span.textContent = Number(date.slice(8));
      return span;
    }
    const day = known.get(date);
    const a = document.createElement('a');
    a.href = `#${date}`;
    const number = document.createElement('b');
    number.textContent = Number(date.slice(8));
    a.append(number);
    let label = say(date, LONG);
    if (day?.mood) {
      a.className = `iz ${day.mood}`;
      a.append(face(day.mood));
      label += `, ${MOODS[day.mood]}`;
    } else if (day?.text.trim() || day?.drawn) {
      a.className = 'yazili';
      label += ', yazı var';
    }
    a.setAttribute('aria-label', label);
    if (date === now) a.setAttribute('aria-current', 'date');
    return a;
  }));
}

function moveMonth(n) {
  const d = new Date(month.y, month.m + n, 1);
  month = { y: d.getFullYear(), m: d.getMonth() };
  showMonth();
}
$('onceki-ay').onclick = () => moveMonth(-1);
$('sonraki-ay').onclick = () => moveMonth(1);

/* Arama */

let pool = null; // yalnızca arama açıkken bellekte durur

function snippet(text, query) {
  const at = text.toLocaleLowerCase('tr').indexOf(query.toLocaleLowerCase('tr'));
  const from = Math.max(0, at - 40);
  return (from ? '…' : '') + text.slice(from, at + query.length + 100).trim() + (at + query.length + 100 < text.length ? '…' : '');
}

function showResults() {
  const query = $('aranan').value.trim();
  const found = query && pool ? pool.filter((d) => matches(d, query)).reverse() : [];
  $('sonuc-sayisi').textContent = !query ? 'Yazdığın bir kelimeyi yaz, geçtiği günler çıksın.'
    : !found.length ? `“${query}” hiçbir günde geçmiyor.`
    : found.length > 100 ? `${found.length} gün bulundu, son 100 gün gösteriliyor.` : `${found.length} gün bulundu.`;
  $('sonuclar').replaceChildren(...found.slice(0, 100).map((d) => {
    const li = document.createElement('li');
    const a = document.createElement('a');
    a.href = `#${d.date}`;
    const text = document.createElement('p');
    text.textContent = snippet(d.text, query);
    a.append(say(d.date, { ...LONG, year: 'numeric' }), d.mood ? face(d.mood) : '', text);
    li.append(a);
    return li;
  }));
}
let typing = 0;
$('aranan').addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(showResults, 120); });

/* Eşitleme */

const want = new Set(); // eşitlenmeyi bekleyen günler
let wantAll = true, syncing = false, failure = '', timer = 0;

function showStatus() {
  const [text, action] =
    !drive.configured ? ['Bu cihazda kayıtlı'] :
    !drive.linked() ? ['Google Drive’a bağla', connect] :
    !navigator.onLine ? ['İnternet yok, bu cihazda kayıtlı'] :
    !drive.ready() ? ['Eşitlemek için dokun', connect] :
    syncing ? ['Eşitleniyor…'] :
    failure ? [failure, runSync] :
    want.size || wantAll ? ['Bu cihazda kayıtlı', runSync] : ['Drive’a kaydedildi'];
  $('durum').textContent = text;
  $('durum').onclick = action ?? null;
  $('durum').disabled = !action;
}

async function connect() {
  try {
    await drive.connect();
    warn('');
    wantAll = true;
    await runSync();
  } catch (e) {
    warn(`${e.message}. Yeniden denemek için sağ üstteki yazıya dokun.`);
    showStatus();
  }
}

async function runSync() {
  clearTimeout(timer);
  if (syncing || !drive.ready() || !navigator.onLine || !(wantAll || want.size)) return showStatus();
  const all = wantAll, dates = [...want];
  wantAll = false;
  want.clear();
  syncing = true;
  failure = '';
  showStatus();
  let ok = false;
  try {
    const { failed } = await sync(store, drive, all ? undefined : dates);
    if (failed.length) warn(`Drive’daki ${failed.map((d) => (d === BOARD ? 'tahta' : say(d, { day: 'numeric', month: 'long', year: 'numeric' }))).join(', ')} dosyası okunamadı. Dosyaya dokunulmadı, bu cihazdaki yazın duruyor.`);
    ok = true;
  } catch (e) {
    console.error(e);
    wantAll ||= all;
    dates.forEach((d) => want.add(d));
    failure = 'Eşitlenemedi, yeniden dene';
  }
  syncing = false;
  await refresh();
  if (ok && !$('takvim').hidden) showMonth();
  if (ok) { page.render(); board.redrawSoon(); } // bekleyen fotoğraflar artık indirilebilir
  if (ok && (wantAll || want.size)) scheduleSync();
  showStatus();
}

function scheduleSync() {
  showStatus();
  clearTimeout(timer);
  timer = setTimeout(runSync, 4000);
}

/* Gezinme */

function route() {
  const hash = location.hash.slice(1);
  if (hash === 'takvim' || hash === 'ara') return { view: hash };
  if (hash === BOARD) return { view: BOARD, date: BOARD };
  const valid = /^\d{4}-\d\d-\d\d$/.test(hash) && dateKey(toDate(hash)) === hash && hash <= today();
  return { view: 'gun', date: valid ? hash : today() };
}

function saveView() {
  if (board.placed) localStorage.setItem('tahta-gorunum', JSON.stringify(board.view));
}

async function navigate() {
  const { view, date } = route();
  saveView();
  frame.hide();
  if (view === BOARD) await openRecord(BOARD);
  if (view === 'gun') await showDay(date);
  if (view === 'takvim') {
    const d = new Date();
    month ??= { y: d.getFullYear(), m: d.getMonth() };
    await showMonth();
  }
  pool = view === 'ara' ? await store.days('0', '9999') : null;
  if (route().view !== view) return;
  for (const id of ['gun', 'takvim', 'tahta', 'ara']) $(id).hidden = id !== view;
  document.body.classList.toggle('tahta-acik', view === BOARD);
  if (view === 'gun' || view === BOARD) $(`${view}-cubuk`).append($('cubuk'));
  if (view === 'gun' && ['el', 'kes'].includes(tool.name)) setTool({ name: 'kalem' });
  if (view === 'gun') land();
  if (view === 'ara') { showResults(); $('aranan').focus(); }
  const current = view === 'gun' ? (date === today() ? '#' : null) : `#${view}`;
  for (const a of document.querySelectorAll('nav a')) {
    if (a.getAttribute('href') === current) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
}

async function start() {
  await navigate();
  showStatus();
  addEventListener('hashchange', () => { scrollTo(0, 0); navigate(); });
  addEventListener('online', runSync);
  addEventListener('offline', showStatus);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      navigate(); // gece yarısı geçtiyse bugünün sayfası değişir
      if (open) want.add(open.date);
    } else saveView();
    runSync();
  });
  navigator.storage?.persist?.();
  if (location.hostname !== 'localhost') navigator.serviceWorker?.register('sw.js');
  if (drive.configured) drive.load().catch(() => {});
  runSync();
}

// Aynı anda tek pencere yazar; yeni açılan devralır, eskisi durur.
navigator.locks.request('gunluk', { steal: true }, () => { start(); return new Promise(() => {}); }).catch(() => {
  document.querySelector('main').inert = true;
  warn('Günlük başka bir pencerede açıldı. Buradan sürdürmek için sayfayı yenile.');
});
