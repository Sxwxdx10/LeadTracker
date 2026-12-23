'use client';

import { useEffect, useState } from 'react';

export type ToastType = 'success' | 'error' | 'warning' | 'info';

export interface SimpleToast {
  id: string;
  type: ToastType;
  title: string;
  description?: string | undefined;
  duration?: number;
}

let toasts: SimpleToast[] = [];
let listeners: (() => void)[] = [];

function emitChange() {
  listeners.forEach(listener => listener());
}

export function addToast(toast: Omit<SimpleToast, 'id'>): string {
  const id = Math.random().toString(36).substr(2, 9);
  const newToast: SimpleToast = {
    id,
    duration: 5000,
    ...toast,
  };
  toasts = [...toasts, newToast];
  emitChange();
  return id;
}

export function removeToast(id: string) {
  toasts = toasts.filter(toast => toast.id !== id);
  emitChange();
}

export function useSimpleToast() {
  const [, forceUpdate] = useState({});

  useEffect(() => {
    const listener = () => forceUpdate({});
    listeners.push(listener);
    return () => {
      listeners = listeners.filter(l => l !== listener);
    };
  }, []);

  return {
    toasts,
    success: (title: string, description?: string, duration?: number) =>
      addToast({ type: 'success', title, ...(description && { description }), ...(duration && { duration }) }),
    error: (title: string, description?: string, duration?: number) =>
      addToast({ type: 'error', title, ...(description && { description }), duration: duration || 7000 }),
    warning: (title: string, description?: string, duration?: number) =>
      addToast({ type: 'warning', title, ...(description && { description }), duration: duration || 6000 }),
    info: (title: string, description?: string, duration?: number) =>
      addToast({ type: 'info', title, ...(description && { description }), ...(duration && { duration }) }),
    dismiss: removeToast,
  };
}
