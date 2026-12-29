import { eraseStroke, hitsItem, pickInside, shapePoints } from './core.js';
import { tool, sawPen } from './tool.js';

// Kalem alanı ile sonsuz tahta aynı motoru kullanır.
// Kalem alanı her cihazda 1000 birim geniştir; tahtada kaydırma ve yakınlaştırma vardır.
const WIDTH = 1000, MIN_HEIGHT = 700, ROOM = 350, STEP = 50;
const MAX_PIXELS = 8e6; // shortcut: çok büyük alanda çözünürlük düşer, gerekirse alan parçalara bölünür
const MIN_ZOOM = 0.1, MAX_ZOOM = 6;

// Değerler Xournal++'tan (ToolHandler.cpp, StrokeStyle.cpp), 595 noktalık sayfa 1000 birime ölçeklendi.
const SIZES = {
  kalem: [0.7, 1.4, 2.4, 3.8, 9.5],
  vurgu: [4.8, 14, 24, 33, 50],
  silgi: [4, 8, 14, 20, 30],
};
const DASHES = { kesik: [10, 5], kesiknokta: [10, 5, 0.8, 5], nokta: [0.8, 5] };

const dashOf = (s) => (DASHES[s.s] ?? []).map((v) => v * Math.max(1, s.w / 2.4));
const middle = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const widthAt = (s, i) => (s.h || s.s || s.d ? s.w : Math.max(0.25, Math.round(s.w * (0.4 + 1.2 * s.p[i][2]) * 4) / 4));

// i. noktanın parçası: düz şekilde kenar, elle çizimde orta noktalar arası eğri.
function trace(path, s, i, start) {
  const p = s.p, b = p[Math.max(0, i - 1)], c = p[i];
  if (start) path.moveTo(...(s.d || i < 2 ? b : middle(p[i - 2], b)));
  if (s.d) path.lineTo(c[0], c[1]);
  else path.quadraticCurveTo(b[0], b[1], ...middle(b, c));
}

// Aynı kalınlıktaki parçalar tek yolda toplanır; yeniden çizim böyle hızlı kalır.
function build(s) {
  const runs = [], box = [Infinity, Infinity, -Infinity, -Infinity], pad = s.w;
  let width = 0, path;
  s.p.forEach(([x, y], i) => {
    box[0] = Math.min(box[0], x - pad); box[1] = Math.min(box[1], y - pad);
    box[2] = Math.max(box[2], x + pad); box[3] = Math.max(box[3], y + pad);
    if (i === 0 && s.p.length > 1) return;
    const w = widthAt(s, i), fresh = w !== width;
    if (fresh) { path = new Path2D(); runs.push([w, path]); width = w; }
    trace(path, s, i, fresh);
  });
  const [x, y] = s.p.at(-1);
  path.lineTo(x + 0.01, y); // tek dokunuş da nokta bıraksın
  return { runs, box };
}
const cache = new WeakMap();
function geometry(s) {
  if (!cache.has(s)) cache.set(s, build(s));
  return cache.get(s);
}
// Basınç farkının görünmediği uzaklıkta çizginin tamamı tek kalınlıkta, tek yoldur.
const plain = new WeakMap();
function simple(s) {
  if (!plain.has(s)) {
    const path = new Path2D();
    for (let i = Math.min(1, s.p.length - 1); i < s.p.length; i++) trace(path, s, i, i < 2);
    path.lineTo(s.p.at(-1)[0] + 0.01, s.p.at(-1)[1]);
    plain.set(s, [[s.w, path]]);
  }
  return plain.get(s);
}
const meets = (a, b) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
const itemBox = (i) => { const r = i.w * Math.hypot(1, i.a) / 2; return [i.x - r, i.y - r, i.x + r, i.y + r]; };

