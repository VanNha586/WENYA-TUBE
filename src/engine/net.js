// Network helper with AbortController timeout, 16 MiB cap, and automatic
// local dev CORS proxy routing when running on localhost:8500.

export function isLocalDevProxy(loc = globalThis.location) {
  if (globalThis.__WENYA_DEV_PROXY__) return true;
  if (!loc) return false;
  const proto = String(loc.protocol || '');
  const host = String(loc.hostname || '');
  const port = String(loc.port || '');
  return (proto === 'http:' || proto === 'https:') && (host === 'localhost' || host === '127.0.0.1') && port === '8500';
}

export function rewriteProxyUrl(url, loc = globalThis.location) {
  const raw = String(url || '');
  if (!isLocalDevProxy(loc) || !loc) return raw;
  if (raw.startsWith('/__proxy?') || raw.startsWith(loc.origin + '/')) return raw;
  if (!/^https?:\/\//i.test(raw)) return raw;
  return `${loc.origin}/__proxy?url=${encodeURIComponent(raw)}`;
}

export async function timedFetch(input, options = {}, timeoutMs = 15000) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (options.signal?.aborted) abort();
  options.signal?.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(abort, timeoutMs);

  let reader;
  try {
    const loc = globalThis.location;
    const rawUrl = typeof input === 'string' ? input : input.url;
    const proxied = isLocalDevProxy(loc) && loc && /^https?:\/\//i.test(rawUrl) && !rawUrl.startsWith(loc.origin + '/');
    const fetchUrl = proxied ? rewriteProxyUrl(rawUrl, loc) : rawUrl;

    const fetchOpts = { ...options, signal: controller.signal };
    if (proxied && options.headers) {
      const hObj = options.headers instanceof Headers
        ? Object.fromEntries(options.headers.entries())
        : { ...options.headers };
      const cleanHeaders = {};
      if (hObj['Content-Type'] || hObj['content-type']) {
        cleanHeaders['Content-Type'] = hObj['Content-Type'] || hObj['content-type'];
      }
      cleanHeaders['X-Proxy-Headers'] = JSON.stringify(hObj);
      fetchOpts.headers = cleanHeaders;
    }

    const response = await fetch(fetchUrl, fetchOpts);
    const chunks = [];
    let size = 0;
    if (response.body && typeof response.body.getReader === 'function') {
      reader = response.body.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 16 * 1024 * 1024) throw Error('Metadata response exceeded 16 MiB.');
        chunks.push(value);
      }
      const bytes = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.byteLength;
      }
      const result = new Response(
        [204, 205, 304].includes(response.status) ? null : bytes,
        { status: response.status, statusText: response.statusText, headers: response.headers },
      );
      Object.defineProperty(result, 'url', { value: response.url || rawUrl });
      return result;
    }
    return response;
  } catch (error) {
    abort();
    if (!isLocalDevProxy(globalThis.location) && typeof globalThis.tizen === 'undefined' && error instanceof TypeError) {
      throw Error('Trình duyệt PC chặn CORS khi mở trực tiếp. Hãy chạy "npm.cmd run dev" và mở http://127.0.0.1:8500 để xem thử, hoặc cài WenyaTube.wgt lên Tivi Samsung.');
    }
    throw error;
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', abort);
    try { reader?.releaseLock(); } catch { /* ignore */ }
  }
}
