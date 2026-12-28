interface AssetFetcher {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
}

interface Env {
  ASSETS: AssetFetcher;
  UPSTREAM_RAW_BASE: string;
  EDGE_CACHE_TTL_SECONDS: string;
}

interface LiveAssetResult {
  body: string;
  contentType: string;
  source: 'github-live' | 'worker-assets-fallback';
  status: number;
}

const LIVE_PUBLIC_PATHS: Record<string, string> = {
  '/data/atlas.json': 'application/json; charset=utf-8',
  '/data/stack.json': 'application/json; charset=utf-8',
  '/data/countries.geojson': 'application/geo+json; charset=utf-8',
  '/data/assets.geojson': 'application/geo+json; charset=utf-8',
  '/feed.xml': 'application/rss+xml; charset=utf-8',
  '/llms.txt': 'text/plain; charset=utf-8',
};

const UPSTREAM_TIMEOUT_MS = 4000;

function parseTtl(raw: string | undefined): number {
  const n = Number(raw);
  return Number.isFinite(n) && n >= 60 ? Math.floor(n) : 600;
}

function isValidPayload(pathname: string, body: string): boolean {
  const trimmed = body.trimStart();
  if (!trimmed) return false;
  if (pathname.endsWith('.json') || pathname.endsWith('.geojson')) {
    return trimmed.startsWith('{') || trimmed.startsWith('[');
  }
  if (pathname.endsWith('.xml')) {
    return trimmed.startsWith('<');
  }
  return true;
}

async function fetchLiveOrAsset(
  pathname: string,
  request: Request,
  env: Env
): Promise<LiveAssetResult | null> {
  const contentType = LIVE_PUBLIC_PATHS[pathname];
  if (!contentType) return null;

  const base = (env.UPSTREAM_RAW_BASE || '').replace(/\/+$/, '');
  const ttl = parseTtl(env.EDGE_CACHE_TTL_SECONDS);

  if (base) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
    try {
      const upstreamRes = await fetch(`${base}${pathname}`, {
        headers: { 'User-Agent': 'ai-power-atlas-worker/1.0' },
        signal: controller.signal,
        cf: { cacheTtl: ttl, cacheEverything: true },
      } as RequestInit);

      if (upstreamRes.ok) {
        const body = await upstreamRes.text();
        if (isValidPayload(pathname, body)) {
          return { body, contentType, source: 'github-live', status: 200 };
        }
      }
    } catch {
      // Fall through cleanly to bundled static asset
    } finally {
      clearTimeout(timer);
    }
  }

  const assetUrl = new URL(request.url);
  assetUrl.pathname = pathname;
  const assetRes = await env.ASSETS.fetch(new Request(assetUrl.toString(), { method: 'GET' }));
  if (!assetRes.ok) {
    return null;
  }
  const body = await assetRes.text();
  return {
    body,
    contentType: assetRes.headers.get('Content-Type') || contentType,
    source: 'worker-assets-fallback',
    status: assetRes.status,
  };
}

function buildLiveHeaders(contentType: string, source: string, ttl: number): Headers {
  const cacheControl =
    source === 'github-live'
      ? `public, max-age=300, s-maxage=${ttl}, stale-while-revalidate=3600`
      : 'public, max-age=300';
  return new Headers({
    'Content-Type': contentType,
    'Cache-Control': cacheControl,
    'Access-Control-Allow-Origin': '*',
    'X-Atlas-Source': source,
  });
}

async function handleHealth(request: Request, env: Env): Promise<Response> {
  const ttl = parseTtl(env.EDGE_CACHE_TTL_SECONDS);
  const [atlasRes, stackRes] = await Promise.all([
    fetchLiveOrAsset('/data/atlas.json', request, env),
    fetchLiveOrAsset('/data/stack.json', request, env),
  ]);

  let atlasMeta: Record<string, unknown> = { source: atlasRes?.source ?? 'unavailable' };
  if (atlasRes) {
    try {
      const parsed = JSON.parse(atlasRes.body) as {
        as_of_ts?: string;
        stats?: { adoptionEconomies?: number; recentEvents?: number };
      };
      atlasMeta = {
        source: atlasRes.source,
        as_of_ts: parsed.as_of_ts ?? null,
        economies: parsed.stats?.adoptionEconomies ?? null,
        events: parsed.stats?.recentEvents ?? null,
      };
    } catch {
      atlasMeta = { source: atlasRes.source, error: 'parse_failed' };
    }
  }

  let stackMeta: Record<string, unknown> = { source: stackRes?.source ?? 'unavailable' };
  if (stackRes) {
    try {
      const parsed = JSON.parse(stackRes.body) as {
        generatedAt?: string;
        layers?: unknown[];
      };
      stackMeta = {
        source: stackRes.source,
        generatedAt: parsed.generatedAt ?? null,
        layers: Array.isArray(parsed.layers) ? parsed.layers.length : null,
      };
    } catch {
      stackMeta = { source: stackRes.source, error: 'parse_failed' };
    }
  }

  const payload = {
    ok: Boolean(atlasRes && stackRes),
    worker: 'ai-power-atlas',
    upstream: env.UPSTREAM_RAW_BASE,
    edgeCacheTtlSeconds: ttl,
    atlas: atlasMeta,
    stack: stackMeta,
  };

  return new Response(request.method === 'HEAD' ? null : JSON.stringify(payload, null, 2), {
    status: payload.ok ? 200 : 503,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': '*',
    },
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;

    if (pathname === '/api/health') {
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
      }
      return handleHealth(request, env);
    }

    if (pathname in LIVE_PUBLIC_PATHS) {
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
      }
      const ttl = parseTtl(env.EDGE_CACHE_TTL_SECONDS);
      const res = await fetchLiveOrAsset(pathname, request, env);
      if (!res) {
        return new Response('Not Found', { status: 404 });
      }
      return new Response(request.method === 'HEAD' ? null : res.body, {
        status: res.status,
        headers: buildLiveHeaders(res.contentType, res.source, ttl),
      });
    }

    if (pathname.startsWith('/data/') || pathname.startsWith('/api/')) {
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
      }
    }

    return env.ASSETS.fetch(request);
  },
};
