# محفظتي وبصيرة — الجيل الجديد (المرحلة 1)

هيكل `pnpm` Monorepo معياري لإعادة بناء منظومة **محفظتي وبصيرة** (`v555 / v296`) وفق معمارية **Local-First** بأعلى معايير الأمان:

## الحزم المنفّذة والمختبرة في المرحلة 1
- **`packages/crypto-vault`**:
  - تشفير `AES-256-GCM` عبر Web Crypto API الأصيل (متصفح + Node.js).
  - اشتقاق مفاتيح `PBKDF2-SHA256` بعدد تكرارات افتراضي `600,000` (مع حدود أمان `100,000`–`5,000,000`).
  - توقيع وسلامة `SHA-256` ومحلل JSON محصّن ضد `Prototype Pollution` (`__proto__`, `constructor`, `prototype`) وبحد حجم آمن `10 MB`.
  - خزنة معاملاتية (`CryptoVault`) بحالة قفل **Fail-Closed** (`corrupt-lock`) تمنع تخطّي القفل عند تلف البيانات، وجاهزة للربط مع **IndexedDB (Dexie)**.
- **`packages/core-ledger`**:
  - ثوابت التوافق الدقيقة مع `v555`: جميع `UNIFIED_KEYS` الـ 38، واستبعاد الأسرار (`mf_daily_ai_key_v1`, `wlt1_lock`) وسجلات الإشعارات (`_notif_log_vN`).
  - محرّك الزكاة المركزي (`NISAB_GOLD_GRAMS = 85`, `OZ_TO_GRAMS = 31.1034768`, نسبة `2.5%`).
  - محوّل استيراد صارم (`v555-importer.mjs`) يتحقق من بصمة `FNV-1a` على `canonicalJson`، ويرفض أي نسخة موحّدة بدون بصمة سلامة (`checksum-missing`)، ويزيل الأسرار، ثم يحوّل البيانات إلى غلاف خزنة مشفّر (`schemaVersion: 3`).

## تشغيل الاختبارات
```bash
npm test
```
