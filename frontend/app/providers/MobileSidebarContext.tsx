import {
  createContext, useContext, useState, ReactNode, useEffect, useCallback, useMemo, useRef,
  type MutableRefObject,
} from 'react';
import { useLocation } from 'react-router-dom';

interface MobileSidebarContextType {
  isOpen: boolean;
  open: () => void;
  close: () => void;
  toggle: () => void;
  /**
   * The control that opens the drawer, so the drawer can hand focus back to it when it
   * closes. A ref rather than a second copy of `isOpen`: the trigger and the drawer are
   * rendered by different components (AppLayout's header and AppSidebar), and a modal
   * owes focus to whatever opened it — which only the trigger can name.
   */
  triggerRef: MutableRefObject<HTMLButtonElement | null>;
}

const MobileSidebarContext = createContext<MobileSidebarContextType>({} as MobileSidebarContextType);

export const MobileSidebarProvider = ({ children }: { children: ReactNode }) => {
  const [isOpen, setIsOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const location = useLocation();

  // Close on route change (mobile nav)
  useEffect(() => {
    setIsOpen(false);
  }, [location.pathname]);

  // Close when resizing to desktop
  useEffect(() => {
    const handler = () => {
      if (globalThis.innerWidth >= 1024) setIsOpen(false);
    };
    globalThis.addEventListener('resize', handler);
    return () => globalThis.removeEventListener('resize', handler);
  }, []);

  const open = useCallback(() => setIsOpen(true), []);
  const close = useCallback(() => setIsOpen(false), []);
  const toggle = useCallback(() => setIsOpen(v => !v), []);
  const value = useMemo<MobileSidebarContextType>(
    () => ({ isOpen, open, close, toggle, triggerRef }),
    [isOpen, open, close, toggle]
  );

  return (
    <MobileSidebarContext.Provider value={value}>
      {children}
    </MobileSidebarContext.Provider>
  );
};

export const useMobileSidebar = () => useContext(MobileSidebarContext);
