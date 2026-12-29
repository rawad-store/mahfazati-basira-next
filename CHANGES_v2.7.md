# سجل التغييرات — mahfazati-basira-next v2.7 (Audited)

## التاريخ: 2026-12-29

### ما الجديد في v2.7.0 (المرحلة الثالثة: ربط الأسهم والتدفقات داخل «بصيرة»)
1. **تحديث أسعار الأسهم الحية داخل `apps/basira/`:**
   - إضافة زر **«تحديث أسعار الأسهم» (`#refreshStocksBtn`)** المرتبط مباشرة بـ `fetchStockQuote` لجلب أحدث أسعار جميع المراكز المفتوحة وحفظها داخل الخزنة المشفّرة (`basira_egx_state_v1`) ومزامنة إجمالي القيمة السوقية (`wlt1.man.sm` وتاريخ `sd`) تلقائياً مع دعم زر التراجع (`undo`).
2. **ملخص وتصنيف تدفقات السوق داخل `#flowsPanel`:**
   - عرض صافي آخر 10 جلسات (أجانب / مؤسسات / مصريون) عبر `summarizeFlows` وتصنيف آخر جلسة عبر `classifyFlowSession`.
3. **تشديد `CSP`:** تحديث `connect-src` في `apps/basira/index.html` للسماح فقط بـ `yahoo-proxy.tarek500500.workers.dev` و`query1.finance.yahoo.com` دون أي `unsafe-inline` أو `unsafe-eval`.
4. **مزامنة الإصدار:** ترقية `package.json` و`/api/health` إلى `2.7.0`.
