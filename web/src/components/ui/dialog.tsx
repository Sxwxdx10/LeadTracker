'use client';

import React, { createContext, useContext, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { X } from 'lucide-react';
import { useFocusTrap } from '@/hooks/useKeyboardNavigation';
import { t } from '@/lib/i18n';

interface DialogContextValue {
  isOpen: boolean;
  titleId: string;
  onOpenChange: (open: boolean) => void;
}

const DialogContext = createContext<DialogContextValue | undefined>(undefined);

const useDialogContext = () => {
  const context = useContext(DialogContext);
  if (!context) {
    throw new Error('Dialog components must be used within a Dialog');
  }
  return context;
};

interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Off when a click beside the window would lose what was typed in it */
  closeOnOutsideClick?: boolean;
  children: ReactNode;
}

export function Dialog({ open, onOpenChange, closeOnOutsideClick = true, children }: DialogProps) {
  const titleId = React.useId();
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => {
    setMounted(true);
    return () => setMounted(false);
  }, []);

  // Bloquer le scroll du body quand le modal est ouvert
  React.useEffect(() => {
    if (open) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [open]);

  React.useEffect(() => {
    if (!open) return undefined;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onOpenChange(false);
    };
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [open, onOpenChange]);

  if (!mounted) return null;

  return createPortal(
    <DialogContext.Provider value={{ isOpen: open, titleId, onOpenChange }}>
      <AnimatePresence>
        {open && (
          <div
            className="fixed inset-0 z-[9998] flex items-center justify-center"
          >
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={closeOnOutsideClick ? () => onOpenChange(false) : undefined}
              aria-hidden="true"
              className="absolute inset-0 bg-black/50"
            />
            {/* Content */}
            {children}
          </div>
        )}
      </AnimatePresence>
    </DialogContext.Provider>,
    document.body
  );
}

interface DialogContentProps {
  children: ReactNode;
  className?: string;
}

export function DialogContent({ children, className }: DialogContentProps) {
  const { titleId } = useDialogContext();
  const dialogRef = useFocusTrap<HTMLDivElement>();

  return (
    <motion.div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95 }}
      className={`relative z-[9999] max-h-[90vh] max-w-[90vw] bg-white rounded-lg shadow-xl ${className || ''}`}
    >
      {children}
    </motion.div>
  );
}

interface DialogHeaderProps {
  children: ReactNode;
}

export function DialogHeader({ children }: DialogHeaderProps) {
  const { onOpenChange } = useDialogContext();

  return (
    <div className="flex items-start justify-between gap-4 p-4 sm:p-6 sm:pb-4">
      {children}
      <button
        type="button"
        onClick={() => onOpenChange(false)}
        aria-label={t('ui.fermerBoiteDialogue')}
        className="-m-1 rounded-md p-1.5 text-gray-600 hover:bg-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}

interface DialogTitleProps {
  children: ReactNode;
  className?: string;
}

export function DialogTitle({ children, className }: DialogTitleProps) {
  const { titleId } = useDialogContext();
  return <h2 id={titleId} className={`text-xl font-semibold text-gray-900 ${className || ''}`}>{children}</h2>;
}

interface DialogDescriptionProps {
  children: ReactNode;
}

export function DialogDescription({ children }: DialogDescriptionProps) {
  return <p className="text-sm text-gray-600">{children}</p>;
}

interface DialogFooterProps {
  children: ReactNode;
}

export function DialogFooter({ children }: DialogFooterProps) {
  return <div className="p-6 pt-4 border-t">{children}</div>;
}

