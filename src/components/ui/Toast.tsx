import { AnimatePresence, motion } from 'motion/react';
import { Check, AlertCircle, Info, X } from 'lucide-react';
import type { ToastItem } from '../../types/conversation';

interface ToastContainerProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

export function ToastContainer({ toasts, onDismiss }: ToastContainerProps) {
  return (
    <div
      aria-live="polite"
      aria-atomic="true"
      className="pointer-events-none fixed top-16 right-4 sm:right-5 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] sm:w-auto"
    >
      <AnimatePresence initial={false}>
        {toasts.map((toast) => (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: -8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="pointer-events-auto flex items-center gap-2.5 rounded-lg border border-[#222B3F] bg-[#0D111C] px-3.5 py-2.5 text-sm text-[#F4F6FA] shadow-[0_12px_32px_rgba(0,0,0,0.55)]"
          >
            {toast.tone === 'success' && (
              <Check className="h-4 w-4 shrink-0 text-[#5CC99A]" />
            )}
            {toast.tone === 'error' && (
              <AlertCircle className="h-4 w-4 shrink-0 text-[#F07878]" />
            )}
            {toast.tone === 'default' && (
              <Info className="h-4 w-4 shrink-0 text-[#6C8DFF]" />
            )}
            <span className="flex-1 leading-snug">{toast.message}</span>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Dismiss notification"
              className="rounded p-1 text-[#8E98AC] hover:bg-[#171E30] hover:text-[#F4F6FA] transition-colors"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
