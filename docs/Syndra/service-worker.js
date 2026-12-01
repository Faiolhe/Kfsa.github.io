
const SHELL_CACHE = "syndra-pwa-shell-v4";
const API_CACHE = "syndra-pwa-api-v1";
const FILE_CACHE = "syndra-pwa-files-v1";
const IMAGE_CACHE = "syndra-pwa-images-v1";
const CACHE_NAMES = [SHELL_CACHE, API_CACHE, FILE_CACHE, IMAGE_CACHE];
const ROOT_URL = new URL("./", self.location.href).href;
const IMAGE_PLACEHOLDER = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 220"><rect width="320" height="220" rx="18" fill="#f1f5f9"/><rect x="95" y="46" width="130" height="98" rx="12" fill="#e2e8f0" stroke="#94a3b8" stroke-width="4"/><circle cx="185" cy="76" r="11" fill="#94a3b8"/><path d="m105 132 35-36 24 24 16-16 35 34" fill="none" stroke="#94a3b8" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/><text x="160" y="183" text-anchor="middle" fill="#64748b" font-family="system-ui,sans-serif" font-size="16" font-weight="600">Imagem indisponível</text></svg>`;

function imagePlaceholderResponse(offline = false) {
  const headers = {
    "Content-Type": "image/svg+xml; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Syndra-Image-Fallback": "1"
  };
  if (offline) headers["X-Syndra-Offline"] = "1";
  return new Response(IMAGE_PLACEHOLDER, { status: 200, headers });
}

function offlineCopy(response) {
  const headers = new Headers(response.headers);
  headers.set("X-Syndra-Offline", "1");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

function offlineErrorResponse() {
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#f5f7fb"><title>Syndra indisponível</title><style>*{box-sizing:border-box}body{min-height:100vh;min-height:100svh;margin:0;padding:20px;display:grid;place-items:center;background:radial-gradient(circle at 50% 20%,#e8efff,#f5f7fb 58%,#eef2f8);color:#172033;font-family:system-ui,-apple-system,"Segoe UI",sans-serif}main{width:min(100%,520px);padding:clamp(22px,6vw,42px);text-align:center;background:#ffffffd9;border:1px solid #e1e7f0;border-radius:24px;box-shadow:0 20px 60px #1f30501c}.brand{font-weight:800;letter-spacing:-.06em}svg{display:block;width:min(100%,220px);height:auto;margin:18px auto}h1{font-size:clamp(1.35rem,5vw,1.8rem);letter-spacing:-.04em}p{color:#66748b;line-height:1.65}a{display:inline-flex;min-height:44px;margin-top:12px;padding:11px 18px;align-items:center;justify-content:center;border-radius:11px;background:#4f62d8;color:#fff;text-decoration:none;font-weight:700}@media(prefers-reduced-motion:reduce){*{scroll-behavior:auto!important;transition:none!important}}</style></head><body><main><div class="brand">Syndra</div><svg viewBox="0 0 160 140" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><circle cx="80" cy="68" r="52" fill="#e9edff"/><path d="M47 61a47 47 0 0 1 66 0M59 73a30 30 0 0 1 42 0M72 85a12 12 0 0 1 16 0" stroke="#6677df" stroke-width="7" stroke-linecap="round"/><path d="m43 111 74-88" stroke="#e26d7a" stroke-width="9" stroke-linecap="round"/><circle cx="80" cy="68" r="62" stroke="#d4dcfa" stroke-width="2"/></svg><h1>Sem conexão</h1><p>O Syndra ainda não foi salvo offline neste dispositivo, ou este arquivo não está disponível aqui. Conecte-se e abra o app para preparar a Biblioteca.</p><a href="/">Tentar novamente</a></main></body></html>`;
  return new Response(html, {
    status: 503,
    headers: { "Content-Type": "text/html; charset=utf-8", "X-Syndra-Offline": "1" }
  });
}

async function networkFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  try {
    const response = await fetch(request);
    if (response.ok) await cache.put(request, response.clone());
    return response;
  } catch (_) {
    const cached = await cache.match(request);
    if (cached) return offlineCopy(cached);
    return new Response(JSON.stringify({ detail: "Este recurso ainda não foi salvo para uso offline." }), {
      status: 503,
      headers: { "Content-Type": "application/json; charset=utf-8", "X-Syndra-Offline": "1" }
    });
  }
}

async function rangeFromCache(request, response) {
  const range = request.headers.get("Range");
  if (!range) return response;
  const match = range.match(/^bytes=(\d*)-(\d*)$/);
  if (!match) return response;
  const data = await response.arrayBuffer();
  const total = data.byteLength;
  let start = match[1] ? Number(match[1]) : Math.max(0, total - Number(match[2]));
  let end = match[2] && match[1] ? Number(match[2]) : total - 1;
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= total || end < start) {
    return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${total}` } });
  }
  end = Math.min(end, total - 1);
  const headers = new Headers(response.headers);
  headers.set("Accept-Ranges", "bytes");
  headers.set("Content-Range", `bytes ${start}-${end}/${total}`);
  headers.set("Content-Length", String(end - start + 1));
  headers.set("X-Syndra-Offline", "1");
  return new Response(data.slice(start, end + 1), { status: 206, statusText: "Partial Content", headers });
}

async function fileFirst(request) {
  const cache = await caches.open(FILE_CACHE);
  const key = new Request(request.url, { method: "GET" });
  const cached = await cache.match(key);
  if (cached) return rangeFromCache(request, offlineCopy(cached));
  try {
    const response = await fetch(request);
    if (response.ok && !request.headers.has("Range")) await cache.put(key, response.clone());
    return response;
  } catch (_) {
    return offlineErrorResponse();
  }
}

async function imageFirst(request) {
  const cache = await caches.open(IMAGE_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (!response.ok) return imagePlaceholderResponse();
    if (response.ok && response.headers.get("X-Syndra-Image-Fallback") !== "1") {
      try {
        await cache.put(request, response.clone());
      } catch (error) {
        console.warn("Não foi possível guardar a imagem no cache offline.", error);
      }
    }
    return response;
  } catch (_) {
    return imagePlaceholderResponse(true);
  }
}

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    const response = await fetch(ROOT_URL, { cache: "reload" });
    if (!response.ok) throw new Error("Não foi possível salvar o app para uso offline.");
    await cache.put(ROOT_URL, response);
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith("syndra-pwa-") && !CACHE_NAMES.includes(key)).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response.ok) {
          const cache = await caches.open(SHELL_CACHE);
          await cache.put(ROOT_URL, response.clone());
        }
        return response;
      } catch (_) {
        const cache = await caches.open(SHELL_CACHE);
        const cached = await cache.match(ROOT_URL);
        return cached ? offlineCopy(cached) : offlineErrorResponse();
      }
    })());
    return;
  }

  if (url.pathname === "/api/file") {
    event.respondWith(fileFirst(request));
  } else if (url.pathname === "/api/proxy-image") {
    event.respondWith(imageFirst(request));
  } else if (["/api/library", "/api/manga", "/api/offline-chapter-pages"].includes(url.pathname)) {
    event.respondWith(networkFirst(request, API_CACHE));
  }
});
