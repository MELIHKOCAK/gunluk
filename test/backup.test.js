import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { unzip, zip } from '../zip.js';
import { blank, restore } from '../core.js';

const file = (name, text) => ({ name, blob: new Blob([text]) });
const readAll = async (blob) => {
  const out = {};
  for await (const { name, read } of unzip(blob)) out[name] = new TextDecoder().decode(await read());
  return out;
};

test('zip yazılıp okununca aynı kalır, Türkçe ad ve boş dosya dahil', async () => {
  const files = { '2026-12-29.json': '{"text":"ığüşöç 🙂"}', 'Günlük/ş.txt': 'x'.repeat(70000), bos: '' };
  assert.deepEqual(await readAll(await zip(Object.entries(files).map(([n, t]) => file(n, t)))), files);
});

test('bozulan dosya sessizce geçmez', async () => {
  const bytes = new Uint8Array(await (await zip([file('a', 'merhaba')])).arrayBuffer());
  bytes[33] ^= 1; // içeriğin bir harfi
  await assert.rejects(readAll(new Blob([bytes])), /bozuk/);
  await assert.rejects(readAll(new Blob(['bu bir zip değil'])), /yedeği/);
});

test('sıkıştırılmış zip de okunur (Drive klasörü böyle iner)', async () => {
  const text = 'tekrar '.repeat(500), plain = new Uint8Array(await (await zip([file('a', text)])).arrayBuffer()), view = new DataView(plain.buffer);
  const packed = deflateRawSync(text), size = Buffer.byteLength(text), index = 31 + size;
  const head = plain.slice(0, 31), dir = plain.slice(index, index + 47), end = plain.slice(index + 47);
  new DataView(head.buffer).setUint16(8, 8, true); new DataView(head.buffer).setUint32(18, packed.length, true);
  new DataView(dir.buffer).setUint16(10, 8, true); new DataView(dir.buffer).setUint32(20, packed.length, true);
  new DataView(end.buffer).setUint32(16, 31 + packed.length, true);
  assert.equal(view.getUint32(index, true), 0x02014b50);
  assert.deepEqual(await readAll(new Blob([head, packed, dir, end])), { a: text });
});

const D = '2026-12-01', day = (more) => ({ ...blank(D), ...more });
const content = ({ mood, text, style, items, strokes }) => ({ mood, text, style, items, strokes });

test('yedek boş cihaza olduğu gibi döner ve eşitlenmeyi bekler', () => {
  const saved = content(day({ mood: 'mutlu', text: 'eski gün', strokes: [{ c: '#1e2a5c', w: 3, p: [[1, 1, 0.5]] }] }));
  const r = restore(blank(D), saved);
  assert.deepEqual(content(r), saved);
  assert.equal(r.dirty, true);
  assert.equal(r.rev, 1);
});

test('aynı yedek ikinci kez yüklenince hiçbir şey değişmez', () => {
  const now = day({ mood: 'mutlu', text: 'aynı', rev: 4 });
  assert.equal(restore(now, content(now)), now);
});

test('yedek, cihazdaki yeni yazıyı silmez', () => {
  const r = restore(day({ text: 'yeni yazı', rev: 2 }), content(day({ text: 'eski yazı' })));
  assert.match(r.text, /^yeni yazı\n\n\(Yedekten\)\neski yazı$/);
  assert.equal(restore(day({ text: 'uzun yazı, sonradan eklendi' }), content(day({ text: 'uzun yazı' }))).text, 'uzun yazı, sonradan eklendi');
});
