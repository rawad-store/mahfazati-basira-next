// قفل بعد مدة خمول. يعتمد على الوقت الفعلي لأن المؤقتات تتباطأ في الخلفية.
export function createAutoLock({ onLock, timeoutMs = 5 * 60_000, now = Date.now, every = setInterval, cancel = clearInterval }) {
  let last = null;
  let timer = null;
  const stop = () => { if (timer !== null) cancel(timer); timer = null; last = null; };
  const check = () => {
    if (last === null || now() - last < timeoutMs) return false;
    stop();
    onLock();
    return true;
  };
  return {
    start() { stop(); last = now(); timer = every(check, 1000); },
    touch() { if (last !== null && !check()) last = now(); },
    check,
    stop
  };
}
