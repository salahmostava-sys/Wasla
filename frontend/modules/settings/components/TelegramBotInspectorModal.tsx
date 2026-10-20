import React, { useState } from 'react';
import { Search, Bot, CheckCircle2, ExternalLink, Loader2 } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@shared/components/ui/dialog';
import { Input } from '@shared/components/ui/input';
import { Button } from '@shared/components/ui/button';
import { Badge } from '@shared/components/ui/badge';
import { useToast } from '@shared/hooks/use-toast';
import { inspectTelegramBot, type TelegramBotInspectionResult } from '@services/telegramService';
import { getErrorMessage } from '@services/serviceError';
import { useTl } from '@app/i18n/literals';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export default function TelegramBotInspectorModal({ open, onOpenChange }: Props) {
  const tl = useTl();
  const { toast } = useToast();
  const [username, setUsername] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<TelegramBotInspectionResult | null>(null);

  const handleInspect = async () => {
    const clean = username.trim().replace(/^@/u, '');
    if (!clean) {
      toast({
        title: tl('تنبيه'),
        description: tl('يرجى إدخال اسم المندوب أو معرف البوت (مثال: @BotFather).'),
        variant: 'destructive',
      });
      return;
    }

    setLoading(true);
    setResult(null);
    try {
      const data = await inspectTelegramBot(clean);
      setResult(data);
    } catch (err) {
      toast({
        title: tl('لم يتم العثور على البوت'),
        description: getErrorMessage(err, tl('تأكد من كتابة اسم المستخدم بشكل صحيح.')),
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg dir-rtl">
        <DialogHeader>
          <DialogTitle className="text-xl font-bold flex items-center gap-2">
            <Search className="h-5 w-5 text-primary" />
            {tl('أداة فحص واستعلام أي بوت (Bot Inspector)')}
          </DialogTitle>
          <DialogDescription>
            {tl('استعلام البيانات العامة، معرف البوت (ID)، والتحقق من نشاطه في منصة التليجرام.')}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {/* Search bar */}
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Input
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder={tl('أدخل اسم البوت (مثال: BotFather أو Muhimmatbot)')}
                className="ps-9 pe-3 text-sm"
                onKeyDown={(e) => e.key === 'Enter' && handleInspect()}
              />
              <Bot className="pointer-events-none absolute top-2.5 start-2.5 h-4 w-4 text-muted-foreground" />
            </div>
            <Button onClick={handleInspect} disabled={loading} className="gap-1.5 font-bold">
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
              {tl('فحص البوت')}
            </Button>
          </div>

          {/* Results Display */}
          {result && (
            <div className="bg-slate-50 dark:bg-slate-900 border rounded-xl p-4 space-y-3 animate-in fade-in zoom-in-95">
              <div className="flex items-center justify-between pb-2 border-b">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 bg-primary/10 text-primary rounded-lg">
                    <Bot className="h-6 w-6" />
                  </div>
                  <div>
                    <h4 className="font-bold text-base">{result.first_name}</h4>
                    <p className="text-xs text-muted-foreground font-mono">@{result.username}</p>
                  </div>
                </div>
                <Badge className="bg-success text-success-foreground gap-1">
                  <CheckCircle2 className="h-3 w-3" />{' '}{tl('نشط وجاهز')}
                </Badge>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="bg-white dark:bg-slate-800 p-2.5 rounded-lg border">
                  <span className="text-muted-foreground block text-xs">{tl('معرف البوت (ID)')}</span>
                  <span className="font-mono font-bold text-sm text-slate-800 dark:text-slate-200">
                    {result.id}
                  </span>
                </div>

                <div className="bg-white dark:bg-slate-800 p-2.5 rounded-lg border">
                  <span className="text-muted-foreground block text-xs">{tl('نوع المحادثة')}</span>
                  <span className="font-bold text-sm text-slate-800 dark:text-slate-200 capitalize">
                    {result.type}
                  </span>
                </div>
              </div>

              {result.description && (
                <div className="bg-white dark:bg-slate-800 p-3 rounded-lg border text-xs">
                  <span className="text-muted-foreground block text-xs mb-1">{tl('الوصف المكتوب في البوت:')}</span>
                  <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                    {result.description}
                  </p>
                </div>
              )}

              <div className="pt-2 flex justify-end">
                <a
                  href={`https://t.me/${result.username}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-primary hover:underline"
                >
                  {tl('فتح المحادثة في التليجرام')}{' '}<ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
