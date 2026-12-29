# سجل التغييرات — mahfazati-basira-next v2.7.1 (Final)

## التاريخ: 2026-12-29

### ما الجديد في v2.7.1
1. **إضافة النشر التلقائي إلى GitHub Pages (`.github/workflows/pages.yml`):**
   - يشغّل `npm run verify` و`npm run build` تلقائياً عند كل دفع إلى `main`، وينشر مجلد `dist/` مباشرة عبر `actions/upload-pages-artifact@v3` و`actions/deploy-pages@v4`.
   - يضمن صحة جميع مسارات `manifest.webmanifest` و`register-sw.mjs` والأيقونات و`sw.js` للعمل الكامل على الهاتف (**PWA**).
2. **مزامنة الإصدار:** ترقية `package.json` و`/api/health` إلى `2.7.1`.
