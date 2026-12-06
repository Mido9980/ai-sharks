// AI Sharks API gateway — Cloudflare Worker.
// One stable API URL for every frontend (Netlify, GitHub Pages, Cloudflare Pages, custom domain).
// It proxies to the existing Base44 functions, so there is no logic to duplicate or drift.

const UPSTREAM = 'https://shark-vision-labs.base44.app/functions';

// Any origin on these hosts is allowed; add your own domains here.
const ALLOW_HOSTS = [
  'ai-sharks.netlify.app',
  'mido9980.github.io',
  'aisharks.app',
  'www.aisharks.app',
  'localhost',
  '127.0.0.1',
];

const ROUTES = {
  '/api/chat': 'sharkTenant',      // tenant agents (chat.html)
  '/api/assistant': 'gptChat',     // EASY AI (gpt.html)
  '/api/credit': 'sharkCredit',    // prepaid credits
  '/api/admin': 'sharkAdmin',      // owner panel
  '/api/keys': 'sharkKeys',        // key vault
  '/api/paymob': 'paymobPay',      // card checkout
  '/api/user': 'sharkUser',        // accounts (if enabled)
};

function allowed(origin) {
  if (!origin) return '';
  try {
    const h = new URL(origin).hostname;
    if (ALLOW_HOSTS.includes(h)) return origin;
    if (/\.netlify\.app$/.test(h) || /\.pages\.dev$/.test(h) || /\.github\.io$/.test(h) || /\.vercel\.app$/.test(h)) return origin;
  } catch (_) {}
  return '';
}

function corsHeaders(origin) {
  const ok = allowed(origin);
  return {
    'Access-Control-Allow-Origin': ok || ALLOW_HOSTS[0] ? ('https://' + ALLOW_HOSTS[0]) : '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
  };
}

const json = (data, status, origin) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders(origin), 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const url = new URL(request.url);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }

    if (url.pathname === '/api/health') {
      return json({ ok: true, service: 'ai-sharks-gateway', time: new Date().toISOString() }, 200, origin);
    }

    const fn = ROUTES[url.pathname];
    if (!fn) return json({ ok: false, error: 'route_not_found', routes: Object.keys(ROUTES) }, 404, origin);

    const bodyText = request.method === 'POST' ? await request.text() : '';
    let body = {};
    if (bodyText) {
      try { body = JSON.parse(bodyText); } catch (_) { return json({ ok: false, error: 'bad_json' }, 400, origin); }
    }

    const target = UPSTREAM + '/' + fn + (request.method === 'GET' ? '?' + url.searchParams.toString() : '');
    const init = {
      method: request.method === 'GET' ? 'GET' : 'POST',
      headers: { 'Content-Type': 'application/json', 'Origin': allowed(origin) || 'https://ai-sharks.netlify.app' },
      cf: { cacheTtl: 0 },
    };
    if (request.method === 'POST') init.body = JSON.stringify(body);

    try {
      const res = await fetch(target, init);
      const text = await res.text();
      return new Response(text, {
        status: res.status,
        headers: { ...corsHeaders(origin), 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
      });
    } catch (e) {
      return json({ ok: false, error: 'upstream_unreachable' }, 502, origin);
    }
  },
};
