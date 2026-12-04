// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

type NodeBuiltins = {
  'node:fs': { readFileSync(path: URL, encoding: 'utf8'): string };
  'node:vm': { runInNewContext(source: string, context: Record<string, unknown>): void };
};
const runtime = globalThis as typeof globalThis & {
  process: { getBuiltinModule<T extends keyof NodeBuiltins>(name: T): NodeBuiltins[T] };
};
const { readFileSync } = runtime.process.getBuiltinModule('node:fs');
const { runInNewContext } = runtime.process.getBuiltinModule('node:vm');
const scope = 'https://example.test/game/';
const bundle = 'assets/index-installed.js';
const source = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8')
  .replace('/* @shell-assets */ []', JSON.stringify(['index.html', bundle]));

type WorkerRequest = Pick<Request, 'method' | 'mode' | 'url'>;
type ServiceWorkerTestResponse = { status: number; ok: boolean; text(): Promise<string>; clone(): ServiceWorkerTestResponse };
type FetchListener = (event: {
  request: WorkerRequest;
  respondWith(response: Promise<ServiceWorkerTestResponse>): void;
  waitUntil(promise: Promise<unknown>): void;
}) => void;

function createWorker() {
  const cachedIndex = new Response('installed game') as ServiceWorkerTestResponse;
  const cachedBundle = new Response('installed bundle') as ServiceWorkerTestResponse;
  const installed = new Map([
    [new URL('index.html', scope).href, cachedIndex],
    [new URL(bundle, scope).href, cachedBundle],
  ]);
  const match = vi.fn(async (url: string) => installed.get(url));
  const put = vi.fn(async (url: string, response: ServiceWorkerTestResponse) => {
    installed.set(url, response);
  });
  const open = vi.fn(async () => ({ match, put }));
  const fetch = vi.fn<(request: WorkerRequest, init?: RequestInit) => Promise<ServiceWorkerTestResponse>>();
  let onFetch: FetchListener | undefined;
  runInNewContext(source, {
    self: {
      registration: { scope },
      addEventListener(name: string, listener: FetchListener) {
        if (name === 'fetch') onFetch = listener;
      },
    },
    caches: { open },
    URL,
    Response,
    fetch,
  });

  function dispatch(path: string, mode: RequestMode = 'navigate', method = 'GET') {
    const request = { url: new URL(path, scope).href, mode, method };
    let response: Promise<ServiceWorkerTestResponse> | undefined;
    const lifetimePromises: Promise<unknown>[] = [];
    onFetch?.({
      request,
      respondWith: (pending) => { response = pending; },
      waitUntil: (pending) => { lifetimePromises.push(pending); },
    });
    return { request, response, lifetimePromises };
  }

  return { cachedIndex, cachedBundle, dispatch, fetch, installed, match, open, put };
}

type DispatchedRequest = ReturnType<ReturnType<typeof createWorker>['dispatch']>;

async function getResponse(dispatched: DispatchedRequest) {
  if (!dispatched.response) throw new Error('The game shell request was not intercepted.');
  const response = await dispatched.response;
  await Promise.all(dispatched.lifetimePromises);
  return response;
}

