import { ReactNode } from 'react';
import { useLanguage } from '@app/providers/LanguageContext';

interface AuthLayoutProps {
  children: ReactNode;
}

const AuthLayout = ({ children }: Readonly<AuthLayoutProps>) => {
  const { isRTL } = useLanguage();

  return (
    <div className="min-h-dvh bg-background" dir={isRTL ? 'rtl' : 'ltr'}>
      {children}
    </div>
  );
};

export default AuthLayout;
