# سجل التغييرات — mahfazati-basira-next v1.5 (Audited)

## التاريخ: 2026-12-28

### ما الجديد في v1.5.0
1. **`apps/basira/` (واجهة بصيرة الجديدة):**
   - إضافة `index.html` و`manifest.webmanifest` و`src/styles.css` و`src/app.mjs` بسياسة CSP صارمة (0 `unsafe-inline`، 0 `innerHTML`).
   - قراءة مباشرة من خزنة `CryptoVault` المشفّرة وعرض جدول المراكز المفتوحة (`MV`, `P&L %`, `Weight %` وتنبيهات التركّز) وتقارير جودة التدفقات والشموع التاريخية.
2. **`apps/daily/` (واجهة المستشار اليومي الجديدة):**
   - إضافة `index.html` و`manifest.webmanifest` و`src/styles.css` و`src/app.mjs` بسياسة CSP صارمة.
   - عرض آمن لتوصيات الذكاء الاصطناعي عبر `normalizeLegacyAiInsight` دون أي HTML خام، ومؤشر أداء نافذة البورصة (`computeAlphaWindow`)، ومراقبة حداثة المزامنة (`auditSyncFreshness`).
3. **توحيد التنقّل بين التطبيقات (`apps/hub/`):**
   - إضافة روابط تنقّل مباشرة بين البوابة ومحفظتي وبصيرة واليومي.
