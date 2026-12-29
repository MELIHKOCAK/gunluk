// Yedek dosyası düz bir ZIP'tir; uygulama olmasa da her bilgisayarda açılır.
// Yazarken sıkıştırmaz (fotoğraflar zaten sıkışık), okurken sıkıştırılmışı da açar.
const BROKEN = 'Yedek dosyası bozuk';
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n;
});
function crc32(bytes) {
  let c = -1;
  for (const b of bytes) c = TABLE[(c ^ b) & 255] ^ (c >>> 8);
  return ~c >>> 0;
}

// fields: [bayt sayısı, değer] çiftleri
function pack(...fields) {
  const out = new DataView(new ArrayBuffer(fields.reduce((s, [size]) => s + size, 0)));
  let at = 0;
  for (const [size, value] of fields) {
    if (size === 2) out.setUint16(at, value, true); else out.setUint32(at, value, true);
    at += size;
  }
  return new Uint8Array(out.buffer);
}

export async function zip(files) {
  const parts = [], index = [], d = new Date();
  const time = d.getHours() << 11 | d.getMinutes() << 5 | d.getSeconds() >> 1, day = d.getFullYear() - 1980 << 9 | d.getMonth() + 1 << 5 | d.getDate();
  let at = 0, count = 0;
  for await (const { name, blob } of files) {
    const bytes = new Uint8Array(await blob.arrayBuffer()), title = new TextEncoder().encode(name);
    const info = pack([2, 20], [2, 0x800], [2, 0], [2, time], [2, day], [4, crc32(bytes)], [4, bytes.length], [4, bytes.length], [2, title.length], [2, 0]);
    parts.push(pack([4, 0x04034b50]), info, title, blob);
    index.push(pack([4, 0x02014b50], [2, 20]), info, pack([2, 0], [2, 0], [2, 0], [4, 0], [4, at]), title);
    at += 30 + title.length + bytes.length;
    count++;
  }
  // shortcut: 4 GB ya da 65535 dosya sınırı, aşılırsa yıllara bölünür
  if (at > 0xffffffff || count > 0xffff) throw new Error('Günlük tek bir yedek dosyasına sığmıyor');
  const size = index.reduce((s, p) => s + p.length, 0);
  return new Blob([...parts, ...index, pack([4, 0x06054b50], [2, 0], [2, 0], [2, count], [2, count], [4, size], [4, at], [2, 0])], { type: 'application/zip' });
}

// Dosyaları tek tek verir; read çağrılana kadar içerik belleğe alınmaz.
export async function* unzip(file) {
  const view = async (from, size) => new DataView(await file.slice(from, from + size).arrayBuffer());
  const tail = await view(Math.max(0, file.size - 65557), 65557);
  let end = tail.byteLength - 22;
  while (end >= 0 && tail.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('Bu dosya bir günlük yedeği değil');
  const count = tail.getUint16(end + 10, true), index = await view(tail.getUint32(end + 16, true), tail.getUint32(end + 12, true));
  for (let i = 0, at = 0; i < count; i++) {
    if (at + 46 > index.byteLength || index.getUint32(at, true) !== 0x02014b50) throw new Error(BROKEN);
    const short = (n) => index.getUint16(at + n, true), long = (n) => index.getUint32(at + n, true);
    const method = short(10), crc = long(16), packed = long(20), from = long(42), length = short(28);
    const name = new TextDecoder().decode(new Uint8Array(index.buffer, at + 46, length));
    at += 46 + length + short(30) + short(32);
    yield {
      name,
      async read() {
        const head = await view(from, 30), start = from + 30 + head.getUint16(26, true) + head.getUint16(28, true);
        const body = file.slice(start, start + packed);
        const bytes = new Uint8Array(await (method === 8 ? new Response(body.stream().pipeThrough(new DecompressionStream('deflate-raw'))) : body).arrayBuffer());
        if (crc32(bytes) !== crc) throw new Error(BROKEN);
        return bytes;
      },
    };
  }
}
