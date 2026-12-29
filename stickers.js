// 64x64 kutuda çizilmiş çıkartmalar. Kontur rengi ve beyaz kenar dışarıdan gelir.
const Y = '#ffdd55', R = '#ff8f86', P = '#ffb3d1', G = '#9fe5b8', B = '#9cc3ff', W = '#fff', N = 'none', K = '#c99a6b', M = '#c9b6f5';
const path = (fill, d) => `<path fill="${fill}" d="${d}"/>`;
const eyes = path(N, 'M25 27V31M39 27V31');
const head = (fill) => path(fill, 'M33 9C47 8 56 19 55 33C55 47 45 56 31 55C17 54 8 45 9 31C10 18 19 9 35 10');

const ART = {
  kalp: ['Kalp', path(R, 'M32 54C14 41 7 31 10 20C13 10 27 9 32 21C37 9 51 10 54 20C57 31 50 41 32 54Z')],
  yildiz: ['Yıldız', path(Y, 'M32 8L39 24L56 26L43 38L47 55L32 46L17 55L21 38L8 26L25 24Z')],
  gunes: ['Güneş', path(Y, 'M32 19C40 19 45 25 45 32C45 40 39 45 32 45C24 45 19 39 19 32C19 25 24 19 32 19Z') + path(N, 'M32 6V11M32 53V58M6 32H11M53 32H58M13 13L17 17M47 47L51 51M51 13L47 17M17 47L13 51')],
  ay: ['Ay', path(Y, 'M39 9C25 13 21 27 27 38C32 47 43 50 52 45C46 55 33 59 22 53C9 46 6 30 14 19C20 11 30 7 39 9Z')],
  bulut: ['Bulut', path(B, 'M18 47C8 47 6 34 16 32C16 20 32 16 37 26C46 21 55 30 50 37C58 40 55 47 47 47Z')],
  yagmur: ['Yağmur', path(B, 'M18 38C8 38 7 26 17 25C17 13 32 10 37 19C46 15 54 23 50 29C57 32 54 38 47 38Z') + path(N, 'M20 46L17 53M32 46L29 55M44 46L41 53')],
  gokkusagi: ['Gökkuşağı', path(R, 'M6 48C6 14 58 14 58 48H48C48 27 16 27 16 48Z') + path(Y, 'M16 48C16 27 48 27 48 48H40C40 37 24 37 24 48Z')],
  simsek: ['Şimşek', path(Y, 'M36 6L14 36H29L25 58L50 26H34Z')],
  cicek: ['Çiçek', path(P, 'M32 25C22 8 44 8 33 25C48 13 56 32 38 32C56 38 44 54 34 39C32 58 14 48 27 36C8 38 12 18 29 28Z') + path(Y, 'M32 27C36 27 38 30 37 33C36 37 29 37 28 33C27 30 29 27 32 27Z')],
  yaprak: ['Yaprak', path(G, 'M10 52C8 24 26 9 54 10C56 38 40 55 14 48Z') + path(N, 'M8 56C20 40 30 30 44 20')],
  kahve: ['Kahve', path(W, 'M12 26H44V41C44 50 38 54 28 54C18 54 12 50 12 41Z') + path(N, 'M44 30C55 28 55 44 43 43M22 19C18 14 26 12 22 7M34 19C30 14 38 12 34 7')],
  pasta: ['Pasta', path(P, 'M10 36C10 30 54 30 54 36V54H10Z') + path(N, 'M10 42C16 48 20 40 26 44C32 48 38 40 44 44C48 47 51 44 54 42M32 30V20') + path(Y, 'M32 19C27 15 32 11 32 8C35 11 37 15 32 19Z')],
  hediye: ['Hediye', path(M, 'M11 28H53V55H11Z') + path(Y, 'M27 28H37V55H27Z') + path(N, 'M8 20H56V28H8ZM32 20C18 18 20 6 32 18C44 6 46 18 32 20')],
  kitap: ['Kitap', path(G, 'M32 18C25 11 14 11 7 14V50C14 47 25 47 32 53C39 47 50 47 57 50V14C50 11 39 11 32 18Z') + path(N, 'M32 18V53')],
  muzik: ['Müzik', path(M, 'M24 47C24 52 10 55 10 48C10 42 24 40 24 47ZM52 41C52 46 38 49 38 42C38 36 52 34 52 41Z') + path(N, 'M24 47V16L52 10V41M24 25L52 19')],
  ev: ['Ev', path(Y, 'M14 30V54H50V30') + path(R, 'M6 32L32 9L58 32Z') + path(W, 'M27 54V40H38V54Z')],
  ucak: ['Kâğıt uçak', path(W, 'M6 32L58 8L42 54L29 40Z') + path(B, 'M29 40L58 8L24 36L26 54Z')],
  kedi: ['Kedi', path(K, 'M12 10L23 17C29 15 35 15 41 17L52 10L53 34C53 47 43 54 32 54C21 54 11 47 11 34Z') + eyes + path(N, 'M32 37V40M32 40C30 44 26 44 25 41M32 40C34 44 38 44 39 41M6 34L17 36M58 34L47 36')],
  mutlu: ['Mutlu yüz', head(Y) + eyes + path(N, 'M19 38C24 49 41 49 46 37')],
  asik: ['Âşık yüz', head(P) + path(R, 'M24 34C15 27 18 22 24 26C30 22 33 27 24 34ZM41 34C32 27 35 22 41 26C47 22 50 27 41 34Z') + path(N, 'M22 41C27 48 38 48 43 41')],
  aglayan: ['Ağlayan yüz', head(B) + eyes + path(N, 'M23 45C27 38 38 38 42 45') + path(W, 'M45 34C49 40 50 44 46 45C41 45 42 40 45 34Z')],
  uykulu: ['Uykulu yüz', head(M) + path(N, 'M19 30C22 34 26 34 28 30M37 30C40 34 44 34 46 30M27 43C30 40 35 40 37 43M47 6H56L48 15H57')],
};

export const STICKERS = Object.fromEntries(Object.entries(ART).map(([key, [name]]) => [key, name]));

const art = (key, line, width) => `<g fill-rule="evenodd" stroke="${line}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round">${ART[key][1]}</g>`;

export const stickerUrl = (key) => `data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="-2 -2 68 68">${ART[key] ? art(key, '#fff', 9) + art(key, '#1e2a5c', 2.6) : ''}</svg>`)}`;
