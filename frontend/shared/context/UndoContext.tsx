import React, { createContext, useContext, useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { toast } from '@shared/components/ui/sonner';
import { tl as tlNow } from '@app/i18n/literals';
import { logError } from '@shared/lib/logger';

export type UndoAction = {
  id: string;
  description: string;
  undoCommand: () => Promise<void>;
  showToast?: boolean;
};

interface UndoContextType {
  registerAction: (action: Omit<UndoAction, 'id'>) => void;
  undoLastAction: () => Promise<void>;
  hasActions: boolean;
}

const UndoContext = createContext<UndoContextType | null>(null);

export function UndoProvider({ children }: Readonly<{ children: React.ReactNode }>) {
  const [actionStack, setActionStack] = useState<UndoAction[]>([]);
  const [isUndoing, setIsUndoing] = useState(false);

  const handleUndoRef = useRef<((actionId?: string) => Promise<void>) | null>(null);

  const registerAction = useCallback((action: Omit<UndoAction, 'id'>) => {
    const newAction: UndoAction = { ...action, id: crypto.randomUUID() };
    setActionStack(prev => [...prev, newAction].slice(-20)); // Keep last 20 actions
    
    // Only display toast notification if explicitly requested
    if (action.showToast) {
      toast.message(action.description, {
        duration: 6000,
        action: {
          label: tlNow('تراجع (Ctrl+Z)'),
          onClick: () => {
            void handleUndoRef.current?.(newAction.id);
          },
        },
      });
    }
  }, []);

  const handleUndo = useCallback(async (actionId?: string) => {
    if (isUndoing) return;
    
    let actionToUndo: UndoAction | undefined;
    
    if (actionId) {
      actionToUndo = actionStack.find(a => a.id === actionId);
      if (actionToUndo) {
        setActionStack(prev => prev.filter(a => a.id !== actionId));
      }
    } else {
      actionToUndo = actionStack[actionStack.length - 1];
      if (actionToUndo) {
        setActionStack(prev => prev.slice(0, -1));
      }
    }

    if (!actionToUndo) return;

    setIsUndoing(true);
    const toastId = toast.loading(tlNow('جاري التراجع…'));
    try {
      await actionToUndo.undoCommand();
      toast.success(tlNow('تم التراجع: {{description}}', { description: actionToUndo.description }), { id: toastId });
    } catch (error) {
      logError('[Undo] Undo command failed', error);
      toast.error(tlNow('فشل التراجع عن العملية'), { id: toastId });
      // Put it back in stack if it failed? Let's just leave it out to avoid infinite loops
    } finally {
      setIsUndoing(false);
    }
  }, [actionStack, isUndoing]);

  useEffect(() => {
    handleUndoRef.current = handleUndo;
  }, [handleUndo]);

  const undoLastAction = useCallback(async () => {
    if (handleUndoRef.current) {
      await handleUndoRef.current();
    }
  }, []);

  const hasActions = actionStack.length > 0;

  useEffect(() => {
    if (!hasActions) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      // Check for Ctrl+Z or Cmd+Z
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        // Prevent default only if we are not in an input/textarea
        const target = e.target as HTMLElement;
        const isInput = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable;
        
        // If we're in an input, let the browser handle native text undo.
        if (isInput) return;

        e.preventDefault();
        void undoLastAction();
      }
    };

    globalThis.addEventListener('keydown', handleKeyDown);
    return () => globalThis.removeEventListener('keydown', handleKeyDown);
  }, [hasActions, undoLastAction]);

  const contextValue = useMemo(
    () => ({ registerAction, undoLastAction, hasActions }),
    [registerAction, undoLastAction, hasActions],
  );

  return (
    <UndoContext.Provider value={contextValue}>
      {children}
    </UndoContext.Provider>
  );
}

export function useUndo() {
  const context = useContext(UndoContext);
  if (!context) {
    throw new Error('useUndo must be used within an UndoProvider');
  }
  return context;
}
