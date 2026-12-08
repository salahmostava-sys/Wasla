import { useState } from 'react';
import { useToast } from '@shared/hooks/use-toast';
import { useTl } from '@app/i18n/literals';
import { getErrorMessage } from '@services/serviceError';
import { sendEmployeeTelegramTest } from '@services/telegramService';

/** Sends a test notification to the rider's linked Telegram chat and toasts the outcome. */
export function useEmployeeTelegramTest(employeeId: string) {
  const tl = useTl();
  const { toast } = useToast();
  const [testingTelegram, setTestingTelegram] = useState(false);

  const testTelegram = async () => {
    setTestingTelegram(true);
    try {
      const res = await sendEmployeeTelegramTest(employeeId);
      if (res.success) {
        toast({ title: tl('تم الإرسال بنجاح'), description: tl('تم إرسال إشعار تجريبي إلى حساب التليجرام الخاص بالموظف.') });
      } else {
        toast({ title: tl('فشل إرسال الإشعار'), description: res.error || tl('تعذر الإرسال عبر البوت'), variant: 'destructive' });
      }
    } catch (err) {
      toast({ title: tl('خطأ في الاتصال'), description: getErrorMessage(err), variant: 'destructive' });
    } finally {
      setTestingTelegram(false);
    }
  };

  return { testingTelegram, testTelegram };
}
