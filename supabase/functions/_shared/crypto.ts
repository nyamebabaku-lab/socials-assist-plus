// Encrypts account tokens before they are stored (AES-GCM, key from SOCIALSPLUS_TOKEN_KEY, base64 of 32 bytes).
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
let cached: CryptoKey | null = null;
async function key(raw?: string) {
  if (cached && !raw) return cached;
  const k = raw ?? Deno.env.get('SOCIALSPLUS_TOKEN_KEY');
  if (!k) throw new Error('SOCIALSPLUS_TOKEN_KEY is not set');
  const ck = await crypto.subtle.importKey('raw', unb64(k), 'AES-GCM', false, ['encrypt', 'decrypt']);
  if (!raw) cached = ck;
  return ck;
}
export async function seal(plain: string, raw?: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(raw), new TextEncoder().encode(plain)));
  return `v1:${b64(iv)}:${b64(ct)}`;
}
export async function open(sealed: string, raw?: string) {
  const [v, iv, ct] = sealed.split(':');
  if (v !== 'v1' || !iv || !ct) throw new Error('Token format not recognised');
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, await key(raw), unb64(ct)));
}
