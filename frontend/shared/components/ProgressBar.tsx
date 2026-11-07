import { useEffect, useRef, useSyncExternalStore } from 'react';
import { useNavigation } from 'react-router-dom';
import { getPendingChunkLoadCount, subscribePendingChunkLoads } from '@shared/lib/pendingChunkLoads';
import NProgress from 'nprogress';
import 'nprogress/nprogress.css';

// تخصيص شكل الشريط ليتناسب مع التصميم
NProgress.configure({ showSpinner: false, minimum: 0.15, easing: 'ease', speed: 400 });

/**
 * ProgressBar — شريط تحميل أعلى الصفحة يتفعّل تلقائياً عند التنقل بين الصفحات.
 * ضع المكون داخل <RouterProvider> مرة واحدة.
 */
export function ProgressBar() {
  const navigation = useNavigation();
  // The app has no route loaders, so navigation never reaches 'loading' on its own; the
  // wait the user actually sees is a lazy page chunk downloading.
  const pendingChunks = useSyncExternalStore(subscribePendingChunkLoads, getPendingChunkLoadCount, () => 0);
  const isLoading = navigation.state === 'loading' || pendingChunks > 0;
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    if (isLoading) {
      NProgress.start();
    } else {
      // تأخير بسيط قبل الإخفاء لضمان ظهوره للحظة قصيرة
      timerRef.current = setTimeout(() => {
        NProgress.done();
        timerRef.current = null;
      }, 120);
    }

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [isLoading]);

  return null;
}
