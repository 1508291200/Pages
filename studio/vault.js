// One encrypted record per browser profile and origin, never committed to the repository.
const slot = 'stack-studio-github-v1';
const utf8 = new TextEncoder();
const pack = bytes => btoa(String.fromCharCode(...bytes));
const unpack = text => Uint8Array.from(atob(text), c => c.charCodeAt(0));
const storageError = () => Error('浏览器禁止本地存储或空间不足。请检查网站数据权限，或取消勾选后仅本次连接。');

export function saved() {
  try { return localStorage.getItem(slot) !== null; }
  catch { return false; }
}

export function forget() {
  try { localStorage.removeItem(slot); }
  catch { throw storageError(); }
}

function available() {
  if (!globalThis.crypto?.subtle) throw Error('当前浏览器不支持安全加密。请使用新版浏览器打开 HTTPS 页面，或仅本次连接。');
}

async function derive(passphrase, salt) {
  const source = await crypto.subtle.importKey('raw', utf8.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    {name: 'PBKDF2', hash: 'SHA-256', iterations: 600000, salt},
    source, {name: 'AES-GCM', length: 256}, false, ['encrypt', 'decrypt']
  );
}
const params = iv => ({name: 'AES-GCM', iv, additionalData: utf8.encode(slot)});

// Prepare ciphertext before connecting; only persist it once authentication succeeds.
export async function seal(repo, key, passphrase) {
  available();
  if ([...passphrase.trim()].length < 10 || passphrase.trim() === key) {
    throw Error('请另设至少 10 个字符的本机口令，勿使用令牌或 GitHub 密码。');
  }
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const secret = await derive(passphrase, salt);
  const data = utf8.encode(JSON.stringify({repo, key}));
  const encrypted = await crypto.subtle.encrypt(params(iv), secret, data);
  return JSON.stringify({v: 1, salt: pack(salt), iv: pack(iv), data: pack(new Uint8Array(encrypted))});
}

export function persist(ciphertext) {
  try { localStorage.setItem(slot, ciphertext); }
  catch { throw storageError(); }
}

export async function unlock(passphrase) {
  available();
  if (!passphrase) throw Error('请输入在此浏览器设置的本机口令。');
  let raw;
  try { raw = localStorage.getItem(slot); }
  catch { throw storageError(); }
  if (!raw) throw Error('此浏览器中没有已保存的令牌，请重新输入令牌连接。');
  try {
    if (raw.length > 16384) throw Error('size');
    const record = JSON.parse(raw);
    const salt = unpack(record.salt), iv = unpack(record.iv);
    if (record.v !== 1 || salt.length !== 16 || iv.length !== 12) throw Error('format');
    const secret = await derive(passphrase, salt);
    const plaintext = await crypto.subtle.decrypt(params(iv), secret, unpack(record.data));
    const {repo, key} = JSON.parse(new TextDecoder().decode(plaintext));
    if (typeof repo !== 'string' || typeof key !== 'string') throw Error('credentials');
    return {repo, key};
  } catch {
    throw Error('本机口令不正确或加密记录已损坏。请重试，也可以忘记此记录后重新连接。');
  }
}
