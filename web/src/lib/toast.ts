import type { Toast } from '@/components/ui/toast';

type ShowToast = (toast: Omit<Toast, 'id'>) => string;

let viewport: { show: ShowToast; dismiss: (id: string) => void } | null = null;

/** ToastProvider displays what is sent here. Returns what disconnects it. */
export function connectToasts(show: ShowToast, dismiss: (id: string) => void): () => void {
  const connected = { show, dismiss };
  viewport = connected;
  return () => {
    if (viewport === connected) viewport = null;
  };
}

const show = (toast: Omit<Toast, 'id'>) => viewport?.show(toast) ?? '';

/** Pop-up messages for code that isn't a component. In a component, `useToast` does the same. */
export const toast = {
  success: (title: string) => show({ type: 'success', title }),
  error: (title: string) => show({ type: 'error', title, duration: 7000 }),
  info: (title: string) => show({ type: 'info', title }),
  /** Stays until it is dismissed */
  loading: (title: string) => show({ type: 'info', title, duration: 0 }),
  dismiss: (id: string) => viewport?.dismiss(id),
};
