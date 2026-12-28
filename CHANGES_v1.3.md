# سجل التغييرات — mahfazati-basira-next v1.3 (Audited)

## التاريخ: 2026-12-28

### الإصلاحات والتحسينات المطبّقة
1. **`packages/core-ledger/src/data-quality.mjs`**:
   - توسيع `auditFlowsQuality` ليكتشف تلقائياً: اختلال مجموع المصريين/العرب/الأجانب (`NAT_SUM_IMBALANCE`)، اختلال مجموع المؤسسات/الأفراد (`INST_IND_IMBALANCE`)، وغياب قيمة التداول اليومية (`MISSING_TURNOVER`).
   - إضافة دالة `auditHistoricalBarsQuality(histMap, quotesMap)` لاكتشاف فجوات التواريخ (`HIST_DATE_GAP` مثل فجوة الـ 55 يوماً في `VLMRA`)، اختلاف آخر إغلاق عن `q.prev` (`HIST_PREV_MISMATCH`)، القيم غير الصالحة (`HIST_INVALID_HL`)، وطفرات حجم التداول (`HIST_VOLUME_SPIKE`).
2. **`packages/core-ledger/src/ai-contract.mjs`**:
   - إضافة محوّل `normalizeLegacyAiInsight(legacyObj)` لتحويل مخرجات تقارير الذكاء الاصطناعي القديمة (`executiveVerdict`, `immediateDecisions`, `confidenceLevel`) إلى مخطط `v1.2/v1.3` الصارم مع الحفاظ على منع HTML.
3. **`services/edge-gateway/src/worker.mjs`**:
   - إصلاح فحص حد حجم الطلب (`MAX_AI_BODY_BYTES = 64KB`) ليقيس طول بايتات UTF-8 الفعلية عبر `TextEncoder` بدلاً من `rawBody.length`، مما يحمي البوابة عند إرسال نصوص عربية طويلة.
4. **الاختبارات والتحقق**:
   - تحديث `phase2.test.mjs` و`gateway.test.mjs` لتغطية جميع الفحوصات الجديدة (22/22 اختباراً ناجحاً، 0 مخالفات أمنية).
