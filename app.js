import { MOODS, applyEdit, blank, dateKey, matches, monthGrid, shiftAnchors, sync } from './core.js';
import * as store from './store.js';
import * as backup from './backup.js';
import * as drive from './drive.js';
import * as frame from './frame.js';
import { play, still } from './motion.js';
import * as photos from './photos.js';
import { pageItems } from './pageitems.js';
import { pitch, sheet } from './sheet.js';
import { setTool, tool } from './tool.js';
import { icon, toolbar } from './toolbar.js';

const $ = (id) => document.getElementById(id);
const main = document.querySelector('main'); // kayan tek yer; çubuklar ve belge yerinde durur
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
const board = sheet($('tahta-tuval'), { infinite: true, onChange: edit, onPick: pick, onCut: cutToDay, onView: showZoom, image: picture });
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

function showZoom({ k }) {
  frame.place();
  const text = `%${Math.round(k * 100)}`;
  if ($('yakinlik').textContent !== text) $('yakinlik').textContent = text;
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
  const at = main.scrollTop;
  $('yazi').style.height = 'auto';
  $('yazi').style.height = `${$('yazi').scrollHeight}px`;
  main.scrollTop = at; // yazı bir an kısalınca sayfa sıçramasın
}

/* Yazı boyutu: satır aralığı sayfanın genişliğinden, katı bu cihazdaki seçimden gelir. */

let size = Number(localStorage.getItem('yazi-boyu')) || 1;

function ruleLines() {
  const width = $('gun').clientWidth;
  if (width) $('gun').style.setProperty('--satir', `${Math.round(pitch(width) * size * devicePixelRatio) / devicePixelRatio}px`);
}
new ResizeObserver(() => { ruleLines(); fitText(); }).observe(main);

// y: ekranda yerinde kalacak nokta
function setSize(next, y = innerHeight / 2) {
  next = Math.min(2, Math.max(0.8, Math.round(next * 20) / 20));
  if (next === size) return;
  const box = $('yazi').getBoundingClientRect(), part = Math.min(1, Math.max(0, (y - box.top) / box.height));
  size = next;
  localStorage.setItem('yazi-boyu', size);
  ruleLines();
  fitText();
  const now = $('yazi').getBoundingClientRect();
  main.scrollTop += now.top + now.height * part - (box.top + box.height * part);
}

let pinch = null;
$('gun').addEventListener('touchstart', (e) => {
  pinch = null;
  if (e.touches.length !== 2 || e.defaultPrevented || !e.cancelable) return;
  e.preventDefault(); // tarayıcı kaydırmasın, iki parmağı biz izleyeceğiz
  pinch = { ...spread(e), size, text: !$('tuval').contains(e.target) };
}, { passive: false });
$('gun').addEventListener('touchmove', (e) => {
  if (!pinch || e.touches.length !== 2) return;
  const { d, y } = spread(e);
  main.scrollTop += pinch.y - y;
  pinch.y = y;
  if (pinch.text) setSize(pinch.size * d / pinch.d, y);
}, { passive: true });
function spread({ touches: [a, b] }) {
  return { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1, y: (a.clientY + b.clientY) / 2 };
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
      if (seen) Object.assign(board.view, seen); else requestAnimationFrame(() => board.showAll());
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
  page.render(item.id);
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
  const box = $('yazi'), line = parseFloat(getComputedStyle(box).lineHeight), unit = line / 2.25;
  const w = Math.min(20 * unit, 18 * unit / content.a, $('gun').clientWidth * 0.86), gap = Math.ceil(w * content.a / line) + 1;
  const end = box.value.indexOf('\n', box.selectionStart), at = end < 0 ? box.value.length : end;
  const head = box.value.slice(0, at), text = `${head}${head && !head.endsWith('\n') ? '\n' : ''}`;
  const p = text.split('\n').length - 1, next = `${text}${'\n'.repeat(gap)}${box.value.slice(at)}`;
  const item = { id: newId(), ...content, p, x: 0.5, y: Math.round((w * content.a / 2 / line + 0.3) * 1000) / 1000, w: Math.round(w / unit * 1000) / 1000, r: 0 };
  edit({ items: [...shiftAnchors(open.items, open.text, next), item], text: next });
  box.value = next;
  box.setSelectionRange(text.length + gap, text.length + gap);
  fitText();
  page.render(item.id);
}