describe('hosted offline game shell', () => {
  it.each(['', 'index.html?check=refresh'])('revalidates online game navigation at "%s" and retains its installed offline copy', async (path) => {
    const worker = createWorker();
    const updatedPage = new Response('updated game');
    worker.fetch.mockResolvedValueOnce(updatedPage).mockRejectedValueOnce(new TypeError('offline'));

    const online = worker.dispatch(path);
    expect(await (await getResponse(online)).text()).toBe('updated game');
    expect(worker.fetch).toHaveBeenCalledWith(online.request, { cache: 'no-cache' });
    expect(worker.match).toHaveBeenCalledTimes(1);
    expect(worker.put).toHaveBeenCalledTimes(1);

    expect(await (await getResponse(worker.dispatch(path))).text()).toBe('updated game');
    expect(await (await getResponse(worker.dispatch(bundle, 'cors'))).text()).toBe('installed bundle');
    expect(worker.fetch).toHaveBeenCalledTimes(2);
  });

  it('uses the installed shell during server outages and preserves other server responses', async () => {
    const worker = createWorker();
    const outage = new Response(null, { status: 503 });
    const missingPage = new Response(null, { status: 404 });
    worker.fetch.mockResolvedValueOnce(outage).mockResolvedValueOnce(missingPage).mockResolvedValueOnce(outage);

    expect(await (await getResponse(worker.dispatch(''))).text()).toBe('installed game');
    expect((await getResponse(worker.dispatch(''))).status).toBe(404);
    worker.installed.clear();
    expect((await getResponse(worker.dispatch(''))).status).toBe(503);
  });

  it('keeps a successful page available when browser storage rejects the cache update', async () => {
    const worker = createWorker();
    worker.fetch.mockResolvedValueOnce(new Response('current game'));
    worker.put.mockRejectedValueOnce(new Error('storage is full'));

    expect(await (await getResponse(worker.dispatch(''))).text()).toBe('current game');
  });

  it('passes through offline failures when no installed shell is available', async () => {
    const worker = createWorker();
    worker.installed.clear();
    worker.fetch.mockRejectedValueOnce(new TypeError('offline'));

    await expect(getResponse(worker.dispatch(''))).rejects.toThrow('offline');
  });

  it('serves online pages when browser storage is unavailable', async () => {
    const worker = createWorker();
    worker.open.mockRejectedValueOnce(new Error('storage unavailable'));
    worker.fetch.mockResolvedValueOnce(new Response('current game'));

    expect(await (await getResponse(worker.dispatch(''))).text()).toBe('current game');
  });

  it('starts online navigation before the offline cache opens and returns before cache writes finish', async () => {
    const worker = createWorker();
    let resolveCacheOpen: ((cache: { match: typeof worker.match; put: typeof worker.put }) => void) | undefined;
    worker.open.mockReturnValueOnce(new Promise((resolve) => { resolveCacheOpen = resolve; }));
    worker.fetch.mockResolvedValueOnce(new Response('current game'));

    const online = worker.dispatch('');
    expect(worker.fetch).toHaveBeenCalledTimes(1);
    expect(worker.match).not.toHaveBeenCalled();
    expect(online.lifetimePromises).toHaveLength(1);
    if (!online.response) throw new Error('The game shell request was not intercepted.');
    const response = await online.response;
    expect(await response.text()).toBe('current game');
    expect(response.status).toBe(200);
    expect(response.ok).toBe(true);
    expect(worker.open).toHaveBeenCalledTimes(1);

    if (!resolveCacheOpen) throw new Error('The delayed cache open was not requested.');
    resolveCacheOpen({ match: worker.match, put: worker.put });
    await Promise.all(online.lifetimePromises);
    expect(worker.put).toHaveBeenCalledTimes(1);
  });

  it('fetches static assets when browser storage is unavailable', async () => {
    const worker = createWorker();
    worker.open.mockRejectedValueOnce(new Error('storage unavailable'));
    worker.fetch.mockResolvedValueOnce(new Response('network bundle'));

    expect(await (await getResponse(worker.dispatch(bundle, 'cors'))).text()).toBe('network bundle');
  });

  it('passes through new asset names and navigations outside the game entry point', () => {
    const worker = createWorker();

    expect(worker.dispatch('assets/index-new.js', 'cors').response).toBeUndefined();
    expect(worker.dispatch('play.html').response).toBeUndefined();
    expect(worker.dispatch('https://elsewhere.test/game/').response).toBeUndefined();
    expect(worker.dispatch('', 'navigate', 'POST').response).toBeUndefined();
    expect(worker.fetch).not.toHaveBeenCalled();
    expect(worker.match).not.toHaveBeenCalled();
  });
});
