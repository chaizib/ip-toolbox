// EdgeOne Makers Edge Functions: same-origin relay for the endpoints used by index.html.
// Upstream pins `Access-Control-Allow-Origin: https://iplark.com`, so a browser-side
// cross-origin fetch fails from any other host. EdgeOne's egress is not Cloudflare's
// Workers range, which is what iplark.com's WAF blocks.
//
// Route: /api/proxy  (POST {url, opts, clientIp} | GET ?url=... | GET ?check=1)

const ALLOW = [
  'iplark.com', 'aapq.net', 'coc.li', 'contabo.net', 'cloudfront.net',
  'cdnetworks.net', 'b-cdn.net', 'cachefly.net', 'cloudflareperf.com',
  'fastly-analytics.com', 'gatix.si', 'gatix.link',
  'ipapi.is', 'ipwho.is', 'ipinfo.io', 'proxycheck.io', 'ipify.org', 'icanhazip.com',
  'myip.la', 'ipip.net', 'itdog.cn', 'skk.moe', 'ip.sb',
  'amazonaws.com', 'claude.ai', 'chatgpt.com', 'grok.com',
  'bmw-afc.com.cn', 'cloudflare.com'
];

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36';

function allowed(raw) {
  let u;
  try { u = new URL(raw); } catch { return null; }
  if (u.protocol !== 'https:') return null;
  const h = u.hostname.toLowerCase();
  if (!ALLOW.some((a) => h === a || h.endsWith('.' + a))) return null;
  return u;
}

export async function proxyCore(target, opts, clientIp, fetchImpl = fetch) {
  const u = allowed(target);
  if (!u) throw new Error('target not allowed');
  const method = (opts && opts.method ? String(opts.method) : 'GET').toUpperCase();
  if (!['GET', 'HEAD', 'POST'].includes(method)) throw new Error('method not allowed');

  const headers = {
    'User-Agent': UA,
    'Accept': '*/*',
    'Referer': 'https://iplark.com/',
    'Origin': 'https://iplark.com'
  };
  const isIplark = u.hostname === 'iplark.com' || u.hostname.endsWith('.iplark.com');
  if (isIplark) headers['Cookie'] = '__v=waf';
  // /ip* endpoints key off the visitor IP. Pass the browser-detected IP through so a
  // same-origin relay does not silently return the edge node's own intelligence data.
  const ip = String(clientIp || '');
  if (isIplark && ip && ip.length <= 64 && /^[\d.:a-fA-F]+$/.test(ip)) {
    headers['X-Forwarded-For'] = ip;
    headers['X-Real-IP'] = ip;
  }
  if (opts && opts.headers) {
    for (const [k, v] of Object.entries(opts.headers)) {
      if (!/^(x-pop|content-type|accept|x-requested-with|referer)$/i.test(k)) continue;
      const val = String(v);
      if (/^referer$/i.test(k)) headers['Referer'] = val;
      else headers[k] = val;
    }
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 6500);
  const init = { method, headers, redirect: 'follow', signal: ctrl.signal };
  if (method === 'POST' && opts && opts.body != null) init.body = String(opts.body);
  try {
    const r = await fetchImpl(u.toString(), init);
    const outHeaders = {};
    r.headers.forEach((v, k) => { outHeaders[k.toLowerCase()] = v; });
    let body = '';
    if (method !== 'HEAD') {
      const t = await r.text();
      body = t.length > 300000 ? t.slice(0, 300000) : t;
    }
    return { status: r.status, ok: r.ok, headers: outHeaders, body };
  } finally {
    clearTimeout(timer);
  }
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
  });
}

export async function onRequestPost(context) {
  const req = context.request;
  let payload = {};
  try { payload = await req.json(); } catch {}
  try {
    const clientIp = payload.clientIp || req.headers.get('x-forwarded-for') || req.headers.get('eo-client-ip') || '';
    return json(await proxyCore(payload.url || '', payload.opts || { method: 'GET' }, clientIp));
  } catch (e) {
    return json({ status: 502, ok: false, headers: {}, body: '', error: String(e && e.message || e) });
  }
}

export async function onRequestGet(context) {
  const url = new URL(context.request.url);
  if (url.searchParams.get('check')) {
    const probes = [
      'https://iplark.com/cdn-cgi/trace',
      'https://iplark.com/iptag',
      'https://iplark.com/ipcategory',
      'https://iplark.com/api/ipradar/asn?asn=9808',
      'https://api.ipapi.is/?q=8.8.8.8',
      'https://ipinfo.io/widget/demo/8.8.8.8'
    ];
    const results = [];
    for (const p of probes) {
      try {
        const r = await proxyCore(p, { method: 'GET' }, '');
        results.push({ url: p, status: r.status, bytes: r.body.length, sample: r.body.slice(0, 160) });
      } catch (e) {
        results.push({ url: p, status: 0, error: String(e && e.message || e) });
      }
    }
    const m = (results[0].sample || '').match(/ip=(.+)/);
    return json({ egress: m ? m[1].trim() : '', results });
  }
  const target = url.searchParams.get('url');
  if (target) {
    try { return json(await proxyCore(target, { method: 'GET' }, '')); }
    catch (e) { return json({ status: 502, ok: false, headers: {}, body: '', error: String(e && e.message || e) }); }
  }
  return json({ ok: true, usage: 'POST {url, opts, clientIp} | GET ?url=... | GET ?check=1' });
}
