import { CLIENT_ID } from './config.js';

const SCOPE = 'https://www.googleapis.com/auth/drive.file'; // yalnızca bu uygulamanın oluşturduğu dosyalar
const API = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
const FIELDS = 'id,name,md5Checksum,trashed';

let token = JSON.parse(localStorage.getItem('drive-token'));
let folder;

export const configured = Boolean(CLIENT_ID);
export const linked = () => Boolean(token);
export const ready = () => Boolean(token) && Date.now() < token.until;
export const email = () => token?.email;
// Uygulama yalnızca kendi istemci kimliğiyle ve o hesapta açtığı dosyaları görür; ikisinden biri değişirse yer değişmiştir.
export const place = () => `${CLIENT_ID} ${token.email}`;

// Bağlantıyı bu cihazda unutur; sonraki connect hesap seçtirir.
export function forget() {
  token = folder = null;
  localStorage.removeItem('drive-token');
}

let script;
export const load = () => (script ??= new Promise((resolve, reject) => {
  const el = document.createElement('script');
  el.src = 'https://accounts.google.com/gsi/client';
  el.onload = resolve;
  el.onerror = () => { script = null; el.remove(); reject(new Error('Google\'a ulaşılamadı')); };
  document.head.append(el);
}));

// Google izin penceresi açar; bir dokunuşun içinden çağrılmalı. İzin yaklaşık bir saat sürer.
export async function connect() {
  await load();
  const response = await new Promise((resolve, reject) => {
    google.accounts.oauth2.initTokenClient({
      client_id: CLIENT_ID,
      scope: SCOPE,
      prompt: token ? '' : 'select_account',
      login_hint: token?.email,
      callback: resolve,
      error_callback: (e) => reject(new Error(e.type === 'popup_failed_to_open' ? 'Tarayıcı Google penceresini engelledi' : 'Google penceresi kapandı')),
    }).requestAccessToken();
  });
  if (response.error || !google.accounts.oauth2.hasGrantedAllScopes(response, SCOPE)) throw new Error('Drive izni verilmedi');
  const old = token;
  token = { value: response.access_token, until: Date.now() + (response.expires_in - 60) * 1000 };
  try {
    // E-posta bu cihazdan çıkmaz: sonraki izinde hesap seçtirmemek ve hesap değişince anlamak için.
    token.email = (await json('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)')).user.emailAddress;
  } catch (e) {
    token = old;
    throw e;
  }
  if (old?.email !== token.email) folder = null;
  localStorage.setItem('drive-token', JSON.stringify(token));
}

async function call(url, init = {}) {
  if (!ready()) throw new Error('Drive izni yenilenmeli');
  const res = await fetch(url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${token.value}` } });
  if (res.status === 401) token.until = 0;
  if (!res.ok) throw Object.assign(new Error(`Drive hatası ${res.status}`), { status: res.status });
  return res;
}
const json = async (...args) => (await call(...args)).json();

async function search(q) {
  const files = [];
  let pageToken;
  do {
    const params = new URLSearchParams({ q, fields: `nextPageToken,files(${FIELDS})`, pageSize: 1000, ...(pageToken && { pageToken }) });
    const page = await json(`${API}?${params}`);
    files.push(...page.files);
    pageToken = page.nextPageToken;
  } while (pageToken);
  return files;
}

export function list(dates) {
  // Çok gün varsa sorgu adrese sığmaz; hepsini listelemek daha ucuz.
  const names = dates && dates.length <= 20 ? ` and (${dates.map((d) => `name='${d}.json'`).join(' or ')})` : '';
  return search(`trashed=false and mimeType='application/json'${names}`);
}

export async function meta(id) {
  try {
    const file = await json(`${API}/${id}?fields=${FIELDS}`);
    return file.trashed ? null : file;
  } catch (e) {
    if (e.status === 404) return null;
    throw e;
  }
}

export const read = async (id) => (await call(`${API}/${id}?alt=media`)).text();

const folderId = () => (folder ??= (async () => {
  const mimeType = 'application/vnd.google-apps.folder';
  const [found] = await search(`trashed=false and mimeType='${mimeType}' and name='Günlük'`);
  return (found ?? await json(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Günlük', mimeType }) })).id;
})().catch((e) => { folder = null; throw e; }));

async function send(name, content) {
  const edge = crypto.randomUUID();
  const info = JSON.stringify({ name, mimeType: content.type, parents: [await folderId()] });
  return json(`${UPLOAD}?uploadType=multipart&fields=${FIELDS}`, {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${edge}` },
    body: new Blob([`--${edge}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${info}\r\n--${edge}\r\nContent-Type: ${content.type}\r\n\r\n`, content, `\r\n--${edge}--`]),
  });
}
export const create = (name, body) => send(name, new Blob([body], { type: 'application/json' }));

// Fotoğraf adı içeriğinden gelir, bu yüzden hiç değişmez.
// shortcut: günden silinen fotoğraf Drive'da kalır, yer sorun olursa temizlik eklenir
export const putPhoto = (id, blob) => send(`foto-${id}`, blob);
export const photoIds = async () => new Set((await search("trashed=false and mimeType contains 'image/'")).map((f) => f.name.replace('foto-', '')));
export async function getPhoto(id) {
  const [file] = await search(`trashed=false and name='foto-${id}'`);
  if (!file) throw new Error('Fotoğraf Drive\'da yok');
  return (await call(`${API}/${file.id}?alt=media`)).blob();
}

export const update = (id, body) => json(`${UPLOAD}/${id}?uploadType=media&fields=${FIELDS}`, {
  method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body,
});

export const trash = (id) => json(`${API}/${id}`, {
  method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: '{"trashed":true}',
});
