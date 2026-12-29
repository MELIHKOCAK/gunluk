import { tool, setTool, onTool } from './tool.js';
import { STICKERS, stickerUrl } from './stickers.js';

const $ = (id) => document.getElementById(id);
const INKS = { '#1e2a5c': 'Lacivert', '#000000': 'Siyah', '#c62f4b': 'Kırmızı', '#c75c12': 'Turuncu', '#1d7a55': 'Yeşil', '#2f6fe0': 'Mavi', '#7b3fa8': 'Mor', '#7a4a2b': 'Kahverengi' };
const MARKERS = { '#ffdd55': 'Sarı', '#9fe5b8': 'Yeşil', '#9cc3ff': 'Mavi', '#ffa79c': 'Mercan', '#ffb3e0': 'Pembe', '#ffc46b': 'Turuncu' };
const PAPERS = { '#ffffff': 'Beyaz', '#fff6d9': 'Sarı', '#ffeaf1': 'Pembe', '#e8f3ff': 'Mavi', '#e8f8ed': 'Yeşil', '#f1ecfc': 'Lila' };
const GROUNDS = { cizgili: 'Çizgili', kareli: 'Kareli', noktali: 'Noktalı', duz: 'Düz' };
const SHAPES = { cizgi: 'Çizgi', ok: 'Ok', daire: 'Daire', kare: 'Kare', ucgen: 'Üçgen' };
const DASHES = { '': 'Düz', kesik: 'Kesik', kesiknokta: 'Kesik ve nokta', nokta: 'Noktalı' };
const WIDTHS = ['Çok ince', 'İnce', 'Orta', 'Kalın', 'Çok kalın'];

export function icon(id, className = 'simge') {
  const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg'), use = document.createElementNS(ns, 'use');
  svg.setAttribute('class', className);
  svg.setAttribute('aria-hidden', 'true');
  use.setAttribute('href', `#${id}`);
  svg.append(use);
  return svg;
}

function button(label, content, on, act) {
  const b = document.createElement('button');
  b.type = 'button';
  b.setAttribute('aria-label', label);
  b.title = label;
  if (on !== null) b.setAttribute('aria-pressed', on);
  b.append(...content);
  b.onclick = act;
  return b;
}

function group(title, className, children) {
  const box = document.createElement('div'), head = document.createElement('p'), list = document.createElement('div');
  head.textContent = title;
  list.className = className;
  list.setAttribute('role', 'group');
  list.setAttribute('aria-label', title);
  list.append(...children);
  box.append(head, list);
  return box;
}

function swatches(title, colors, now, pick) {
  const list = Object.entries(colors).map(([c, name]) => {
    const b = button(name, [], c === now, () => pick(c));
    b.style.background = c;
    return b;
  });
  const own = document.createElement('label'), input = document.createElement('input');
  own.className = 'kendi-renk';
  own.title = 'Başka renk';
  input.type = 'color';
  input.value = now;
  input.setAttribute('aria-label', `${title}: başka renk`);
  input.onchange = () => pick(input.value);
  own.append(input);
  return group(title, 'renkler', [...list, own]);
}

const line = (width, dash = '') => {
  const s = icon('i-cizgi-ornek', `ornek ${dash}`);
  s.style.strokeWidth = width;
  return s;
};

const current = () => (['vurgu', 'silgi'].includes(tool.name) ? tool.name : 'kalem');

