/** 在線更新 (update.ts): only the changed files are fetched, each checked by its hash; the new version is named last. */
import { createHash, generateKeyPairSync, sign as nodeSign } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { latestText, manifestText } from './update-sig';

const h = (s: string) => createHash('sha256').update(s).digest('hex').slice(0, 32);
const files = new Map<string, Uint8Array>();
const desk = {
  read: async (n: string) => files.get(n) ?? null,
  write: async (n: string, d: Uint8Array | string) => { files.set(n, typeof d === 'string' ? new TextEncoder().encode(d) : d); return true; },
  remove: async (n: string) => { for (const k of [...files.keys()]) if (k === n || k.startsWith(`${n}/`)) files.delete(k); return true; },
  rename: async (a: string, b: string) => { for (const [k, v] of [...files]) if (k.startsWith(`${a}/`)) { files.delete(k); files.set(b + k.slice(a.length), v); } return true; },
  list: async () => [...new Set([...files.keys()].map(k => k.split('/')[0]))],
};
(globalThis as { rich4Desktop?: unknown }).rich4Desktop = { update: desk };

const RUN = __APP_VERSION__;
const bump = (v: string) => v.split('.').map((x, i, a) => (i === a.length - 1 ? String(Number(x) + 1) : x)).join('.');
const NEXT = bump(RUN);
const own = { version: RUN, shell: 1, files: { 'index.html': [h('old index'), 9], 'assets/a.webp': [h('pic'), 3], 'assets/b.webp': [h('same'), 4] } };
const next = { version: NEXT, shell: 1, files: { 'index.html': [h('new index'), 9], 'assets/a.webp': [h('pic2'), 4], 'assets/b.webp': [h('same'), 4], 'assets/c.webp': [h('added'), 5] } };
const served: Record<string, string> = { [h('new index')]: 'new index', [h('pic2')]: 'pic2', [h('added')]: 'added' };
const asked: string[] = [];

