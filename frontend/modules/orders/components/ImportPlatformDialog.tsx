import { useEffect, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@shared/components/ui/dialog';
import { Button } from '@shared/components/ui/button';
import { RadioGroup, RadioGroupItem } from '@shared/components/ui/radio-group';
import type { App } from '@modules/orders/types';
import { useTl } from '@app/i18n/literals';

type Props = Readonly<{
  open: boolean;
  apps: App[];
  onConfirm: (appId: string | undefined) => void;
  onCancel: () => void;
}>;

export function ImportPlatformDialog({ open, apps, onConfirm, onCancel }: Readonly<Props>) {
  const tl = useTl();
  const [selectedApp, setSelectedApp] = useState<string>('all');

  useEffect(() => {
    if (!open) return;
    setSelectedApp('all');
  }, [open]);

  useEffect(() => {
    if (selectedApp === 'all') return;
    if (apps.some((app) => app.id === selectedApp)) return;
    setSelectedApp('all');
  }, [apps, selectedApp]);

  const handleConfirm = () => {
    onConfirm(selectedApp === 'all' ? undefined : selectedApp);
  };

  return (
    <Dialog open={open} onOpenChange={(isOpen) => !isOpen && onCancel()}>
      <DialogContent className="sm:max-w-md" dir="rtl">
        <DialogHeader>
          <DialogTitle>{tl('اختر المنصة المستهدفة')}</DialogTitle>
          <DialogDescription>
            {tl('اختر المنصة التي سيتم رفع الطلبات عليها. إذا كانت المنصة هجينة فسيتم استكمال جزء الدوام من صفحة الشفتات، أما هنا فهذه النافذة مخصصة لرفع الطلبات فقط.')}
          </DialogDescription>
        </DialogHeader>
        <div className="py-4">
          <RadioGroup value={selectedApp} onValueChange={setSelectedApp}>
            <RadioGroupItem value="all" className="flex min-h-11 cursor-pointer items-center gap-2 font-medium mb-3">
              <span>{tl('جميع المنصات (السلوك القديم)')}</span>
            </RadioGroupItem>
            {apps.map((app) => (
              <RadioGroupItem
                key={app.id}
                value={app.id}
                className="flex min-h-11 w-full max-w-none cursor-pointer items-center gap-2 mb-2 rounded-md border px-3 py-2"
              >
                <span className="flex items-center gap-2">
                  {app.logo_url && (
                    <img src={app.logo_url} width={20} height={20} className="w-5 h-5 rounded-full object-cover" alt="" />
                  )}
                  <span>{app.name}</span>
                </span>
              </RadioGroupItem>
            ))}
          </RadioGroup>
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onCancel}>
            {tl('إلغاء')}
          </Button>
          <Button onClick={handleConfirm}>
            {tl('متابعة الاستيراد')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
