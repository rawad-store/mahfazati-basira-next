# دليل التشغيل والنشر والترحيل — محفظتي وبصيرة (الجيل الجديد)

## 1. التحقق المحلي قبل أي نشر
يتطلب Node.js 18 أو أحدث فقط (بلا اعتماديات خارجية في هذه المرحلة):
```bash
npm test
npm run audit:security
```

## 2. نشر بوابة الذكاء الاصطناعي والأسعار (`services/edge-gateway`)
1. عدّل `ALLOWED_ORIGINS` داخل `services/edge-gateway/wrangler.toml` ليشمل نطاق تطبيقك الفعلي فقط.
2. احفظ مفتاح Gemini كسرّ مشفّر داخل Cloudflare (لا تضعه في المتصفح أو المستودع):
   ```bash
   cd services/edge-gateway
   npx wrangler secret put GEMINI_API_KEY
   npx wrangler secret put APP_TOKEN   # 32+ random characters
   npx wrangler deploy
   ```
3. تحقق من الصحة عبر: `GET https://<your-worker-url>/api/health`.

## 3. الترحيل الآمن من نسخة `v555` الحالية (صفر فقدان بيانات)
1. صدّر نسخة احتياطية موحّدة من تطبيقك الحالي (`mahfazati_basira_daily_unified`).
2. مرّر الملف إلى `importV555UnifiedBackup()` داخل `packages/core-ledger`:
   - يرفض أي ملف بدون بصمة `checksum` (`checksum-missing`).
   - يتحقق من بصمة `FNV-1a` على `canonicalJson`.
   - يجرّد الأسرار (`mf_daily_ai_key_v1`, `wlt1_lock`) وسجلات الإشعارات تلقائيًا.
3. احفظ النتيجة داخل `CryptoVault.saveEncrypted()` (`AES-256-GCM` + `PBKDF2 600K`).

## 4. التحسين المستمر
- كل `push` أو `pull_request` يمر عبر `.github/workflows/ci-next.yml` الذي يرفض الدمج فورًا إذا فشل أي اختبار حسابي أو أمني أو ظهر أي `unsafe-inline` / `innerHTML` / مفتاح سري في الكود.
- عند إضافة صفحات جديدة (`mahfazati`، `basira`، `daily`)، أضفها بنفس سياسة CSP الصارمة ونفس أسلوب البناء عبر `createElement` و`textContent`.

## النشر (v2.2)

`npm run build` ثم انشر مجلد `dist` وحده. ملف `_headers` يعمل على Cloudflare Pages، ولا يعمل على GitHub Pages.
