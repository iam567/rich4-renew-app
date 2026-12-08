/**
 * 在線更新's signatures (update-sig.ts, the user 2026-11-28): what scripts/publish-update.mjs signs (scripts/update-sign.mjs)
 * is what the game checks — the same text on both sides, Ed25519 checked here without WebCrypto's Ed25519.
 */
import { createPrivateKey, generateKeyPairSync, sign as nodeSign, type KeyObject } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { latestText, manifestText, updateKey, verifySig } from './update-sig';

type Signer = { latestText: typeof latestText; manifestText: typeof manifestText; sign(key: unknown, text: string): string; gameKey(root: string): string };
const signerUrl = new URL('../../../scripts/update-sign.mjs', import.meta.url).href;
const signer = () => import(/* @vite-ignore */ signerUrl) as Promise<Signer>;
const rawOf = (pub: KeyObject) => pub.export({ type: 'spki', format: 'der' }).subarray(-32).toString('base64');

describe('在線更新 signatures', () => {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const pub = rawOf(publicKey);
  const latest = { version: '1.3.1', shell: 2, notes: ['修好了「派對模式」的問題', 'emoji 🎲 and "quotes"'], versions: ['1.2.2', '1.3.0', '1.3.1'] };
  const manifest = { version: '1.3.1', shell: 2, files: { 'index.html': ['0'.repeat(32), 1234], 'assets/a b.webp': ['1'.repeat(32), 5], 'assets/中.json': ['2'.repeat(32), 77] } };

  it('the publisher and the game make the same text', async () => {
    const s = await signer();
    expect(s.latestText('', 'latest-2.json', latest)).toBe(latestText('', 'latest-2.json', latest));
    expect(s.latestText('test', 'latest-2.json', { version: '9', shell: 2 })).toBe(latestText('test', 'latest-2.json', { version: '9', shell: 2 }));
    // the list's order does not matter (a file read back may come in another order)
    const reordered = { ...manifest, files: Object.fromEntries(Object.entries(manifest.files).reverse()) };
    expect(s.manifestText('', reordered)).toBe(manifestText('', manifest));
  });

  it('a good signature passes; anything changed, another key, no signature: refused', async () => {
    const s = await signer();
    const sigL = s.sign(privateKey, s.latestText('', 'latest-2.json', latest));
    const sigM = s.sign(privateKey, s.manifestText('', manifest));
    expect(await verifySig(latestText('', 'latest-2.json', latest), sigL, pub)).toBe(true);
    expect(await verifySig(manifestText('', manifest), sigM, pub)).toBe(true);
    // tampered
    expect(await verifySig(latestText('', 'latest-2.json', { ...latest, version: '1.3.2' }), sigL, pub)).toBe(false);
    expect(await verifySig(latestText('', 'latest-2.json', { ...latest, notes: ['下載這個'] }), sigL, pub)).toBe(false);
    expect(await verifySig(latestText('test', 'latest-2.json', latest), sigL, pub)).toBe(false);
    expect(await verifySig(latestText('', 'latest.json', latest), sigL, pub)).toBe(false);
    const evil = { ...manifest, files: { ...manifest.files, 'index.html': ['f'.repeat(32), 1234] as [string, number] } };
    expect(await verifySig(manifestText('', evil), sigM, pub)).toBe(false);
    expect(await verifySig(manifestText('', { ...manifest, files: { ...manifest.files, 'x.js': ['3'.repeat(32), 1] } }), sigM, pub)).toBe(false);
    const bits = Buffer.from(sigM, 'base64'); bits[10] ^= 1;
    expect(await verifySig(manifestText('', manifest), bits.toString('base64'), pub)).toBe(false);
    // another key; none; garbage
    expect(await verifySig(latestText('', 'latest-2.json', latest), sigL, rawOf(generateKeyPairSync('ed25519').publicKey))).toBe(false);
    for (const bad of [undefined, '', 'abc', 42, 'A'.repeat(88)]) expect(await verifySig(latestText('', 'latest-2.json', latest), bad, pub)).toBe(false);
  });

  it('agrees with Node on many messages, and with RFC 8032 test 1', async () => {
    for (let i = 0; i < 12; i++) {
      const msg = `message ${i} ${'x'.repeat(i * 37)}`;
      expect(await verifySig(msg, nodeSign(null, Buffer.from(msg), privateKey).toString('base64'), pub)).toBe(true);
    }
    const seed = Buffer.from('9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60', 'hex');
    const key = createPrivateKey({ key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), seed]), format: 'der', type: 'pkcs8' });
    const sig = nodeSign(null, Buffer.alloc(0), key);
    expect(sig.toString('hex')).toBe('e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e065224901555fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b');
    expect(await verifySig('', sig.toString('base64'), Buffer.from('d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a', 'hex').toString('base64'))).toBe(true);
  });

  it('the game carries the maintainer\'s key (the one publish-update.mjs checks its key against)', async () => {
    const root = new URL('../../../', import.meta.url).pathname;
    expect((await signer()).gameKey(decodeURIComponent(root))).toBe(updateKey.b64);
    expect(Buffer.from(updateKey.b64, 'base64').length).toBe(32);
  });
});
