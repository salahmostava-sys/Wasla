import { useLayoutEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AppLocaleProvider } from '@app/providers/ReactAriaProvider';
import { Moon, Sun } from 'lucide-react';
import { PageHeader } from '@shared/components/layout/PageScaffold';
import { SummaryMetricCard } from '@shared/components/SummaryMetricCard';
import { BaseInput } from '@shared/components/ui/base-input';
import { Button } from '@shared/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@shared/components/ui/dialog';
import { FilterChips } from '@shared/components/ui/filter-chips';
import './styles/index.css';

const tones = [
  ['أساسي', '--ds-primary'], ['نجاح', '--ds-success'], ['تنبيه', '--ds-warning'],
  ['خطأ', '--ds-error'], ['معلومات', '--ds-info'], ['نص', '--ds-on-surface'],
  ['خلفية الصفحة', '--ds-canvas'], ['سطح البطاقة', '--ds-surface'],
];

const examples = [
  { label: 'التقرير اليومي', status: 'مكتمل', tone: 'badge-success' },
  { label: 'تقرير الورديات', status: 'قيد المراجعة', tone: 'badge-warning' },
  { label: 'تقرير المركبات', status: 'مكتمل', tone: 'badge-success' },
];

function DesignSystem() {
  const [dark, setDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches);
  const [status, setStatus] = useState('الكل');
  const [dialog, setDialog] = useState(false);
  const ThemeIcon = dark ? Sun : Moon;
  useLayoutEffect(() => { document.documentElement.classList.toggle('dark', dark); }, [dark]);
  return (
    <AppLocaleProvider isRTL>
      <main className="app-content-shell min-h-dvh">
        <div className="ds-page-stack mx-auto max-w-5xl">
          <PageHeader
            title="دليل تصميم وصلة"
            actions={(
              <Button variant="outline" onClick={() => setDark(!dark)}>
                <ThemeIcon aria-hidden />{dark ? 'الوضع الفاتح' : 'الوضع الداكن'}
              </Button>
            )}
          />
          <section className="ds-section grid gap-4 p-5">
            <h2 className="font-semibold">الألوان والأدوار</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {tones.map(([label, token]) => (
                <div key={token} className="flex items-center gap-2 text-sm">
                  <span className="size-7 shrink-0 rounded-md border" style={{ backgroundColor: 'var(' + token + ')' }} />
                  {label}
                </div>
              ))}
            </div>
          </section>
          <div className="grid gap-3 sm:grid-cols-3">
            <SummaryMetricCard label="التقارير التجريبية" value={examples.length} />
            <SummaryMetricCard label="مكتمل" value={2} tone="success" />
            <SummaryMetricCard label="قيد المراجعة" value={1} tone="warning" />
          </div>
          <section className="ds-section grid gap-4 p-5">
            <header className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-semibold">جدول التقارير</h2>
              <Button onClick={() => setDialog(true)}>معاينة النموذج</Button>
            </header>
            <FilterChips label="حالة التقرير" value={status} onChange={setStatus}
              items={['الكل', 'مكتمل', 'قيد المراجعة'].map(value => ({
                value, label: value, count: examples.filter(row => value === 'الكل' || row.status === value).length,
              }))} />
            <table className="w-full"><thead><tr>
              <th className="ta-th">التقرير</th><th className="ta-th">الحالة</th>
            </tr></thead><tbody>
              {examples.filter(row => status === 'الكل' || row.status === status).map(row => (
                <tr key={row.label} className="ta-tr">
                  <td className="ta-td">{row.label}</td><td className="ta-td"><span className={row.tone}>{row.status}</span></td>
                </tr>
              ))}
            </tbody></table>
          </section>
          <Dialog open={dialog} onOpenChange={setDialog}>
            <DialogContent>
              <DialogTitle>معاينة النموذج</DialogTitle>
              <BaseInput label="اسم التقرير" placeholder="التقرير اليومي" />
              <div className="flex gap-2"><Button onClick={() => setDialog(false)}>تم</Button><Button disabled variant="outline">معطّل</Button></div>
            </DialogContent>
          </Dialog>
        </div>
      </main>
    </AppLocaleProvider>
  );
}

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Missing #root element');
createRoot(rootElement).render(<DesignSystem />);