function serve(latest: object, opts: { broken?: string } = {}) {
  vi.stubGlobal('fetch', async (url: string) => {
    asked.push(String(url).replace(/^.*\/u\//, ''));
    const u = String(url);
    const json = (o: unknown) => new Response(JSON.stringify(o), { status: 200 });
    if (u.endsWith('/update-base.json')) return json(own);
    if (u.endsWith('/latest-2.json')) return json(latest);
    if (u.endsWith(`/m/${NEXT}.json`)) return json(next);
    const f = u.match(/\/f\/([0-9a-f]{32})$/)?.[1];
    if (f && served[f] !== undefined) return new Response(f === opts.broken ? 'garbage' : served[f], { status: 200 });
    return new Response('', { status: 404 });
  });
}

describe('在線更新', () => {
  afterEach(() => { files.clear(); asked.length = 0; vi.unstubAllGlobals(); vi.resetModules(); });

  it('versions compare by number', async () => {
    const { newer } = await import('./update');
    expect(newer('0.9.10', '0.9.9')).toBe(true);
    expect(newer('0.9.2.1', '0.9.2')).toBe(true);
    expect(newer('0.9.2', '0.9.2')).toBe(false);
    expect(newer('0.8.9', '0.9.0')).toBe(false);
  });

  it('a newer version: ready; the same one: nothing; one needing a newer installer: the installer', async () => {
    serve({ version: NEXT, shell: 1 });
    expect(await (await import('./update')).checkUpdate()).toEqual({ kind: 'ready', version: NEXT, notes: [] });
    vi.resetModules(); serve({ version: RUN, shell: 1 });
    expect(await (await import('./update')).checkUpdate()).toEqual({ kind: 'none' });
    vi.resetModules(); serve({ version: NEXT, shell: 2 });
    expect(await (await import('./update')).checkUpdate()).toEqual({ kind: 'installer', version: NEXT });
    vi.resetModules(); serve({ version: NEXT, shell: 1 }); files.set('bad', new TextEncoder().encode(NEXT));
    expect(await (await import('./update')).checkUpdate()).toEqual({ kind: 'installer', version: NEXT });
  });

  it('downloads only what changed, checks each file, names the version last', async () => {
    serve({ version: NEXT, shell: 1 });
    const { applyUpdate } = await import('./update');
    const seen: [number, number][] = [];
    await applyUpdate(NEXT, (d, t) => seen.push([d, t]));
    const got = asked.filter(a => a.startsWith('f/')).sort();
    expect(got).toEqual([h('added'), h('new index'), h('pic2')].map(x => `f/${x}`).sort()); // not the unchanged b.webp
    const dec = (n: string) => new TextDecoder().decode(files.get(n));
    expect(dec(`v${NEXT}/index.html`)).toBe('new index');
    expect(dec(`v${NEXT}/assets/c.webp`)).toBe('added');
    expect(files.has(`v${NEXT}/assets/b.webp`)).toBe(false);
    expect(dec('current')).toBe(NEXT);
    expect(seen.at(-1)).toEqual([18, 18]);
  });

  it('a file that does not match its hash: nothing switched, the old version stays', async () => {
    serve({ version: NEXT, shell: 1 }, { broken: h('pic2') });
    const { applyUpdate } = await import('./update');
    await expect(applyUpdate(NEXT, () => {})).rejects.toThrow(/網路/);
    expect(files.has('current')).toBe(false);
  });

  /** A body that breaks after `n` bytes, as a cut connection does. */
  const cut = (text: string, n: number, init: ResponseInit = { status: 200 }) => new Response(new ReadableStream({
    start(c) { c.enqueue(new TextEncoder().encode(text.slice(0, n))); },
    pull(c) { c.error(new TypeError('connection lost')); },
  }), init);

  it('a connection cut halfway goes on from the last byte', async () => {
    const text = 'a file that arrives in three pieces', hash = h(text), ranges: (string | undefined)[] = [];
    vi.stubGlobal('fetch', async (_u: string, o: RequestInit) => {
      const range = (o.headers as Record<string, string> | undefined)?.Range;
      ranges.push(range);
      const from = range ? Number(/\d+/.exec(range)![0]) : 0, rest = text.slice(from);
      return rest.length > 12 ? cut(rest, 12, { status: from ? 206 : 200 }) : new Response(rest, { status: 206 });
    });
    const { fetchFile } = await import('./update');
    let moved = 0;
    const got = await fetchFile(hash, text.length, n => { moved += n; });
    expect(new TextDecoder().decode(got!)).toBe(text);
    expect(ranges).toEqual([undefined, 'bytes=12-', 'bytes=24-']);
    expect(moved).toBe(text.length);
  });

  it('a server answering a resume with the whole file: taken from the start', async () => {
    const text = 'the whole file again', hash = h(text);
    let n = 0;
    vi.stubGlobal('fetch', async () => (n++ ? new Response(text, { status: 200 }) : cut(text, 7)));
    const { fetchFile } = await import('./update');
    let moved = 0;
    expect(new TextDecoder().decode((await fetchFile(hash, text.length, m => { moved += m; }))!)).toBe(text);
    expect(moved).toBe(text.length);
  });

  it('a Range header refused: the whole file again', async () => {
    const text = 'an old webview', hash = h(text);
    let n = 0;
    vi.stubGlobal('fetch', async (_u: string, o: RequestInit) => {
      n++;
      if (o.headers) throw new TypeError('preflight refused');
      return n === 1 ? cut(text, 5) : new Response(text, { status: 200 });
    });
    const { fetchFile } = await import('./update');
    expect(new TextDecoder().decode((await fetchFile(hash, text.length, () => {}))!)).toBe(text);
    expect(n).toBe(4);
  }, 15000);

  it('a try that failed leaves its finished files: the next one fetches only the rest', async () => {
    serve({ version: NEXT, shell: 1 }, { broken: h('added') });
    const { applyUpdate } = await import('./update');
    await expect(applyUpdate(NEXT, () => {})).rejects.toThrow();
    expect(files.has(`v${NEXT}.part/index.html`)).toBe(true);
    asked.length = 0;
    vi.resetModules();
    serve({ version: NEXT, shell: 1 });
    const seen: number[] = [];
    await (await import('./update')).applyUpdate(NEXT, d => seen.push(d)).catch(() => {});
    expect(asked.filter(a => a.startsWith('f/'))).toEqual([`f/${h('added')}`]);
    expect(Math.max(...seen)).toBe(9 + 4 + 5);
    expect(new TextDecoder().decode(files.get('current')!)).toBe(NEXT);
    expect(files.has(`v${NEXT}/assets/a.webp`)).toBe(true);
  });

  it('a kept file that no longer matches its hash is fetched again', async () => {
    serve({ version: NEXT, shell: 1 });
    files.set(`v${NEXT}.part/index.html`, new TextEncoder().encode('half a fi'));
    await (await import('./update')).applyUpdate(NEXT, () => {}).catch(() => {});
    expect(new TextDecoder().decode(files.get(`v${NEXT}/index.html`)!)).toBe('new index');
  });

  it('the title leaves a newer version\'s unfinished download, an older one goes', async () => {
    serve({ version: RUN, shell: 1 });
    files.set(`v${NEXT}.part/a`, new Uint8Array(1));
    files.set('v0.1.part/a', new Uint8Array(1));
    await (await import('./update')).confirmStart();
    expect(files.has(`v${NEXT}.part/a`)).toBe(true);
    expect(files.has('v0.1.part/a')).toBe(false);
  });

  it('issue #65: the installed version started over a complete newer download — reloads into it once, never deletes it', async () => {
    serve({ version: RUN, shell: 1 });
    files.set('current', new TextEncoder().encode(NEXT));
    files.set(`v${NEXT}/index.html`, new Uint8Array([1]));
    files.set('v0.1.0/index.html', new Uint8Array([1]));
    const reload = vi.fn();
    const store = new Map<string, string>();
    vi.stubGlobal('location', { reload });
    vi.stubGlobal('sessionStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); } });
    const { confirmStart } = await import('./update');
    await confirmStart();
    expect(reload).toHaveBeenCalledTimes(1);
    expect(files.has(`v${NEXT}/index.html`)).toBe(true);
    // the same session again (it did not take): no second reload, the download still kept, the old folder gone
    await confirmStart();
    expect(reload).toHaveBeenCalledTimes(1);
    expect(files.has(`v${NEXT}/index.html`)).toBe(true);
    expect(files.has('v0.1.0/index.html')).toBe(false);
    vi.unstubAllGlobals();
  });

  it('the title confirms the start and drops other versions\' folders', async () => {
    serve({ version: RUN, shell: 1 });
    files.set('boot', new TextEncoder().encode(`${NEXT} 1`));
    files.set('v0.1.0/index.html', new Uint8Array([1]));
    files.set('v0.0.1.part/index.html', new Uint8Array([1]));
    const { confirmStart } = await import('./update');
    await confirmStart();
    expect([...files.keys()]).toEqual([]);
  });
});

/**
 * Through a 私服 (the user 2026-11-28: 「在線更新（主服務器）連不上的話，就去私服更新」): the update server not reached, the
 * 私服 this player is on, then those they have been on, then their 收藏 — the first with a latest file we signed; its
 * version's list must be signed too; the files come from that 私服, each by its hash.
 */
describe('在線更新 through a 私服', () => {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const pub = publicKey.export({ type: 'spki', format: 'der' }).subarray(-32).toString('base64');
  const signL = (l: object) => ({ ...l, sig: nodeSign(null, Buffer.from(latestText('', 'latest-2.json', l)), privateKey).toString('base64') });
  const signM = (m: typeof next) => ({ ...m, sig: nodeSign(null, Buffer.from(manifestText('', m)), privateKey).toString('base64') });
  const local = new Map<string, string>();
  const storage = { getItem: (k: string) => local.get(k) ?? null, setItem: (k: string, v: string) => void local.set(k, v), removeItem: (k: string) => void local.delete(k) };

  /** The update server down; each 私服 (by address) answers its latest file and list as given (undefined: not at all). */
  function world(servers: Record<string, { latest?: object; list?: object; files?: boolean }>, real: 'down' | object = 'down') {
    vi.stubGlobal('localStorage', storage);
    vi.stubGlobal('fetch', async (url: string) => {
      const u = String(url);
      asked.push(u);
      const json = (o: unknown) => new Response(JSON.stringify(o), { status: 200 });
      if (u.endsWith('/update-base.json')) return json(own);
      if (u.startsWith('https://')) { if (real === 'down') throw new TypeError('network'); if (u.endsWith('/latest-2.json')) return json(real); return new Response('', { status: 404 }); }
      const m = /^http:\/\/([^/]+)\/u\/(.*)$/.exec(u);
      const s = m && servers[m[1]];
      if (!s) throw new TypeError('unreachable');
      if (m![2] === 'latest-2.json' && s.latest) return json(s.latest);
      if (m![2] === `m/${NEXT}.json` && s.list) return json(s.list);
      const f = /^f\/([0-9a-f]{32})$/.exec(m![2])?.[1];
      if (f && s.files && served[f] !== undefined) return new Response(served[f], { status: 200 });
      return new Response('', { status: 404 });
    });
  }
  const load = async () => {
    (await import('./update-sig')).updateKey.b64 = pub;
    return import('./update');
  };
  /** This player: on 私服 A now, has been on B then C, starred D. */
  const player = () => {
    local.set('rich4.party.mode', JSON.stringify({ addr: 'a.example:8842', name: 'A 服' }));
    local.set('rich4.party.servers', JSON.stringify([{ addr: 'b.example:8842', name: '', at: 2 }, { addr: 'c.example:9000', name: 'C 服', at: 1 }, { addr: 'a.example:8842', name: 'A 服', at: 0 }]));
    local.set('rich4.party.srvfav', JSON.stringify([{ addr: 'd.example:8842', name: 'D 服' }]));
  };
  afterEach(() => { local.clear(); files.clear(); asked.length = 0; vi.unstubAllGlobals(); vi.resetModules(); });

  it('asks the one this player is on, then those they were on, then their 收藏; takes the first with a signed latest file', async () => {
    player();
    const good = signL({ version: NEXT, shell: 1, notes: ['新東西'] });
    world({
      'a.example:8842': { latest: { version: NEXT, shell: 1 } },                     // unsigned: refused
      'b.example:8842': { latest: { ...good, notes: ['到別的地方下載'] } },           // changed after signing: refused
      'c.example:9000': { latest: good, list: signM(next), files: true },
      'd.example:8842': { latest: good },
    });
    const u = await load();
    expect(await u.serversToAsk()).toEqual([{ addr: 'a.example:8842', name: 'A 服' }, { addr: 'b.example:8842', name: '' }, { addr: 'c.example:9000', name: 'C 服' }, { addr: 'd.example:8842', name: 'D 服' }]);
    expect(await u.checkUpdate()).toEqual({ kind: 'ready', version: NEXT, notes: ['新東西'] });
    expect(u.updateVia()).toEqual({ addr: 'c.example:9000', name: 'C 服' });
    expect(asked.filter(a => a.endsWith('/latest-2.json'))).toEqual(['https://rich.areu.pro/u/latest-2.json', ...['a.example:8842', 'b.example:8842', 'c.example:9000', 'd.example:8842'].map(a => `http://${a}/u/latest-2.json`)]);
    // the list and the files from that same 私服
    await u.applyUpdate(NEXT, () => {});
    expect(asked.filter(a => /\/(m|f)\//.test(a)).every(a => a.startsWith('http://c.example:9000/u/'))).toBe(true);
    expect(new TextDecoder().decode(files.get('current'))).toBe(NEXT);
  });

  it('a 私服 whose list is not signed (or was changed): nothing downloaded, nothing switched', async () => {
    player();
    const good = signL({ version: NEXT, shell: 1 });
    world({ 'a.example:8842': { latest: good, list: next, files: true } });
    let u = await load();
    expect((await u.checkUpdate()).kind).toBe('ready');
    await expect(u.applyUpdate(NEXT, () => {})).rejects.toThrow();
    expect(asked.some(a => a.includes('/f/'))).toBe(false);
    vi.resetModules(); asked.length = 0;
    const evil = { ...signM(next), files: { ...next.files, 'index.html': [h('evil'), 4] } };
    world({ 'a.example:8842': { latest: good, list: evil, files: true } });
    u = await load();
    await u.checkUpdate();
    await expect(u.applyUpdate(NEXT, () => {})).rejects.toThrow();
    expect(files.has('current')).toBe(false);
  });

  it('the update server answering (also with no newer version): no 私服 asked; its unsigned files still count', async () => {
    player();
    world({ 'a.example:8842': { latest: signL({ version: NEXT, shell: 1 }) } }, { version: RUN, shell: 1 });
    let u = await load();
    expect(await u.checkUpdate()).toEqual({ kind: 'none' });
    expect(asked.some(a => a.startsWith('http://'))).toBe(false);
    vi.resetModules();
    world({}, { version: NEXT, shell: 1 });
    u = await load();
    expect((await u.checkUpdate()).kind).toBe('ready');
    expect(u.updateVia()).toBe(null);
  });

  it('no 私服 known, or none answering with a signed file: as before (nothing to offer)', async () => {
    world({});
    expect(await (await load()).checkUpdate()).toEqual({ kind: 'none' });
    vi.resetModules();
    player();
    world({ 'a.example:8842': { latest: { version: NEXT, shell: 1 } } });
    const u = await load();
    expect(await u.checkUpdate()).toEqual({ kind: 'none' });
    expect(u.updateVia()).toBe(null);
  });
});
