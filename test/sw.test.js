import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';

const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url));
const sw = read('sw.js').toString();
const files = JSON.parse(/const FILES = (\[[^\]]*\])/.exec(sw)[1].replaceAll("'", '"').replace(/,\s*\]/, ']'));

test('çevrimdışı listesi uygulamanın tüm dosyalarını içerir', () => {
  const shipped = readdirSync(new URL('..', import.meta.url)).filter((f) => /\.(html|css|js|woff|png|webmanifest)$/.test(f) && f !== 'sw.js');
  assert.deepEqual(files.filter((f) => f !== './').sort(), shipped.sort());
});

test('sw.js sürümü dosyalarla aynı, yoksa cihazlar güncellemeyi almaz', () => {
  const hash = createHash('sha256');
  for (const f of files) if (f !== './') hash.update(/\.(woff|png)$/.test(f) ? read(f) : read(f).toString().replaceAll('\r\n', '\n'));
  assert.equal(/const VERSION = '(.*)'/.exec(sw)[1], hash.digest('hex').slice(0, 12), 'sw.js içindeki VERSION değerini beklenen değerle değiştir');
});
