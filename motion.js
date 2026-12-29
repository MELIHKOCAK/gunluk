// Kısa hareketler. Cihazda "hareketi azalt" açıksa hiçbiri oynamaz; boşta çalışan animasyon yoktur.
const calm = matchMedia('(prefers-reduced-motion: reduce)');

export const still = () => calm.matches;
export const play = (el, frames, ms = 200) => (still() ? null : el.animate(frames, { duration: ms, easing: 'cubic-bezier(.2, .8, .3, 1)' }));
