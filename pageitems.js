import * as frame from './frame.js';
import { play } from './motion.js';
import { url } from './photos.js';
import { STICKERS } from './stickers.js';

// Günlük sayfasının üstündeki fotoğraf ve çıkartmalar.
// Yazı bölgesinde konum paragrafa göre (y satır, w satırın 2,25'te biri), kalem alanında çizim birimine göre tutulur.
export function pageItems({ page, text, mirror, canvas, get, change }) {
  const layer = document.createElement('div');
  layer.className = 'resimler';
  page.append(layer);
  const nodes = new Map();
  let lines = [];

  const lineHeight = () => parseFloat(getComputedStyle(text).lineHeight);
  const top = (el) => el.getBoundingClientRect().top - page.getBoundingClientRect().top;
  const half = (q) => { const t = q.r * Math.PI / 180; return (Math.abs(Math.cos(t)) * q.h + Math.abs(Math.sin(t)) * q.w) / 2; };

  // Paragrafların üst kenarı; gizli kopyada yalnızca değişen paragraf güncellenir.
  function paragraphs() {
    const next = text.value.split('\n');
    while (mirror.children.length > next.length) mirror.lastChild.remove();
    while (mirror.children.length < next.length) mirror.append(document.createElement('div'));
    next.forEach((line, i) => { if (lines[i] !== line) mirror.children[i].textContent = line; });
    lines = next;
    return [...mirror.children].map((d) => d.offsetTop);
  }

  function measure(items) {
    return {
      width: page.clientWidth, unit: lineHeight() / 2.25, line: lineHeight(), text: top(text),
      canvas: canvas.clientWidth ? top(canvas) : Infinity, scale: canvas.clientWidth / 1000,
      tops: items.some((i) => i.p >= 0) ? paragraphs() : [],
    };
  }

  function toScreen(i, g) {
    if (i.p === -1) return { x: i.x * g.scale, y: g.canvas + i.y * g.scale, w: i.w * g.scale, h: i.w * i.a * g.scale, r: i.r };
    const w = Math.min(i.w * g.unit, g.width * 0.92);
    return { x: i.x * g.width, y: g.text + g.tops[Math.min(i.p, g.tops.length - 1)] + i.y * g.line, w, h: w * i.a, r: i.r };
  }

  function fromScreen(q, old) {
    const g = { ...measure([]), tops: paragraphs() }, r3 = (v) => Math.round(v * 1000) / 1000;
    const x = Math.min(g.width, Math.max(0, q.x)), y = Math.min(page.clientHeight, Math.max(0, q.y));
    if (y >= g.canvas) return { p: -1, x: r3(x / g.scale), y: r3((y - g.canvas) / g.scale), w: r3(q.w / g.scale), r: q.r };
    const from = y - g.text, p = Math.max(0, g.tops.findLastIndex((t) => t <= from));
    // Dar ekranda küçültülmüş gösterilen resim yalnızca taşınınca kalıcı küçülmesin.
    const same = old && old.p >= 0 && Math.abs(q.w - toScreen(old, { ...g }).w) < 0.5;
    return { p, x: r3(x / g.width), y: r3((from - g.tops[p]) / g.line), w: same ? old.w : r3(q.w / g.unit), r: q.r };
  }

  const css = (el, q) => Object.assign(el.style, { left: `${q.x - q.w / 2}px`, top: `${q.y - q.h / 2}px`, width: `${q.w}px`, height: `${q.h}px`, transform: `rotate(${q.r}deg)` });

  function layout() {
    const items = get();
    if (!page.clientWidth) return;
    if (!items.length) { text.style.minHeight = ''; return; }
    let g = measure(items);
    // Sayfa, yazının altına konan fotoğrafı da içine alacak kadar uzasın.
    const lowest = Math.max(0, ...items.filter((i) => i.p >= 0).map((i) => { const q = toScreen(i, g); return q.y + half(q) - g.text; }));
    text.style.minHeight = lowest > g.line * 9 ? `${Math.ceil(lowest / g.line + 1) * g.line}px` : '';
    g = { ...g, canvas: canvas.clientWidth ? top(canvas) : Infinity };
    for (const i of items) css(nodes.get(i.id), toScreen(i, g));
    frame.place();
  }

  const find = (id) => get().find((i) => i.id === id);
  function select(id, e) {
    frame.show(page, {
      get: () => { const i = find(id); return i && toScreen(i, measure([i])); },
      set: (q) => {
        const old = find(id), next = { ...old, ...fromScreen(q, old) };
        change(get().map((i) => (i.id === id ? next : i)), false);
        css(nodes.get(id), toScreen(next, measure([next])));
      },
      done: () => { change(get(), true); layout(); },
      remove: () => {
        const node = nodes.get(id), leave = play(node, { opacity: 0, scale: 0.4 }, 180);
        if (leave) { nodes.delete(id); leave.onfinish = () => node.remove(); }
        change(get().filter((i) => i.id !== id), true);
        render();
      },
    }, e);
  }

  // fresh: kullanıcının az önce eklediği resim, yerine oynayarak oturur.
  function render(fresh) {
    const items = get(), keep = new Set(items.map((i) => i.id));
    for (const [id, node] of nodes) if (!keep.has(id)) { node.remove(); nodes.delete(id); }
    for (const i of items) {
      let node = nodes.get(i.id);
      if (!node) {
        node = document.createElement('button');
        node.type = 'button';
        node.setAttribute('aria-label', i.foto ? 'Fotoğraf' : `Çıkartma: ${STICKERS[i.cikartma] ?? ''}`);
        const img = new Image();
        img.alt = '';
        img.decoding = 'async';
        img.draggable = false;
        node.append(img);
        node.onclick = () => select(i.id); // parmakla önce seçilir, sayfa kaydırırken yanlışlıkla taşınmaz
        node.onpointerdown = (e) => { if (e.pointerType === 'mouse' && e.button === 0) { e.preventDefault(); select(i.id, e); } };
        if (i.id === fresh) img.onload = () => play(node, { opacity: [0, 1, 1], scale: [0.5, 1.08, 1] }, 260);
        nodes.set(i.id, node);
      }
      layer.append(node);
      const img = node.firstChild;
      if (!img.src) url(i).then((src) => { img.src = src; node.classList.remove('bekliyor'); }, () => node.classList.add('bekliyor'));
    }
    layout();
  }

  new ResizeObserver(() => { if (get().length) layout(); }).observe(page);

  return { render, layout, select, fromScreen };
}
