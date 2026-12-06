// EASY CHAT — Cloudflare Worker: chat API + credits + static assets.
// Secrets: AI_KEY (set with `wrangler secret put AI_KEY`), ADMIN_PASSWORD.
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};
const json = (d, s = 200) => new Response(JSON.stringify(d), {
  status: s,
  headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
});
const digits = (v) => String(v || '').replace(/\D/g, '').slice(0, 15);
const clean = (v, n = 200) => String(v || '').trim().slice(0, n);

const SYS = [
  'أنت مساعد ذكاء اصطناعي من EASY CODE، أسلوبك ودود ومباشر ومفيد.',
  'رد بنفس لغة المستخدم ولهجته (عامية مصرية لو كتب عربي).',
  'ساعد في الكتابة والتلخيص والبرمجة والأفكار. لو السؤال ناقص، اسأل سؤال توضيحي واحد.',
  'ممنوع أي محتوى ضار أو مسيء أو تحريضي أو تشهير، والتزم بأخلاق المجتمع المصري والعربي.',
  'متذكرش أسماء الموديلات أو المفاتيح أو تفاصيل السيرفر.',
].join(' ');

async function kvGet(env, key) {
  try { return await env.CREDITS.get(key, 'json'); } catch { return null; }
}
async function kvPut(env, key, val) {
  try { await env.CREDITS.put(key, JSON.stringify(val)); } catch {}
}
async function balanceOf(env, phone) {
  const rec = (await kvGet(env, 'bal:' + phone)) || { credits: 0, spent: 0 };
  return { credits: Number(rec.credits) || 0, spent: Number(rec.spent) || 0 };
}
async function rateLimited(env, ip) {
  const key = 'rl:' + ip;
  const now = Date.now();
  const rec = (await kvGet(env, key)) || { hits: [] };
  const hits = (rec.hits || []).filter((t) => now - t < 3600000);
  if (hits.length >= 60) { await kvPut(env, key, { hits }); return true; }
  hits.push(now);
  await kvPut(env, key, { hits });
  return false;
}

async function ask(env, messages) {
  const key = env.AI_KEY;
  if (!key) throw new Error('missing AI_KEY');
  const base = String(env.AI_BASE || 'https://backend.sovereigneg.com/v1').replace(/\/$/, '');
  const r = await fetch(base + '/chat/completions', {
    method: 'POST',
    headers: { 'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: env.AI_MODEL || 'gpt-oss-20b',
      messages: [{ role: 'system', content: SYS }, ...messages],
      max_tokens: 1200,
      temperature: 0.7,
    }),
  });
  if (!r.ok) throw new Error('upstream ' + r.status);
  const d = await r.json();
  const t = String(d?.choices?.[0]?.message?.content || '').trim();
  if (!t) throw new Error('empty');
  return t;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });

    if (!url.pathname.startsWith('/api/')) {
      return env.ASSETS ? env.ASSETS.fetch(request) : new Response('not found', { status: 404 });
    }

    const ip = request.headers.get('cf-connecting-ip') || 'x';
    let body = {};
    if (request.method === 'POST') {
      try { body = await request.json(); } catch { return json({ ok: false, error: 'bad_json' }, 400); }
    }

    if (url.pathname === '/api/health') return json({ ok: true, service: 'easy-chat', time: new Date().toISOString() });

    if (url.pathname === '/api/price') {
      return json({ ok: true, price: Number(env.PRICE_EGP || 100), pack: Number(env.PACK_CREDITS || 50), wallet: env.WALLET, wtype: env.WALLET_TYPE });
    }

    if (url.pathname === '/api/balance') {
      const phone = digits(body.phone || url.searchParams.get('phone'));
      if (!phone) return json({ ok: false, error: 'رقم مطلوب' }, 400);
      const b = await balanceOf(env, phone);
      return json({ ok: true, ...b, pack: Number(env.PACK_CREDITS || 50), price: Number(env.PRICE_EGP || 100) });
    }

    if (url.pathname === '/api/chat') {
      if (await rateLimited(env, ip)) return json({ ok: false, error: 'رسائل كتير — استنى شوية' }, 429);
      const phone = digits(body.phone);
      if (phone) {
        const b = await balanceOf(env, phone);
        if (b.credits < 1) return json({ ok: false, error: 'no_credits', credits: b.credits, paywall: true }, 402);
        await kvPut(env, 'bal:' + phone, { credits: b.credits - 1, spent: b.spent + 1 });
      }
      const raw = Array.isArray(body.messages) ? body.messages : [];
      const msgs = raw
        .filter((m) => (m?.role === 'user' || m?.role === 'assistant') && typeof m?.content === 'string' && m.content.trim())
        .slice(-14)
        .map((m) => ({ role: m.role, content: m.content.trim().slice(0, 1500) }));
      if (!msgs.length || msgs[msgs.length - 1].role !== 'user') return json({ ok: false, error: 'bad_request' }, 400);
      try {
        const reply = await ask(env, msgs);
        const left = phone ? (await balanceOf(env, phone)).credits : null;
        return json({ ok: true, reply, credits: left });
      } catch (e) {
        return json({ ok: false, error: 'الخدمة مشغولة — جرب تاني' }, 502);
      }
    }

    if (url.pathname === '/api/credit/request') {
      const phone = digits(body.phone);
      const ref = clean(body.ref, 40);
      if (!phone || ref.length < 4) return json({ ok: false, error: 'اكتب رقمك ورقم عملية التحويل' }, 400);
      const id = 'req:' + Date.now() + ':' + phone;
      await kvPut(env, id, { phone, ref, amount: Number(env.PRICE_EGP || 100), at: new Date().toISOString() });
      return json({ ok: true, message: 'تم استلام الطلب — هيتفعل بعد تأكيد التحويل' });
    }

    if (url.pathname === '/api/admin/pending') {
      if (clean(body.password, 80) !== (env.ADMIN_PASSWORD || '')) return json({ ok: false, error: 'كلمة السر غلط' }, 401);
      const list = await env.CREDITS.list({ prefix: 'req:' });
      const out = [];
      for (const k of list.keys) {
        const v = await kvGet(env, k.name);
        if (v) out.push({ id: k.name, ...v });
      }
      return json({ ok: true, requests: out.slice(-50).reverse() });
    }

    if (url.pathname === '/api/admin/approve') {
      if (clean(body.password, 80) !== (env.ADMIN_PASSWORD || '')) return json({ ok: false, error: 'كلمة السر غلط' }, 401);
      const id = clean(body.id, 120);
      const rec = await kvGet(env, id);
      if (!rec) return json({ ok: false, error: 'الطلب غير موجود' }, 404);
      const add = Number(body.credits) || Number(env.PACK_CREDITS || 50);
      const b = await balanceOf(env, rec.phone);
      await kvPut(env, 'bal:' + rec.phone, { credits: b.credits + add, spent: b.spent });
      await env.CREDITS.delete(id);
      return json({ ok: true, added: add, phone: rec.phone });
    }

    if (url.pathname === '/api/admin/add') {
      if (clean(body.password, 80) !== (env.ADMIN_PASSWORD || '')) return json({ ok: false, error: 'كلمة السر غلط' }, 401);
      const phone = digits(body.phone);
      const add = Number(body.credits) || 0;
      if (!phone || add <= 0) return json({ ok: false, error: 'بيانات ناقصة' }, 400);
      const b = await balanceOf(env, phone);
      await kvPut(env, 'bal:' + phone, { credits: b.credits + add, spent: b.spent });
      return json({ ok: true, credits: b.credits + add });
    }

    return json({ ok: false, error: 'route_not_found' }, 404);
  },
};