toolbar({
  board: () => open.date === BOARD,
  style: () => look(open),
  setStyle(style) {
    if (open.date !== BOARD) localStorage.setItem('sayfa', JSON.stringify(style));
    edit({ style });
    showLook();
  },
  textSize: (change) => setSize(size + change),
  addSticker,
  photo: addPhoto,
  undo: () => (open.date === BOARD ? board : drawing).undo(),
  showAll: () => board.showAll(true),
  zoom: board.zoom,
  fromBoard() { setTool({ name: 'kes' }); location.hash = BOARD; },
  pen() { showPen(true); $('tuval').scrollIntoView({ block: 'center' }); play($('kalem'), { opacity: [0, 1] }, 240); },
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
  b.onclick = () => {
    edit({ mood: open.mood === mood ? null : mood });
    showMood();
    if (open.mood) play(b.firstChild, { scale: [1, 1.2, 0.96, 1] }, 320);
  };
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

// fresh: kullanıcı aya yeni geldi, işaretler sırayla çizilir; eşitleme yenilerken oynamaz.
async function showMonth(fresh) {
  const { y, m } = month;
  const grid = monthGrid(y, m);
  const known = new Map((await store.days(dateKey(new Date(y, m, 1)), grid.at(-1))).map((d) => [d.date, d]));
  const now = today();
  $('ay').textContent = new Date(y, m, 1).toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' });
  $('sonraki-ay').disabled = grid.at(-1) >= now;
  $('gunler').classList.toggle('taze', Boolean(fresh));
  $('gunler').replaceChildren(...grid.map((date, i) => {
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
      a.style.setProperty('--sira', i);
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
  showMonth(true);
  play($('gunler'), { opacity: [0, 1], transform: [`translateX(${n * 2}rem)`, 'none'] }, 220);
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
    : !pool ? 'Günler açılıyor…'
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
async function openPool() {
  const days = await store.days('0', '9999');
  if (route().view !== 'ara') return;
  pool = days;
  showResults();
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
  const moved = localStorage.getItem('drive-yer') !== drive.place(); // ilk bağlantı ya da başka hesap
  const all = wantAll || moved, dates = [...want];
  wantAll = false;
  want.clear();
  syncing = true;
  failure = '';
  showStatus();
  let ok = false;
  try {
    if (moved) {
      await store.restart(await drive.photoIds());
      localStorage.setItem('drive-yer', drive.place());
    }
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

/* Yedek ve hesap */

const wait = (ms) => new Promise((done) => setTimeout(done, ms));
let leaving = false; // eski hesaptaki her şey alındı, yeni hesabın seçilmesi bekleniyor

function showBackup(note = '') {
  const last = localStorage.getItem('son-yedek');
  $('yedek-son').textContent = last ? `Son yedek: ${say(last, { day: 'numeric', month: 'long', year: 'numeric' })}` : 'Bu cihazda henüz yedek almadın.';
  $('hesap').hidden = !drive.linked();
  $('hesap-durum').textContent = `Google Drive hesabı: ${drive.email()}`;
  $('hesap-degistir').textContent = leaving ? 'Yeni hesabı seç' : 'Başka hesaba geç';
  $('yedek-not').textContent = note;
}
$('yedek').addEventListener('beforetoggle', (e) => { if (e.newState === 'open') { leaving = false; showBackup(); } });

// İş sürerken düğmeler kapanır; work'ün döndürdüğü yazı sonuç olarak görünür.
async function busy(text, work) {
  const buttons = $('yedek').querySelectorAll('button');
  showBackup(text);
  buttons.forEach((b) => { b.disabled = true; });
  let note;
  try {
    while (writing) await writing; // son yazılan da girsin
    note = await work();
  } catch (e) {
    console.error(e);
    note = `${e.message}.`;
  }
  buttons.forEach((b) => { b.disabled = false; });
  showBackup(note);
}

$('yedek-al').onclick = () => busy('Yedek hazırlanıyor…', async () => {
  const { file, days, photos: count, missing } = await backup.save(), a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = `gunluk-yedek-${today()}.zip`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  localStorage.setItem('son-yedek', today());
  return `Yedek indirildi: ${days} kayıt, ${count} fotoğraf.${missing ? ` ${missing} fotoğraf bu cihazda olmadığı için girmedi. Drive’a bağlanıp yeniden al.` : ''}`;
});

$('yedek-yukle').onclick = () => $('yedek-sec').click();
$('yedek-sec').onchange = () => {
  const [file] = $('yedek-sec').files;
  if (file) busy('Yedek yükleniyor…', async () => {
    const { days, photos: count, bad } = await backup.load(file);
    $('yedek-sec').value = '';
    await refresh();
    if (!$('takvim').hidden) showMonth();
    wantAll = true;
    scheduleSync();
    if (!days && !count) return 'Bu dosyada günlük kaydı bulunamadı.';
    return `Geri yüklendi: ${days} kayıt, ${count} fotoğraf.${bad ? ` ${bad} dosya okunamadı.` : ''}`;
  });
};

$('hesap-degistir').onclick = () => {
  if (leaving) { // Google penceresi ancak doğrudan bir dokunuşla açılır, o yüzden iki adım
    drive.forget();
    showStatus();
    $('yedek').hidePopover();
    return connect();
  }
  busy('Eski hesaptaki her şey bu cihaza alınıyor…', async () => {
    while (syncing) await wait(200);
    wantAll = true;
    await runSync();
    const lost = await backup.gather();
    leaving = true;
    return `${lost || !drive.ready() || failure ? `Eski hesaba ulaşılamadı${lost ? `, ${lost} fotoğraf alınamadı` : ''}. Hâlâ girebiliyorsan önce sağ üstten eşitle. ` : ''}Bu cihazdaki bütün günlük yeni hesaba yüklenecek, eski hesaptaki kopya silinmeyecek. Öbür cihazlarında da aynı geçişi yap.`;
  });
};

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

const ORDER = ['gun', 'takvim', BOARD, 'ara'];
let place = null; // ekrandaki bölüm ve gün
let slide = null; // gelen sayfanın süren kayması
main.addEventListener('pointerdown', () => slide?.finish(), true); // çizgi, kayan sayfada yanlış yere düşmesin

// Gidilen yönden yeni sayfa kayarak gelir, eskisinin görüntüsü öbür yana gider; çubuklar yerinde durur.
async function navigate() {
  const to = route(), from = place;
  if (from?.view === to.view && from.date === to.date) return enter(to);
  place = to;
  saveView();
  frame.hide();
  const arrive = async () => { await enter(to); main.scrollTop = 0; land(); };
  if (!from || still() || document.hidden) return arrive();
  const days = from.view === 'gun' && to.view === 'gun', root = document.documentElement;
  const side = (days ? to.date > from.date : ORDER.indexOf(to.view) > ORDER.indexOf(from.view)) ? 1 : -1, way = days ? 'min(100%, 50rem)' : '3rem';
  const swap = async () => {
    await arrive();
    root.classList.remove('gecis'); // yalnızca giden sayfa resme dönüşür; gelen canlıdır, kayarken de dokunulabilir
    slide = play($(to.view), { opacity: [0, 1], transform: [`translateX(calc(${side} * ${way}))`, 'none'] }, 260);
  };
  if (!document.startViewTransition) return swap();
  root.classList.add('gecis');
  root.style.setProperty('--yon', side);
  root.style.setProperty('--yol', way);
  const change = document.startViewTransition(swap);
  change.ready.catch(() => {}); // yeni geçiş eskisini kesebilir
  change.finished.catch(() => {});
  await change.updateCallbackDone;
}

async function enter({ view, date }) {
  if (view === BOARD) await openRecord(BOARD);
  if (view === 'gun') await showDay(date);
  if (view === 'takvim') {
    const d = new Date();
    month ??= { y: d.getFullYear(), m: d.getMonth() };
    await showMonth(true);
  }
  pool = null;
  if (route().view !== view) return;
  for (const id of ['gun', 'takvim', 'tahta', 'ara']) $(id).hidden = id !== view;
  document.body.classList.toggle('tahta-acik', view === BOARD);
  $('cubuk').hidden = view === 'takvim' || view === 'ara';
  ruleLines();
  if (view === 'gun' && ['el', 'kes'].includes(tool.name)) setTool({ name: 'kalem' });
  if (view === 'ara') { showResults(); $('aranan').focus(); openPool(); }
  const current = view === 'gun' ? (date === today() ? '#' : null) : `#${view}`;
  for (const a of document.querySelectorAll('nav a')) {
    if (a.getAttribute('href') === current) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
}

/* Ekran klavyesi: açıkken alt menü ve kalem araçları yerini yazıya bırakır. */

let full = [0, 0]; // klavye kapalıyken ekranın genişliği ve yüksekliği

function fitScreen() {
  const { height, scale } = visualViewport, over = scale === 1 && innerHeight - height > 100; // iPhone'da klavye sayfayı küçültmez, üstüne biner
  if (full[0] !== innerWidth) full = [innerWidth, 0];
  full[1] = Math.max(full[1], innerHeight);
  document.body.style.height = over ? `${height}px` : '';
  if (over) scrollTo(0, 0);
  const writes = document.activeElement?.matches('textarea, [type=search]') && matchMedia('(pointer: coarse)').matches;
  document.body.classList.toggle('klavye', Boolean(writes && (over || full[1] - innerHeight > 100)));
}
visualViewport.addEventListener('resize', fitScreen);
document.addEventListener('focusin', fitScreen);
document.addEventListener('focusout', fitScreen);
fitScreen();

/* Cihaza kurma ve güncelleme */

let invite = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); invite = e; $('kur').hidden = false; });
addEventListener('appinstalled', () => { $('kur').hidden = true; });
if (navigator.standalone === false) $('kur').hidden = false; // iPhone ve iPad kurulum penceresi açtırmaz, yolu biz söyleriz
$('kur').onclick = () => {
  if (!invite) return warn('Safari’de Paylaş düğmesine, sonra “Ana Ekrana Ekle”ye dokun.');
  $('kur').hidden = true;
  invite.prompt();
  invite = null;
};

let renewed = false; // yeni sürüm indi, sayfa hâlâ eski
async function renew() {
  while (writing) await writing;
  if (!patch) location.reload();
}
async function watchVersion() {
  const reg = await navigator.serviceWorker.register('sw.js');
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') reg.update().catch(() => {}); // çevrimdışıysa sonra bakar
    else if (renewed) renew();
  });
}
navigator.serviceWorker?.addEventListener('controllerchange', () => {
  renewed = true;
  if (!navigator.userActivation?.hasBeenActive) renew(); // yazmaya başlandıysa uygulamadan çıkılmasını bekle
});

async function start() {
  await navigate();
  showStatus();
  addEventListener('hashchange', navigate);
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
  if (location.hostname !== 'localhost' && navigator.serviceWorker) watchVersion().catch(console.error);
  if (drive.configured) drive.load().catch(() => {});
  runSync();
}

// Aynı anda tek pencere yazar; yeni açılan devralır, eskisi durur.
navigator.locks.request('gunluk', { steal: true }, () => { start(); return new Promise(() => {}); }).catch(() => {
  main.inert = true;
  warn('Günlük başka bir pencerede açıldı. Buradan sürdürmek için sayfayı yenile.');
});
