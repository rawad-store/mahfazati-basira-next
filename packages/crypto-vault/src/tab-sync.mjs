/**
 * مزامنة بين التبويبات: قناة واحدة تحمل أحداثًا صغيرة (حفظ / قفل)، مع تجاهل
 * رسائل التبويب نفسه، وإغلاق نظيف عند مغادرة الصفحة.
 *
 * التصميم: لا تُنقل البيانات داخل الرسائل — الرسالة تقول «تغيّر شيء» فقط،
 * والتبويب الآخر يعيد القراءة من الخزنة. كده لا تتضارب نسختان من البيانات.
 */

export function createTabSync({
  channelName = 'mb_tabs_v1',
  onEvent = () => {},
  channelFactory = (name) => (typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(name) : null),
  clientId = Math.random().toString(36).slice(2)
} = {}) {
  let channel = null;
  let closed = false;

  try {
    channel = channelFactory(channelName);
  } catch {
    channel = null;
  }

  if (channel) {
    channel.onmessage = (event) => {
      const data = event?.data;
      if (!data || typeof data !== 'object') return;
      if (data.from === clientId) return; // رسالتنا نحن
      if (closed) return;
      try {
        onEvent({ type: String(data.type || ''), at: Number(data.at) || 0, from: data.from || '' });
      } catch {
        // خطأ في المعالجة لا يجب أن يوقف التبويب
      }
    };
  }

  return {
    get available() {
      return !!channel;
    },
    send(type) {
      if (!channel || closed) return false;
      try {
        channel.postMessage({ type: String(type), at: Date.now(), from: clientId });
        return true;
      } catch {
        return false;
      }
    },
    close() {
      if (closed) return;
      closed = true;
      try {
        if (channel) {
          channel.onmessage = null;
          channel.close();
        }
      } catch {
        // تجاهل
      }
      channel = null;
    }
  };
}