export function sheet(canvas, { infinite = false, onChange, onPick, onCut, onView, image }) {
  const ctx = canvas.getContext('2d', { alpha: false });
  const view = { x: 0, y: 0, k: 1 };
  const touches = new Map(); // tahtayı kaydıran parmaklar (ya da fare)
  let strokes = [], items = [], history = [], style = { zemin: 'duz', kagit: '#ffffff' };
  let before = null, active = null, current = null, origin = null, box = null;
  let height = 0, floor = 0, frame = 0, lastPen = -1e4, travel = 0;
  let drawn = null, stale = true, zooming = 0; // drawn: tuvaldeki görüntünün yeri

  /* Çizim */

  function paint(s, runs = geometry(s).runs, to = ctx) {
    to.strokeStyle = s.c;
    to.globalCompositeOperation = s.h ? 'darken' : 'source-over'; // vurgu, altındaki yazıyı kapatmaz
    to.setLineDash(dashOf(s));
    for (const [w, path] of runs) { to.lineWidth = w; to.stroke(path); }
    to.setLineDash([]);
    to.globalCompositeOperation = 'source-over';
  }

  function paintItem(i, picture, to = ctx) {
    to.save();
    to.translate(i.x, i.y);
    to.rotate(i.r * Math.PI / 180);
    to.drawImage(picture, -i.w / 2, -i.w * i.a / 2, i.w, i.w * i.a);
    to.restore();
  }

  function paper([x0, y0, x1, y1]) {
    ctx.fillStyle = style.kagit;
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    if (style.zemin === 'duz') return;
    let step = STEP;
    while (step * view.k < 18) step *= 2; // uzaklaşınca çizgiler birbirine girmesin
    ctx.strokeStyle = ctx.fillStyle = style.zemin === 'noktali' ? '#9dbbd6' : '#c3def5';
    ctx.lineWidth = 1 / view.k;
    const edge = 3 / view.k, left = Math.ceil((x0 - edge) / step) * step, top = Math.ceil((y0 - edge) / step) * step;
    x1 += edge;
    y1 += edge;
    if (style.zemin === 'noktali') {
      const r = 1.4 / view.k;
      for (let y = top; y <= y1; y += step) for (let x = left; x <= x1; x += step) ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
      return;
    }
    ctx.beginPath();
    for (let y = top; y <= y1; y += step) { ctx.moveTo(x0, y); ctx.lineTo(x1, y); }
    if (style.zemin === 'kareli') for (let x = left; x <= x1; x += step) { ctx.moveTo(x, y0); ctx.lineTo(x, y1); }
    ctx.stroke();
  }

  function redraw() {
    frame = 0;
    const width = canvas.clientWidth, tall = canvas.clientHeight;
    if (!width || !tall) return;
    if (!infinite) view.k = width / WIDTH;
    const ratio = Math.min(devicePixelRatio, Math.sqrt(MAX_PIXELS / (width * tall)));
    const w = Math.round(width * ratio), h = Math.round(tall * ratio);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const z = view.k * ratio;
    if (!stale && drawn?.z === z && drawn.w === w && drawn.h === h) slide(z, w, h);
    else region(z, 0, 0, w, h);
    drawn = { x: view.x, y: view.y, z, w, h };
    stale = false;
    if (current) paint(current, build(current).runs);
    onView?.();
  }

  // Tuvalin verilen piksel bölgesini baştan çizer.
  function region(z, px, py, pw, ph) {
    const seen = [view.x + px / z, view.y + py / z, view.x + (px + pw) / z, view.y + (py + ph) / z];
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.beginPath();
    ctx.rect(px, py, pw, ph);
    ctx.clip();
    ctx.setTransform(z, 0, 0, z, -view.x * z, -view.y * z);
    ctx.lineCap = ctx.lineJoin = 'round';
    paper(seen);
    for (const i of items) {
      const picture = meets(itemBox(i), seen) && image(i, redrawSoon);
      if (picture) paintItem(i, picture);
    }
    for (const marker of [true, false]) {
      for (const s of strokes) {
        if (Boolean(s.h) !== marker || !meets(geometry(s).box, seen)) continue;
        paint(s, zooming || s.w * z < 2 ? simple(s) : undefined);
      }
    }
    ctx.restore();
    ctx.setTransform(z, 0, 0, z, -view.x * z, -view.y * z); // sonraki kalem hareketi için
    ctx.lineCap = ctx.lineJoin = 'round';
  }

  // Kaydırma: eldeki görüntü tam piksel kaydırılır, yalnızca açılan kenar çizilir.
  function slide(z, w, h) {
    const dx = Math.round((drawn.x - view.x) * z), dy = Math.round((drawn.y - view.y) * z);
    view.x = drawn.x - dx / z;
    view.y = drawn.y - dy / z;
    if (Math.abs(dx) >= w || Math.abs(dy) >= h) return region(z, 0, 0, w, h);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(canvas, dx, dy);
    if (dx) region(z, dx > 0 ? 0 : w + dx, 0, Math.abs(dx), h);
    if (dy) region(z, 0, dy > 0 ? 0 : h + dy, w, Math.abs(dy));
  }

  const nextFrame = () => { frame ||= requestAnimationFrame(redraw); };
  function redrawSoon() { stale = true; nextFrame(); }

  // Kalem ilerlerken yalnızca son parça çizilir.
  function paintLast() {
    const i = current.p.length - 1, path = new Path2D();
    trace(path, current, i, true);
    ctx.lineDashOffset = travel;
    paint(current, [[widthAt(current, i), path]]);
    ctx.lineDashOffset = 0;
    if (i) travel += Math.hypot(current.p[i][0] - current.p[i - 1][0], current.p[i][1] - current.p[i - 1][1]);
  }

  function fit() {
    if (infinite) return;
    const bottom = strokes.reduce((m, s) => Math.max(m, geometry(s).box[3]), floor);
    const next = Math.max(height, MIN_HEIGHT, Math.ceil(bottom + ROOM));
    if (next === height) return;
    height = next;
    canvas.style.aspectRatio = `${WIDTH} / ${height}`;
    redrawSoon();
  }

  /* Değişiklik ve geri alma */

  const begin = () => { before ??= { strokes, items }; };
  function commit() {
    const old = before;
    before = null;
    if (!old || (old.strokes === strokes && old.items === items)) return;
    history.push(old);
    if (history.length > 100) history.shift();
    fit();
    onChange({ ...(old.strokes !== strokes && { strokes }), ...(old.items !== items && { items }) });
  }
  function undo() {
    const last = history.pop();
    if (!last) return;
    before = { strokes, items };
    ({ strokes, items } = last);
    commit();
    history.pop(); // geri almanın kendisi geçmişe girmez
    redrawSoon();
  }
  function changeItems(next, done) {
    begin();
    items = next;
    redrawSoon();
    if (done) commit();
  }

  /* Kalem */

  const toSheet = (x, y) => [view.x + (x - box.left) / view.k, view.y + (y - box.top) / view.k];
  const point = (e) => {
    const [x, y] = toSheet(e.clientX, e.clientY);
    return [Math.round(x * 10) / 10, Math.round(y * 10) / 10, e.pointerType === 'pen' ? Math.round(e.pressure * 100) / 100 : 0.5];
  };

  function erase([x, y]) {
    const radius = SIZES.silgi[tool.size.silgi] / view.k;
    let changed = false;
    const left = strokes.flatMap((s) => {
      if (!meets(geometry(s).box, [x - radius, y - radius, x + radius, y + radius])) return [s];
      const pieces = eraseStroke(s, x, y, radius, tool.whole);
      if (!pieces) return [s];
      changed = true;
      return pieces;
    });
    if (changed) { strokes = left; redrawSoon(); }
  }

  function startStroke(e) {
    begin();
    active = e.pointerId;
    origin = point(e);
    travel = 0;
    if (tool.name === 'kes') { current = { c: '#2f6fe0', w: 2 / view.k, s: 'kesik', d: true, p: [origin] }; return; }
    if (tool.name === 'silgi') return erase(origin);
    const marker = tool.name === 'vurgu', kind = marker ? 'vurgu' : 'kalem';
    current = { c: tool.color[kind], w: SIZES[kind][tool.size[kind]], p: [origin] };
    if (marker) current.h = true;
    else if (tool.dash) current.s = tool.dash;
    if (tool.name === 'sekil' && tool.kind !== 'daire') current.d = true;
    if (tool.name !== 'sekil') paintLast();
  }

  function moveStroke(e) {
    if (tool.name === 'kes') {
      const [ax, ay] = origin, [bx, by] = point(e);
      current.p = [[ax, ay, 0.5], [bx, ay, 0.5], [bx, by, 0.5], [ax, by, 0.5], [ax, ay, 0.5]];
      return redrawSoon();
    }
    if (tool.name === 'sekil') {
      current.p = shapePoints(tool.kind, origin, point(e), e.shiftKey);
      return redrawSoon();
    }
    const batch = e.getCoalescedEvents?.() ?? [];
    for (const step of batch.length ? batch : [e]) {
      const q = point(step);
      if (!current) { erase(q); continue; }
      const last = current.p.at(-1);
      if (Math.hypot(q[0] - last[0], q[1] - last[1]) * view.k < 1.2) continue;
      current.p.push(q);
      paintLast();
    }
  }

  function endStroke(keep) {
    active = null;
    if (tool.name === 'kes') {
      const p = current.p;
      current = before = null;
      redrawSoon();
      if (keep && p.length > 1) onCut([...p[0].slice(0, 2), ...p[2].slice(0, 2)]);
      return;
    }
    if (current && keep && !(tool.name === 'sekil' && current.p.length < 2)) {
      strokes = [...strokes, current];
    }
    current = null;
    redrawSoon(); // kesik çizgiler ve son nokta tam yerine otursun
    commit();
  }

  /* Tahtada gezinme */

  function zoomAt(x, y, factor) {
    if (factor === 1) return nextFrame();
    clearTimeout(zooming); // yakınlaştırırken sade çiz, durunca ayrıntıyı ekle
    zooming = setTimeout(() => { zooming = 0; redrawSoon(); }, 150);
    redrawSoon();
    const k = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, view.k * factor));
    view.x += (x - box.left) * (1 / view.k - 1 / k);
    view.y += (y - box.top) * (1 / view.k - 1 / k);
    view.k = k;
  }
  function gesture(e) {
    const measure = () => {
      const t = [...touches.values()];
      return { x: t.reduce((s, q) => s + q.x, 0) / t.length, y: t.reduce((s, q) => s + q.y, 0) / t.length, d: t.length > 1 ? Math.hypot(t[0].x - t[1].x, t[0].y - t[1].y) || 1 : 1 };
    };
    const a = measure();
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const b = measure();
    zoomAt(a.x, a.y, b.d / a.d);
    view.x -= (b.x - a.x) / view.k;
    view.y -= (b.y - a.y) / view.k;
  }

  canvas.addEventListener('pointerdown', (e) => {
    const touch = e.pointerType === 'touch';
    if (e.pointerType === 'pen') { sawPen(); lastPen = e.timeStamp; }
    if (touch && e.timeStamp - lastPen < 1000) return; // kalemle yazarken avuç içi
    box = canvas.getBoundingClientRect();
    if (touch && !tool.finger && !infinite) return; // parmak sayfayı kaydırır
    canvas.setPointerCapture(e.pointerId);
    const moving = infinite && (tool.name === 'el' || e.button === 1 || (touch && (!tool.finger || touches.size > 0 || active !== null)));
    if (touch || moving) touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (moving) {
      if (active !== null) endStroke(false); // ikinci parmak: çizim değil yakınlaştırma
      if (tool.name === 'el' && touches.size === 1) {
        const [x, y] = toSheet(e.clientX, e.clientY), hit = items.findLast((i) => hitsItem(i, x, y));
        if (hit) { touches.clear(); onPick(hit, e); }
      }
      return;
    }
    if (e.button === 0 && active === null) startStroke(e);
  });

  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'pen') lastPen = e.timeStamp;
    if (e.pointerId === active) moveStroke(e);
    else if (infinite && touches.has(e.pointerId)) gesture(e);
  });

  const lift = (e) => {
    touches.delete(e.pointerId);
    if (e.pointerId === active) endStroke(true);
  };
  canvas.addEventListener('pointerup', lift);
  canvas.addEventListener('pointercancel', lift);

  if (infinite) {
    canvas.addEventListener('mousedown', (e) => e.preventDefault()); // seçilen resim klavye odağını yitirmesin
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      box = canvas.getBoundingClientRect();
      if (e.ctrlKey) zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.004));
      else { view.x += e.deltaX / view.k; view.y += e.deltaY / view.k; nextFrame(); }
    }, { passive: false });
  } else {
    // Kalem yazarken ne kalem ne de avuç içi sayfayı kaydırsın.
    canvas.addEventListener('touchstart', (e) => {
      if (active !== null || e.timeStamp - lastPen < 1000) e.preventDefault();
    }, { passive: false });
  }

  new ResizeObserver(redrawSoon).observe(canvas);

  return {
    view, undo, changeItems, redrawSoon,
    get items() { return items; },
    set(record, look, lowest = 0) {
      strokes = record.strokes;
      items = infinite ? record.items : [];
      style = look;
      history = [];
      height = 0;
      floor = lowest;
      fit();
      redrawSoon();
    },
    setStyle(look) { style = look; redrawSoon(); },
    toScreen: (i) => ({ x: (i.x - view.x) * view.k, y: (i.y - view.y) * view.k, w: i.w * view.k, h: i.w * i.a * view.k, r: i.r }),
    fromScreen: (q) => ({ x: q.x / view.k + view.x, y: q.y / view.k + view.y, w: q.w / view.k, r: q.r }),
    // Kutudaki çizimlerin saydam zeminli resmi. Kutu boşsa null, içindeki bir fotoğraf daha yüklenmediyse 'bekle'.
    cut(area) {
      const found = pickInside([...strokes.map((s) => geometry(s).box), ...items.map(itemBox)], area);
      if (!found) return null;
      const lines = found.picked.filter((i) => i < strokes.length).map((i) => strokes[i]);
      const images = found.picked.filter((i) => i >= strokes.length).map((i) => items[i - strokes.length]);
      const loaded = images.map((i) => image(i, redrawSoon));
      if (loaded.includes(null)) return 'bekle';
      const [x0, y0, x1, y1] = found.box, k = Math.min(4, 1200 / Math.max(x1 - x0, y1 - y0));
      const target = document.createElement('canvas'), to = target.getContext('2d');
      target.width = Math.ceil((x1 - x0) * k);
      target.height = Math.ceil((y1 - y0) * k);
      to.setTransform(k, 0, 0, k, -x0 * k, -y0 * k);
      to.lineCap = to.lineJoin = 'round';
      images.forEach((i, n) => paintItem(i, loaded[n], to));
      for (const marker of [true, false]) for (const s of lines) if (Boolean(s.h) === marker) paint(s, undefined, to);
      return { canvas: target, width: x1 - x0 };
    },
    // Ekrandan çıkınca çizgileri ve tuvali bellekten bırakır; kayıt depodadır.
    release() {
      strokes = [];
      items = [];
      history = [];
      canvas.width = canvas.height = 0;
    },
    // Sonsuz alanda kaybolunca: her şeyi ekrana sığdır.
    showAll() {
      const all = [...strokes.map((s) => geometry(s).box), ...items.map(itemBox)];
      const [x0, y0, x1, y1] = all.reduce((m, b) => [Math.min(m[0], b[0]), Math.min(m[1], b[1]), Math.max(m[2], b[2]), Math.max(m[3], b[3])], [Infinity, Infinity, -Infinity, -Infinity]);
      const w = canvas.clientWidth, h = canvas.clientHeight;
      view.k = all.length ? Math.min(1.5, Math.max(MIN_ZOOM, Math.min(w / (x1 - x0 + 80), h / (y1 - y0 + 80)))) : 1;
      view.x = all.length ? (x0 + x1 - w / view.k) / 2 : 0;
      view.y = all.length ? (y0 + y1 - h / view.k) / 2 : 0;
      redrawSoon();
    },
  };
}
