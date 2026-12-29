# سجل التغييرات — mahfazati-basira-next v2.3 (Audited)

## التاريخ: 2026-12-29

### إصلاحات المراجعة الشاملة لـ v2.2
1. **`services/edge-gateway/src/worker.mjs`**:
   - إصلاح خطأ `ReferenceError: crypto is not defined` في `sameSecret()` على Node 18 عبر استيراد بديل `webcrypto` متوافق مع Node 18 و20+ وCloudflare Workers.
   - إضافة ترويسة `Authorization` إلى `Access-Control-Allow-Headers` حتى لا يُرفض طلب `OPTIONS` المسبق من المتصفح عند إرسال `APP_TOKEN`.
   - تحديث رقم الإصدار في `/api/health` إلى `2.3.0`.
2. **`scripts/build.mjs`**:
   - استبدال `import.meta.dirname` و`e.parentPath` بـ `fileURLToPath` ودالة `walkFiles()` ليعمل `npm run build` بسلاسة على Node 18 و20 و22.
3. **`package.json` و`DEPLOYMENT.md`**:
   - مزامنة رقم الإصدار إلى `2.3.0` (كان عالقاً عند `1.5.0`).
   - توثيق أمر `npx wrangler secret put APP_TOKEN` المطلوب لمسار الذكاء الاصطناعي.
4. **الاختبارات والتحقق**:
   - إضافة اختبار `CORS preflight allows Authorization header` (اجتياز **44/44** اختباراً و**0 مخالفات أمنية** عبر 28 ملفاً وبناء `dist` بنجاح).