// actions: { board(), style(), setStyle(), textSize(), addSticker(), photo(), undo(), showAll(), zoom(), pen(), fromBoard() }
export function toolbar(actions) {
  const panel = $('panel');
  let open = null;

  function fromBoard() {
    const b = button('Tahtadaki çizimimi ekle', [icon('i-kes'), 'Tahtadaki çizimimi ekle'], null, () => { panel.hidePopover(); actions.fromBoard(); });
    b.className = 'tahtadan';
    return b;
  }

  const PANELS = {
    sekil: () => [group('Şekil', 'secenekler', Object.entries(SHAPES).map(([k, name]) =>
      button(name, [icon(`i-${k}`), name], tool.kind === k, () => { setTool({ name: 'sekil', kind: k }); panel.hidePopover(); })))],
    renk: () => {
      const kind = current() === 'vurgu' ? 'vurgu' : 'kalem';
      return [swatches(kind === 'vurgu' ? 'Vurgulayıcı rengi' : 'Kalem rengi', kind === 'vurgu' ? MARKERS : INKS, tool.color[kind],
        (c) => { setTool({ color: { ...tool.color, [kind]: c } }); fill(); })];
    },
    uc: () => {
      const kind = current(), sizes = WIDTHS.map((name, i) =>
        button(name, [line([1, 2, 4, 7, 12][i])], tool.size[kind] === i, () => { setTool({ size: { ...tool.size, [kind]: i } }); fill(); }));
      const title = { kalem: 'Kalem boyutu', vurgu: 'Vurgulayıcı boyutu', silgi: 'Silgi boyutu' }[kind];
      return [
        group(title, 'secenekler', sizes),
        kind === 'kalem' && group('Çizgi tipi', 'secenekler', Object.entries(DASHES).map(([k, name]) =>
          button(name, [line(3, k)], tool.dash === k, () => { setTool({ dash: k }); fill(); }))),
        kind === 'silgi' && group('Silgi', 'secenekler', [[false, 'Dokunduğum yeri sil'], [true, 'Çizginin tamamını sil']].map(([v, name]) =>
          button(name, [name], tool.whole === v, () => { setTool({ whole: v }); fill(); }))),
      ].filter(Boolean);
    },
    cikartma: () => [group('Çıkartma seç', 'cikartmalar', Object.entries(STICKERS).map(([key, name]) => {
      const img = new Image();
      img.src = stickerUrl(key);
      img.alt = '';
      return button(name, [img], null, () => { panel.hidePopover(); actions.addSticker(key); });
    })), !actions.board() && fromBoard()].filter(Boolean),
    sayfa: () => {
      const now = actions.style(), set = (change) => { actions.setStyle({ ...now, ...change }); fill(); };
      return [
        group('Arka plan', 'secenekler', Object.entries(GROUNDS).map(([k, name]) => {
          const b = button(name, [name], now.zemin === k, () => set({ zemin: k }));
          b.dataset.zemin = k;
          return b;
        })),
        swatches('Kâğıt rengi', PAPERS, now.kagit, (kagit) => set({ kagit })),
        !actions.board() && swatches('Yazı rengi', INKS, now.yazi, (yazi) => set({ yazi })),
        !actions.board() && group('Yazı boyutu', 'secenekler', [
          button('Yazıyı küçült', ['A−'], null, () => actions.textSize(-0.1)),
          button('Yazıyı büyüt', ['A+'], null, () => actions.textSize(0.1)),
        ]),
      ].filter(Boolean);
    },
  };

  function fill() {
    const at = [...panel.querySelectorAll('button')].indexOf(document.activeElement);
    panel.replaceChildren(...PANELS[open]());
    panel.querySelectorAll('button')[at]?.focus();
  }

  // Panel araç çubuğunun hemen üstünde durur; klavye kapanıp çubuk yer değiştirince de.
  const place = () => {
    const top = $('cubuk').getBoundingClientRect().top;
    panel.style.bottom = `${innerHeight - top + 8}px`;
    panel.style.maxHeight = `${top - 24}px`;
  };
  new ResizeObserver(place).observe(document.querySelector('main'));

  let was = null;
  for (const b of document.querySelectorAll('[data-panel]')) {
    b.addEventListener('pointerdown', () => { was = panel.matches(':popover-open') ? open : null; });
    b.addEventListener('click', () => {
      if (b.dataset.panel === 'sekil') setTool({ name: 'sekil' });
      if (was === b.dataset.panel) { was = null; return; } // ikinci dokunuş kapatır
      open = b.dataset.panel;
      fill();
      place();
      panel.showPopover();
    });
  }
  for (const b of document.querySelectorAll('[data-arac]')) b.onclick = () => setTool({ name: b.dataset.arac });
  $('parmak').onclick = () => setTool({ finger: !tool.finger });
  $('geri-al').onclick = actions.undo;
  $('ortala').onclick = actions.showAll;
  $('uzaklastir').onclick = () => actions.zoom(1 / 1.3);
  $('yakinlastir').onclick = () => actions.zoom(1.3);
  $('yakinlik').onclick = () => actions.zoom();
  $('kes-vazgec').onclick = () => setTool({ name: 'kalem' });
  $('foto-ekle').onclick = () => $('foto-sec').click();
  $('foto-sec').onchange = async () => {
    const files = [...$('foto-sec').files];
    $('foto-sec').value = '';
    for (const file of files) await actions.photo(file);
  };
  $('kalem-ac').onclick = actions.pen;

  function refresh() {
    for (const b of document.querySelectorAll('[data-arac]')) b.setAttribute('aria-pressed', b.dataset.arac === tool.name);
    $('sekil-ac').setAttribute('aria-pressed', tool.name === 'sekil');
    $('sekil-simge').setAttribute('href', `#i-${tool.kind}`);
    $('renk-ac').style.setProperty('--secili', tool.color[current()] ?? tool.color.kalem);
    $('renk-ac').disabled = tool.name === 'silgi';
    $('parmak').setAttribute('aria-pressed', tool.finger);
    document.body.classList.toggle('parmakla', tool.finger);
    document.body.classList.toggle('kesiyor', tool.name === 'kes');
  }
  onTool(refresh);
  refresh();
}
