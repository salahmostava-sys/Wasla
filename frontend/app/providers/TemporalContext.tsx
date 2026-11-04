import { createContext, useContext, useState, type ReactNode, useEffect, useMemo } from 'react';
import { riyadhToday } from '@shared/lib/businessMonth';

interface TemporalContextType {
  selectedMonth: string; // YYYY-MM
  setSelectedMonth: (month: string) => void;
}

const TemporalContext = createContext<TemporalContextType | undefined>(undefined);

/** Validates a YYYY-MM string. Returns true only for well-formed month strings. */
const isValidMonthString = (value: unknown): value is string => {
  if (typeof value !== 'string') return false;
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
};

/** Returns the current Riyadh business month as YYYY-MM. */
const currentMonth = (): string => riyadhToday().monthKey;

export const TemporalProvider = ({ children }: { children: ReactNode }) => {
  // Always start with current month on fresh page load.
  // Removed sessionStorage persistence based on user request to always open on current month.
  const [selectedMonth, setSelectedMonth] = useState(() => currentMonth());

  const changeSelectedMonth = (month: string) => {
    // Guard against invalid month strings before storing or updating state
    if (!isValidMonthString(month)) return;
    setSelectedMonth(month);
  };

  useEffect(() => {
    // Clean up old localStorage value (migration from previous behavior)
    localStorage.removeItem('global_selected_month');
  }, []);

  const contextValue = useMemo<TemporalContextType>(
    () => ({ selectedMonth, setSelectedMonth: changeSelectedMonth }),
    [selectedMonth]
  );

  return (
    <TemporalContext.Provider value={contextValue}>
      {children}
    </TemporalContext.Provider>
  );
};

export const useTemporalContext = () => {
  const context = useContext(TemporalContext);
  if (context === undefined) {
    throw new Error('useTemporalContext must be used within a TemporalProvider');
  }
  return context;
};
