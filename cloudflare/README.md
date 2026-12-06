# EASY CHAT على Cloudflare

واجهة شات شبيهة بـChatGPT + باك اند كامل على Cloudflare Worker واحد، مع رصيد مدفوع للعميل.

## الملفات
- `src/index.js` — الباك اند: شات، رصيد، طلبات شراء، لوحة إدارة.
- `public/index.html` — الواجهة (شات، محادثات جانبية، شريط رصيد).
- `wrangler.toml` — الإعدادات.

## التشغيل (4 أوامر)
```bash
npm i -g wrangler
wrangler login
wrangler kv namespace create CREDITS     # انسخ id وضعه في wrangler.toml
wrangler secret put AI_KEY               # مفتاح SovereignEG أو أي OpenAI-compatible
wrangler secret put ADMIN_PASSWORD       # كلمة سر لوحة الإدارة
wrangler deploy
```

بعد النشر هيطلعلك رابط زي: `https://easy-chat.<account>.workers.dev`

## المسارات
- `POST /api/chat` — {messages, phone} بيرد ويخصم رسالة من رصيد الرقم.
- `POST /api/balance` — {phone} الرصيد.
- `POST /api/credit/request` — {phone, ref} طلب شراء باقة بعد التحويل.
- `POST /api/admin/pending` — {password} الطلبات المعلقة.
- `POST /api/admin/approve` — {password, id} تفعيل 50 رسالة.
- `POST /api/admin/add` — {password, phone, credits} إضافة يدوية.
- `GET /api/price` — السعر والمحفظة.

## الدومين
من لوحة Cloudflare: Workers & Pages → easy-chat → Settings → Domains & Routes → Add custom domain.

## نشر تلقائي مع كل push (اختياري)
انسخ `ci/cloudflare.yml` إلى `.github/workflows/cloudflare.yml` في الريبو،
ثم من GitHub → Settings → Secrets and variables → Actions أضف:
- `CLOUDFLARE_API_TOKEN` (صلاحية Workers Scripts: Edit + Workers KV Storage: Edit)
- `CLOUDFLARE_ACCOUNT_ID`
- `CLOUDFLARE_KV_ID` (ناتج `wrangler kv namespace create CREDITS`)
