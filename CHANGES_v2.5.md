# سجل التغييرات — mahfazati-basira-next v2.5 (Audited)

## التاريخ: 2026-12-29

### ما الجديد في v2.5.0 (المرحلة الأولى من نقل محركات الجلب التلقائي من v560 / v298)
1. **حزمة جديدة `packages/market-data/`:**
   - نقل محرك **`fetchFxAndGold`** بنفس سلسلة المصادر الاحتياطية وحدود التحقق المعتمدة في `v560` (TradingView Scanner ← الوسيط `yahoo-proxy.tarek500500.workers.dev` ← Currency-API / ExchangeRate-API / Gold-API) وحساب `gram24Egp`.
   - نقل محرك **`fetchEgyptInflation`** (IMF DataMapper مباشرة أو عبر الوسيط ← World Bank CPI).
   - نقل محرك **`fetchStockQuote`** لجلب أسعار أسهم EGX ومؤشر `^CASE30` عبر Yahoo Chart API مع تحويل الرموز والتحقق من القيم والمهل الزمنية.
2. **اختبارات وحدة كاملة (`market-data.test.mjs`):** 5 اختبارات شاملة تعمل دون اتصال وتغطي جميع المسارات الاحتياطية وقواعد التحقق.
3. **مزامنة الإصدار:** ترقية `package.json` و`/api/health` إلى `2.5.0`.
