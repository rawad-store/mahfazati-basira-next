// تسجيل Service Worker مع شريط واضح «نسخة جديدة جاهزة — تحديث الآن» (متوافق مع CSP الصارمة)
if ('serviceWorker' in navigator) {
  let reloading = false;

  const showUpdateBar = (worker) => {
    if (!worker || document.getElementById('mbUpdateBar')) return;
    const bar = document.createElement('div');
    bar.id = 'mbUpdateBar';
    bar.className = 'mb-update-bar';
    bar.setAttribute('role', 'status');
    bar.setAttribute('aria-live', 'polite');

    const msg = document.createElement('span');
    msg.className = 'mb-update-text';
    msg.textContent = 'نسخة جديدة جاهزة للتثبيت';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'mb-update-btn';
    btn.textContent = 'تحديث الآن';
    btn.addEventListener('click', () => {
      btn.disabled = true;
      btn.textContent = 'جارٍ التحديث…';
      try { worker.postMessage({ type: 'SKIP_WAITING' }); } catch { location.reload(); }
    });

    bar.append(msg, btn);
    document.body.appendChild(bar);
  };

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading) return;
    reloading = true;
    location.reload();
  });

  navigator.serviceWorker.register(new URL('./sw.js', import.meta.url), { updateViaCache: 'none' }).then((reg) => {
    if (reg.waiting && navigator.serviceWorker.controller) showUpdateBar(reg.waiting);

    reg.addEventListener('updatefound', () => {
      const installing = reg.installing;
      if (!installing) return;
      installing.addEventListener('statechange', () => {
        if (installing.state === 'installed' && navigator.serviceWorker.controller) {
          showUpdateBar(installing);
        }
      });
    });

    let lastCheck = Date.now();
    const checkUpdate = () => {
      if (Date.now() - lastCheck < 60_000) return;
      lastCheck = Date.now();
      reg.update().catch(() => {});
    };
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') checkUpdate();
    });
    window.addEventListener('pageshow', checkUpdate);
  }).catch(() => {});
}
