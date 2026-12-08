/**
 * 在線更新's signatures (the user 2026-11-28: 「在線更新（主服務器）連不上的話，就去私服更新」). A 私服 is run by anyone, so
 * what comes through one must be ours: scripts/publish-update.mjs signs the latest file and m/<version>.json with the
 * maintainer's Ed25519 key (the one the 私服 program's releases are signed with, tools/private-server/release.mjs;
 * its public half here and in updater.cjs), as a `sig` field over the canonical text below
 * (scripts/update-sign.mjs makes the same text). Every file is then checked by its hash, as before.
 *
 * The check is Ed25519 as RFC 8032 §5.1.7 describes it, in plain BigInt (the phones' web views do not all have
 * WebCrypto's Ed25519; SHA-512 comes from crypto.subtle, which every install has — update.ts hashes with it).
 */

/** The maintainer's public key (raw 32 bytes, base64); tests put their own here. */
export const updateKey = { b64: 'rnf+j3xJoYuYguG4BG2lrDcZXs60rCAt0vZfJxFsBvI=' };

/** What the latest file's signature covers: the channel ('' the players'), the file's name, and every field the game uses. */
export function latestText(ch: string, file: string, l: { version?: unknown; shell?: unknown; notes?: unknown; versions?: unknown }): string {
  return `rich4-update-latest\n${ch}\n${file}\n${JSON.stringify([l.version ?? null, l.shell ?? null, l.notes ?? null, l.versions ?? null])}`;
}
/** What a version's list's signature covers: the channel, its version and shell, every file (by path) with its hash and size. */
export function manifestText(ch: string, m: { version?: unknown; shell?: unknown; files?: Record<string, unknown> }): string {
  const files = m.files && typeof m.files === 'object' ? m.files : {};
  const rows = Object.keys(files).sort().map(p => [p, ...(Array.isArray(files[p]) ? files[p] as unknown[] : [files[p]])]);
  return `rich4-update-manifest\n${ch}\n${JSON.stringify([m.version ?? null, m.shell ?? null])}\n${JSON.stringify(rows)}`;
}

// ------------------------------------------------------------------ Ed25519 (RFC 8032)

const P = 2n ** 255n - 19n;
const Q = 2n ** 252n + 27742317777372353535851937790883648493n;
const md = (a: bigint) => { const r = a % P; return r < 0n ? r + P : r; };
function pw(b: bigint, e: bigint): bigint { let r = 1n; b = md(b); while (e > 0n) { if (e & 1n) r = r * b % P; b = b * b % P; e >>= 1n; } return r; }
const inv = (a: bigint) => pw(a, P - 2n);
type Pt = [bigint, bigint, bigint, bigint];
let K: { d: bigint; d2: bigint; sqrtM1: bigint; G: Pt } | null = null;
const k = () => {
  if (K) return K;
  const d = md(-121665n * inv(121666n));
  K = { d, d2: md(2n * d), sqrtM1: pw(2n, (P - 1n) / 4n), G: [0n, 0n, 0n, 0n] };
  const gy = md(4n * inv(5n)), gx = recoverX(gy, 0n)!;
  K.G = [gx, gy, 1n, md(gx * gy)];
  return K;
};
function recoverX(y: bigint, sign: bigint): bigint | null {
  if (y >= P) return null;
  const { d, sqrtM1 } = K!;
  const x2 = md((y * y - 1n) * inv(d * y * y + 1n));
  if (x2 === 0n) return sign ? null : 0n;
  let x = pw(x2, (P + 3n) / 8n);
  if (md(x * x - x2) !== 0n) x = md(x * sqrtM1);
  if (md(x * x - x2) !== 0n) return null;
  if ((x & 1n) !== sign) x = P - x;
  return x;
}
function add(p: Pt, q: Pt): Pt {
  const a = md((p[1] - p[0]) * (q[1] - q[0])), b = md((p[1] + p[0]) * (q[1] + q[0]));
  const c = md(p[3] * K!.d2 * q[3]), dd = md(p[2] * 2n * q[2]);
  const e = b - a, f = dd - c, g = dd + c, h = b + a;
  return [md(e * f), md(g * h), md(f * g), md(e * h)];
}
function mul(s: bigint, p: Pt): Pt {
  let r: Pt = [0n, 1n, 1n, 0n];
  while (s > 0n) { if (s & 1n) r = add(r, p); p = add(p, p); s >>= 1n; }
  return r;
}
const le = (b: Uint8Array) => { let n = 0n; for (let i = b.length - 1; i >= 0; i--) n = (n << 8n) | BigInt(b[i]); return n; };
function decompress(b: Uint8Array): Pt | null {
  if (b.length !== 32) return null;
  let y = le(b);
  const sign = y >> 255n;
  y &= (1n << 255n) - 1n;
  const x = recoverX(y, sign);
  return x === null ? null : [x, y, 1n, md(x * y)];
}

const unb64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));

/** Whether `sigB64` is the signature of `text` by the key (raw 32 bytes, base64). Never throws. */
export async function verifySig(text: string, sigB64: unknown, keyB64 = updateKey.b64): Promise<boolean> {
  try {
    if (typeof sigB64 !== 'string' || typeof BigInt === 'undefined') return false;
    const sig = unb64(sigB64), pub = unb64(keyB64), msg = new TextEncoder().encode(text);
    if (sig.length !== 64 || pub.length !== 32) return false;
    k();
    const A = decompress(pub), R = decompress(sig.subarray(0, 32));
    if (!A || !R) return false;
    const s = le(sig.subarray(32));
    if (s >= Q) return false;
    const all = new Uint8Array(64 + msg.length);
    all.set(sig.subarray(0, 32)); all.set(pub, 32); all.set(msg, 64);
    const h = le(new Uint8Array(await crypto.subtle.digest('SHA-512', all))) % Q;
    const sB = mul(s, K!.G), rhs = add(R, mul(h, A));
    return md(sB[0] * rhs[2] - rhs[0] * sB[2]) === 0n && md(sB[1] * rhs[2] - rhs[1] * sB[2]) === 0n;
  } catch { return false; }
}
