# سجل التغييرات — mahfazati-basira-next v1.4 (Audited)

## التاريخ: 2026-12-28

### ما الجديد في v1.4.0
1. **`services/edge-gateway/src/worker.mjs`**:
   - ربط مسار `/api/quotes` بمزوّد أسعار فعلي (`Yahoo Finance chart API`) عبر `fetchLiveQuote` و`normalizeYahooQuote` مع مهلة أمان `5s`، وتخزين مؤقت `Cache-Control: public, max-age=60`، ومعالجة واضحة للأخطاء (`502 QUOTE_FETCH_FAILED`).
   - إمكانية حقن `fetchImpl` للاختبارات الحتمية دون اتصال خارجي.
2. **`apps/mahfazati/` (واجهة محفظتي الجديدة المرتبطة بالخزنة)**:
   - إنشاء `index.html` و`manifest.webmanifest` و`src/styles.css` و`src/app.mjs` بسياسة CSP صارمة (0 `unsafe-inline`، 0 `innerHTML`).
   - ربط مباشر بـ `CryptoVault` + `IndexedDBVaultStore` (`AES-256-GCM` + `PBKDF2 600K`) مع فتح/قفل الخزنة.
   - استيراد وتشفير وحفظ ملفات النسخ الاحتياطية الموحّدة (`importV555UnifiedBackup`) مباشرة من المتصفح، وعرض إجمالي الثروة والذهب والأسهم والزكاة (`calcZakat` + نصاب 85 جم) وجدول المطابقة وفحص جودة التدفقات والشموع التاريخية تلقائياً.
3. **الاختبارات والتحقق**:
   - تحديث `gateway.test.mjs` لتغطية ربط الأسعار الحية ورفض الأسعار غير الصالحة وحالات تعثّر المزوّد (23/23 اختباراً ناجحاً، 0 مخالفات أمنية).
