import { ReactNode } from 'react';
import { ShieldX } from 'lucide-react';
import { usePermissions } from '@shared/hooks/usePermissions';
import { SkeletonPage } from '@shared/components/ui/skeleton';
import { useTranslation } from 'react-i18next';
import { QueryErrorRetry } from '@shared/components/QueryErrorRetry';

interface PageGuardProps {
  pageKey: string;
  children: ReactNode;
}

const PageGuard = ({ pageKey, children }: Readonly<PageGuardProps>) => {
  const { permissions, loading, error, refetch, isFetching } = usePermissions(pageKey);
  const { i18n } = useTranslation();
  const isRtl = i18n.language === 'ar';

  if (loading) {
    return (
      <div className="min-h-[40vh]">
        <SkeletonPage label={isRtl ? 'جاري التحميل...' : 'Loading...'} />
      </div>
    );
  }

  if (error) {
    return <div className="p-6"><QueryErrorRetry error={error} onRetry={() => refetch()} isFetching={isFetching} /></div>;
  }

  if (!permissions.can_view) return <AccessDenied pageKey={pageKey} isRtl={isRtl} />;

  return <>{children}</>;
};

function AccessDenied({ pageKey, isRtl }: Readonly<{ pageKey: string; isRtl: boolean }>) {
  return (
    <div
      className="flex flex-col items-center justify-center min-h-[60vh] gap-4 text-center px-6"
      dir={isRtl ? 'rtl' : 'ltr'}
    >
      <div className="rounded-full bg-destructive/10 p-5">
        <ShieldX size={40} className="text-destructive" />
      </div>
      <h2 className="text-xl font-semibold text-foreground">
        {isRtl ? 'ليس لديك صلاحية لعرض هذه الصفحة' : 'Access Denied'}
      </h2>
      <p className="text-muted-foreground text-sm max-w-sm">
        {isRtl
          ? 'تواصل مع مدير النظام لطلب الصلاحية المناسبة.'
          : 'Contact your system administrator to request access.'}
      </p>
      {/*
        Name the key the page actually checks. Without it the user reports
        "access denied" with no detail and the admin guesses which switch to
        flip — and a route guarded by a key other than the one they expect
        (e.g. /wallet checking "finance") makes that guess silently wrong.
      */}
      <p className="text-muted-foreground text-xs">
        {isRtl ? 'الصلاحية المطلوبة:' : 'Required permission:'}{' '}
        <code
          data-testid="pageguard-required-permission"
          className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground"
        >
          {pageKey}
        </code>
      </p>
    </div>
  );
}

export default PageGuard;
