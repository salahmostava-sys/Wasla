import React from 'react';
import ReactDOM from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { LanguageProvider } from '@app/providers/LanguageContext';
import { HeroUiRootProvider } from '@app/providers/HeroUiProvider';
import { TelegramOrdersSendDialog } from '@modules/orders/components/TelegramOrdersSendDialog';
import '@app/styles/index.css';

const employees = [
  { id: 'employee-1', name: 'أحمد علي' },
  { id: 'employee-2', name: 'محمد حسن' },
  { id: 'employee-3', name: 'خالد محمود' },
  { id: 'employee-4', name: 'سعيد مصطفى' },
];

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <MemoryRouter>
      <LanguageProvider>
        <HeroUiRootProvider>
          <TelegramOrdersSendDialog
            open
            employees={employees}
            filteredEmployees={employees.slice(0, 3)}
            onCancel={() => undefined}
            onPreview={async (request) => ({
              date: request.notificationDate,
              requested: 3,
              unknown: 0,
              ready: 2,
              already_sent: 1,
              zero_orders: 1,
              can_send: true,
              configuration_issue: null,
              rows: [
                {
                  employee_id: 'employee-1', employee_name: 'أحمد علي', daily_orders: 18,
                  month_total: 410, target_orders: 500, remaining_orders: 90, status: 'ready',
                },
                {
                  employee_id: 'employee-2', employee_name: 'محمد حسن', daily_orders: 0,
                  month_total: 395, target_orders: 500, remaining_orders: 105, status: 'ready',
                },
                {
                  employee_id: 'employee-3', employee_name: 'خالد محمود', daily_orders: 21,
                  month_total: 438, target_orders: 500, remaining_orders: 62, status: 'already_sent',
                },
              ],
            })}
            onSend={async () => ({
              date: '2026-07-31', requested: 3, unknown: 0, sent: 2, already_sent: 1,
              failed: 0, failure_reason: null, unformatted: 0, skipped: {},
            })}
          />
        </HeroUiRootProvider>
      </LanguageProvider>
    </MemoryRouter>
  </React.StrictMode>,
);
