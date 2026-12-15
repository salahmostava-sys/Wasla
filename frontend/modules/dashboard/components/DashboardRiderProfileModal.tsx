import React, { Suspense, lazy } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Dialog, DialogContent } from '@shared/components/ui/dialog';
import { Skeleton } from '@shared/components/ui/skeleton';
import { employeeService } from '@services/employeeService';
import { authQueryUserId, useAuthQueryGate } from '@shared/hooks/useAuthQueryGate';
import { useLanguage } from '@app/providers/LanguageContext';
import { useTranslation } from 'react-i18next';

const EmployeeProfile = lazy(() => import('@modules/employees/components/EmployeeProfile'));

const PROFILE_SKELETON_LINE_KEYS = ['sk-1', 'sk-2', 'sk-3'] as const;

function RiderProfileSkeleton() {
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-4">
        <Skeleton className="h-16 w-16 rounded-lg flex-shrink-0" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-5 w-40 rounded-lg" />
          <Skeleton className="h-3.5 w-28 rounded" />
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {PROFILE_SKELETON_LINE_KEYS.map((key) => (
          <Skeleton key={key} className="h-20 rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-40 w-full rounded-xl" />
    </div>
  );
}

export function DashboardRiderProfileModal({
  riderId,
  onClose,
}: Readonly<{
  riderId: string | null;
  onClose: () => void;
}>) {
  const { enabled, userId } = useAuthQueryGate();
  const uid = authQueryUserId(userId);
  const { isRTL } = useLanguage();
  const { t } = useTranslation();

  const { data: employee, isLoading } = useQuery({
    // Account-scoped like the other employee caches, so a re-login never shows the previous user's copy.
    queryKey: ['employee', uid, riderId],
    queryFn: () => (riderId ? employeeService.getById(riderId) : Promise.reject(new Error('riderId is required'))),
    enabled: enabled && !!riderId,
    staleTime: 5 * 60 * 1000,
  });

  const renderContent = () => {
    if (isLoading) {
      return <RiderProfileSkeleton />;
    }
    if (employee) {
      return (
        <Suspense fallback={<RiderProfileSkeleton />}>
          <EmployeeProfile employee={employee} onBack={onClose} />
        </Suspense>
      );
    }
    return (
      <div className="flex items-center justify-center py-40 text-muted-foreground">
        {t('riderDataNotFound')}
      </div>
    );
  };

  return (
    <Dialog open={!!riderId} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-[1200px] w-[95vw] h-[90vh] overflow-y-auto p-0 border-0 bg-transparent shadow-none [&>button]:hidden">
        <div className="bg-background w-full h-full p-4 sm:p-6 rounded-xl overflow-y-auto" dir={isRTL ? 'rtl' : 'ltr'}>
          {renderContent()}
        </div>
      </DialogContent>
    </Dialog>
  );
}
