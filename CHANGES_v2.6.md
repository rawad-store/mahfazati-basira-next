# سجل التغييرات — mahfazati-basira-next v2.6 (Audited)

## التاريخ: 2026-12-29

### ما الجديد في v2.6.0 (المرحلة الثانية من نقل محركات الجلب التلقائي من v560 / v298)
1. **وحدة تدفقات البورصة المصرية `packages/market-data/src/flows.mjs`:**
   - إضافة دوال **`normalizeFlowSession`** و**`mergeFlowSessions`** و**`summarizeFlows`** و**`classifyFlowSession`** المتوافقة مع بنية وتصنيفات `v560 / v298` (شراء مؤسسي قوي، ضغط بيعي مؤسسي، تجميع أجنبي، بيع أجنبي، جلسة متوازنة).
   - تغطية كاملة باختبارات الوحدة (`flows.test.mjs`).
2. **ربط التحديث المباشر داخل واجهة «محفظتي» (`apps/mahfazati/`):**
   - إضافة زر **«تحديث الدولار والذهب» (`#refreshMarketBtn`)** المرتبط مباشرة بـ `fetchFxAndGold` مع حفظ التحديث داخل الخزنة المشفّرة (`wlt1`) وإعادة حساب أساس الزكاة تلقائياً ودعم زر التراجع (`undo`).
   - تحديث `Content-Security-Policy` (`connect-src`) للسماح فقط بمصادر الأسعار الموثوقة دون أي `unsafe-inline` أو `unsafe-eval`.
3. **مزامنة الإصدار:** ترقية `package.json` و`/api/health` إلى `2.6.0`.
