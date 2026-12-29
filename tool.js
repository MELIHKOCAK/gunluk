// Seçili kalem ayarları; iki çizim alanı da bunları kullanır ve cihaz bunları hatırlar.
const saved = JSON.parse(localStorage.getItem('kalem') ?? '{}');

export const tool = {
  name: 'kalem',   // kalem, vurgu, silgi, sekil; tahtada ayrıca el (seç) ve kes (güne ekle)
  kind: 'ok',      // cizgi, ok, daire, kare, ucgen
  dash: '',        // '', kesik, kesiknokta, nokta
  whole: false,    // silgi çizginin tamamını mı siler
  finger: matchMedia('(pointer: coarse)').matches, // kalemsiz telefonda parmak çizer
  color: { kalem: '#1e2a5c', vurgu: '#ffdd55' },
  size: { kalem: 2, vurgu: 2, silgi: 2 },
  penSeen: false,
  ...saved,
};

const listeners = [];
export const onTool = (fn) => listeners.push(fn);
export function setTool(change) {
  Object.assign(tool, change);
  localStorage.setItem('kalem', JSON.stringify(tool));
  listeners.forEach((fn) => fn());
}

// Kalem ilk kez görülünce parmak kaydırmaya döner; elle yeniden açılabilir.
export function sawPen() {
  if (!tool.penSeen) setTool({ penSeen: true, finger: false });
}
