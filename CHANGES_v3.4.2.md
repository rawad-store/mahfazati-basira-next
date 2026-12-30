# mahfazati-basira-next v3.4.2 — إصلاح توقف التمرير على الموبايل

## العطل
الصفحة ما بتتحركش باللمس في أي تطبيق من الخمسة (البوابة / محفظتي / بصيرة / اليومي / اليومي-البوابة) على الموبايل، والمحتوى بيتقطع تحت.

## السبب
قاعدة أُضيفت في v3.4.0 داخل `packages/ui-kit/src/design-system.css`:
```css
html, body { overscroll-behavior-y: contain; }
```
تطبيق `overscroll-behavior` على جذر الصفحة (html/body) بيقفل سلسلة التمرير على متصفحات موبايل معينة (سفاري iOS وWebView)، خصوصًا مع وجود `overflow-x: hidden` — فالتمرير باللمس بيتوقف تمامًا بينما `window.scrollTo` البرمجي بيفضل شغال.

## الإصلاح
- شيل القاعدة من `html` و`body` نهائيًا.
- منع السحب لإعادة التحميل اتحفظ على عناصر التحكم بس (`.mb-update-bar`, `.bottom-nav`) مش على جذر الصفحة.
- `-webkit-tap-highlight-color: transparent` فضل على `body`.

## التحقق
- `npm test`: 115/115 · `audit:security`: 40 ملف، 0 مخالفات · `npm run build`: 49 ملف.
- على الخمس صفحات: `document.scrollingElement.scrollHeight` بقى أكبر من ارتفاع الشاشة (≈3,000px مقابل 844) والتمرير البرمجي بيشتغل، ومفيش أي عنصر بيقص المحتوى (`overflow:hidden` مع scrollHeight أكبر)، ومفيش طبقة ثابتة بتغطي الشاشة، و`touch-action` على الجسم `auto`.
- `overscroll-behavior-y` على `html/body` بقى `auto` في الخمس صفحات.
- الإصدار في `package.json` وشارة الصفحات بقى `v3.4.2`.
