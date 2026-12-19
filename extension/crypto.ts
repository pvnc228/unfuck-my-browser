const subtle = crypto.subtle;
const utf8 = new TextEncoder();
const rsa = { name: "RSA-OAEP", hash: "SHA-256" };
export const random = (size = 32) => crypto.getRandomValues(new Uint8Array(size));
export function encode(bytes: ArrayBuffer | Uint8Array) {
  const view = new Uint8Array(bytes);
  let text = "";
  for (let i = 0; i < view.length; i += 8192) text += String.fromCharCode(...view.subarray(i, i + 8192));
  return btoa(text);
}
export function decode(text: string) {
  const bytes = Uint8Array.from(atob(text), ch => ch.charCodeAt(0));
  if (encode(bytes) !== text) throw Error("Invalid encoding");
  return bytes;
}

type Box = { iv: string; data: string };
export type Wrapped = { salt: string; box: Box };
export type Sealed = { key: string; box: Box };
export type Keys = { publicKey: string; privateKey: Box };

async function aes(raw: Uint8Array<ArrayBuffer>) {
  if (raw.length !== 32) throw Error("Invalid key");
  return subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}

export async function seal(raw: Uint8Array<ArrayBuffer>, label: string, value: unknown): Promise<Box> {
  const iv = random(12);
  const data = await subtle.encrypt({ name: "AES-GCM", iv, additionalData: utf8.encode(label) },
    await aes(raw), utf8.encode(JSON.stringify(value)));
  return { iv: encode(iv), data: encode(data) };
}

export async function open(raw: Uint8Array<ArrayBuffer>, label: string, box: Box) {
  const plain = await subtle.decrypt({ name: "AES-GCM", iv: decode(box.iv), additionalData: utf8.encode(label) },
    await aes(raw), decode(box.data));
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(plain));
}

async function derive(password: string, salt: string) {
  if (typeof password !== "string" || password.length < 12 || !password.isWellFormed() ||
      decode(salt).length !== 16) throw Error("Invalid credentials");
  const key = await subtle.importKey("raw", utf8.encode(password), "PBKDF2", false, ["deriveBits"]);
  return new Uint8Array(await subtle.deriveBits({
    name: "PBKDF2", salt: decode(salt), iterations: 600000, hash: "SHA-256"
  }, key, 256));
}

export async function wrap(password: string, label: string, value: unknown) {
  const salt = encode(random(16));
  return { salt, box: await seal(await derive(password, salt), label, value) };
}

export async function unwrap(password: string, label: string, wrapped: Wrapped) {
  return open(await derive(password, wrapped.salt), label, wrapped.box);
}

export async function generate(root: string): Promise<Keys> {
  const pair = await subtle.generateKey({
    ...rsa, modulusLength: 3072, publicExponent: new Uint8Array([1, 0, 1])
  }, true, ["encrypt", "decrypt"]);
  const publicKey = encode(await subtle.exportKey("spki", pair.publicKey));
  const privateKey = await seal(decode(root), "private/v1/" + publicKey,
    encode(await subtle.exportKey("pkcs8", pair.privateKey)));
  return { publicKey, privateKey };
}

export async function unlock(root: string, keys: Keys) {
  const raw = await open(decode(root), "private/v1/" + keys.publicKey, keys.privateKey);
  return subtle.importKey("pkcs8", decode(raw), rsa, false, ["decrypt"]);
}

export async function encrypt(publicKey: string, value: unknown): Promise<Sealed> {
  const target = await subtle.importKey("spki", decode(publicKey), rsa, false, ["encrypt"]);
  const secret = random();
  const key = encode(await subtle.encrypt(rsa, target, secret));
  return { key, box: await seal(secret, "snapshot/v1", value) };
}

export async function decrypt(privateKey: CryptoKey, record: Sealed) {
  const secret = await subtle.decrypt(rsa, privateKey, decode(record.key));
  return open(new Uint8Array(secret), "snapshot/v1", record.box);
}

export function anchor() {
  return subtle.generateKey({ name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}
export async function sign(key: CryptoKey, value: unknown) {
  return encode(await subtle.sign("HMAC", key, utf8.encode(JSON.stringify(value))));
}
export async function verify(key: CryptoKey, value: unknown, tag: string) {
  if (!await subtle.verify("HMAC", key, decode(tag), utf8.encode(JSON.stringify(value)))) {
    throw Error("Invalid vault");
  }
}
