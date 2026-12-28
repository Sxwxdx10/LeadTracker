'use client';

import React, { createContext, lazy, Suspense, useCallback, useContext, useEffect, useState } from 'react';
import { connectToasts } from '@/lib/toast';

export type ToastType = 'success' | 'error' | 'warning' | 'info';
export type ToastPosition = 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left' | 'top-center' | 'bottom-center';

export interface Toast {
  id: string;
  type: ToastType;
  title: string;
  description?: string | undefined;
  duration?: number;
  action?: {
    label: string;
    onClick: () => void;
  };
  onClose?: () => void;
}

interface ToastContextType {
  toasts: Toast[];
  addToast: (toast: Omit<Toast, 'id'>) => string;
  removeToast: (id: string) => void;
  removeAllToasts: () => void;
  position: ToastPosition;
  setPosition: (position: ToastPosition) => void;
}

const ToastContext = createContext<ToastContextType | undefined>(undefined);

const ToastViewport = lazy(() =>
  import('@/components/ui/toast-viewport').then((mod) => ({ default: mod.ToastViewport }))
);

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return context;
}

interface ToastProviderProps {
  children: React.ReactNode;
  defaultPosition?: ToastPosition;
}

export function ToastProvider({ children, defaultPosition = 'top-right' }: ToastProviderProps) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [position, setPosition] = useState<ToastPosition>(defaultPosition);

  const addToast = useCallback((toastData: Omit<Toast, 'id'>) => {
    const id = Math.random().toString(36).substr(2, 9);
    const toast: Toast = {
      id,
      duration: 5000,
      ...toastData,
    };

    setToasts((prev) => [...prev, toast]);
    return id;
  }, []);

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((toast) => toast.id !== id));
  }, []);

  useEffect(() => connectToasts(addToast, removeToast), [addToast, removeToast]);

  const removeAllToasts = useCallback(() => {
    setToasts([]);
  }, []);

  return (
    <ToastContext.Provider 
      value={{
        toasts,
        addToast,
        removeToast,
        removeAllToasts,
        position,
        setPosition,
      }}
    >
      {children}
      {toasts.length > 0 ? (
        <Suspense fallback={null}>
          <ToastViewport
            toasts={toasts}
            position={position}
            onRemove={removeToast}
          />
        </Suspense>
      ) : null}
    </ToastContext.Provider>
  );
}
