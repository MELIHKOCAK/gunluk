// Seçili fotoğraf ya da çıkartmanın çerçevesi: sürükle, köşeden boyutlandır ve döndür, sil.
const el = document.createElement('div');
el.className = 'cerceve';
el.tabIndex = 0;
el.setAttribute('role', 'group');
el.setAttribute('aria-label', 'Seçili resim. Ok tuşlarıyla taşı, artı ve eksiyle boyutlandır, R ile döndür, Delete ile sil.');
const remove = document.createElement('button');
remove.type = 'button';
remove.className = 'cerceve-sil';
remove.textContent = '×';
remove.setAttribute('aria-label', 'Resmi sil');
const grip = document.createElement('span');
grip.className = 'cerceve-kol';
el.append(remove, grip);

let target = null; // { get() -> {x, y, w, h, r}, set(kutu), done(), remove() }
let drag = null;

export function place() {
  if (!target || drag) return;
  draw(target.get());
}
function draw(q) {
  if (!q) return hide();
  Object.assign(el.style, { left: `${q.x - q.w / 2}px`, top: `${q.y - q.h / 2}px`, width: `${q.w}px`, height: `${q.h}px`, transform: `rotate(${q.r}deg)` });
}

// e verilirse aynı dokunuşla sürükleme de başlar.
export function show(host, next, e) {
  target = next;
  drag = null;
  host.append(el);
  draw(target.get());
  el.focus({ preventScroll: true });
  if (e) startDrag(e);
}
export function hide() {
  target = drag = null;
  el.remove();
}

function change(q) {
  target.set(q);
  draw(target.get());
}

function startDrag(e) {
  el.setPointerCapture(e.pointerId);
  const start = target.get(), host = el.offsetParent.getBoundingClientRect();
  drag = { id: e.pointerId, start, x: e.clientX, y: e.clientY, grip: e.target === grip, cx: host.left + start.x, cy: host.top + start.y };
}
el.addEventListener('pointerdown', (e) => {
  if (e.target === remove || drag) return;
  e.preventDefault();
  el.focus({ preventScroll: true });
  startDrag(e);
});
el.addEventListener('pointermove', (e) => {
  if (e.pointerId !== drag?.id) return;
  const { start, cx, cy } = drag;
  drag.moved = true;
  if (!drag.grip) return change({ ...start, x: start.x + e.clientX - drag.x, y: start.y + e.clientY - drag.y });
  const k = Math.max(24 / start.w, Math.hypot(e.clientX - cx, e.clientY - cy) / Math.hypot(drag.x - cx, drag.y - cy));
  let r = start.r + (Math.atan2(e.clientY - cy, e.clientX - cx) - Math.atan2(drag.y - cy, drag.x - cx)) * 180 / Math.PI;
  if (Math.abs(r - Math.round(r / 90) * 90) < 5) r = Math.round(r / 90) * 90; // düz durmaya yakınsa düzelt
  change({ ...start, w: start.w * k, h: start.h * k, r: Math.round(r) });
});
const drop = (e) => {
  if (e.pointerId !== drag?.id) return;
  const { moved } = drag;
  drag = null;
  if (moved) target.done();
  place();
};
el.addEventListener('pointerup', drop);
el.addEventListener('pointercancel', drop);

function removeTarget() {
  const t = target;
  hide();
  t.remove();
}
remove.addEventListener('click', removeTarget);

el.addEventListener('keydown', (e) => {
  if (e.target !== el) return;
  const q = target.get(), move = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, -8], ArrowDown: [0, 8] }[e.key];
  if (move) change({ ...q, x: q.x + move[0], y: q.y + move[1] });
  else if (e.key === '+' || e.key === '-') { const k = e.key === '+' ? 1.1 : 1 / 1.1; change({ ...q, w: q.w * k, h: q.h * k }); }
  else if (e.key.toLowerCase() === 'r') change({ ...q, r: (q.r + 15) % 360 });
  else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); return removeTarget(); }
  else if (e.key === 'Escape') return hide();
  else return;
  e.preventDefault();
  target.done();
});

document.addEventListener('pointerdown', (e) => { if (target && !el.contains(e.target)) hide(); }, true);
