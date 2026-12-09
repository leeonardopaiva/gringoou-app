'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { sanitizeUserMessage } from '@/lib/user-error';
import { ToastCard } from './ToastCard';
import { TOAST_DURATION_MS, TOAST_EXIT_MS, TOAST_MAX_VISIBLE, toastLayoutVars } from './toast-layout';

export type ToastTone = 'success' | 'error' | 'info' | 'warning';

export interface ToastOptions {
  actionLabel?: string;
  onAction?: () => void;
}

type ToastItem = {
  id: number;
  message: string;
  tone: ToastTone;
  durationMs: number;
} & ToastOptions;

type ToastContextValue = {
  showToast: (message: string, tone?: ToastTone, durationMs?: number, options?: ToastOptions) => void;
};

const ToastContext = createContext<ToastContextValue | null>(null);

/** Um toast na tela: cuida do próprio relógio (pausa com mouse e foco) e da saída suave. */
function ToastEntry({ toast, onDone, onAction }: { toast: ToastItem; onDone: (id: number) => void; onAction: (toast: ToastItem) => void }) {
  const [leaving, setLeaving] = useState(false);
  const remaining = useRef(toast.durationMs);
  const startedAt = useRef(0);
  const timer = useRef<number | null>(null);
  const exitTimer = useRef<number | null>(null);

  const close = useCallback(() => {
    if (timer.current) window.clearTimeout(timer.current);
    setLeaving(true);
    exitTimer.current = window.setTimeout(() => onDone(toast.id), TOAST_EXIT_MS);
  }, [onDone, toast.id]);

  const start = useCallback(() => {
    if (timer.current) window.clearTimeout(timer.current);
    startedAt.current = Date.now();
    timer.current = window.setTimeout(close, remaining.current);
  }, [close]);

  const pause = useCallback(() => {
    if (!timer.current) return;
    window.clearTimeout(timer.current);
    timer.current = null;
    remaining.current = Math.max(1000, remaining.current - (Date.now() - startedAt.current));
  }, []);

  useEffect(() => {
    start();
    return () => {
      if (timer.current) window.clearTimeout(timer.current);
      if (exitTimer.current) window.clearTimeout(exitTimer.current);
    };
  }, [start]);

  const hasAction = Boolean(toast.actionLabel && toast.onAction);
  return (
    <ToastCard
      tone={toast.tone}
      title={toast.message}
      actionLabel={hasAction ? toast.actionLabel : undefined}
      onAction={hasAction ? () => { onAction(toast); close(); } : undefined}
      onClose={close}
      leaving={leaving}
      onPause={pause}
      onResume={start}
    />
  );
}

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const removeToast = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const showToast = useCallback(
    (message: string, tone: ToastTone = 'info', durationMs?: number, options?: ToastOptions) => {
      const id = Date.now() + Math.floor(Math.random() * 1000);
      // Rede de segurança: aviso de erro nunca mostra texto técnico ("Failed to fetch", "Unauthorized"...).
      const safeMessage = tone === 'error' ? sanitizeUserMessage(message) : message;
      const duration = durationMs ?? (tone === 'error' ? TOAST_DURATION_MS.error : TOAST_DURATION_MS.default);

      setToasts((current) => {
        // Não duplica a mesma mensagem enquanto ela está visível.
        if (current.some((toast) => toast.message === safeMessage && toast.tone === tone)) return current;
        // Os mais novos ficam embaixo; passou do limite, o mais antigo sai.
        return [...current, { id, message: safeMessage, tone, durationMs: duration, ...options }].slice(-TOAST_MAX_VISIBLE);
      });
    },
    [],
  );

  const value = useMemo(() => ({ showToast }), [showToast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      {/* Celular: centralizado, acima da navegação inferior e do indicador do sistema. Desktop: canto inferior
          direito, acima do widget de mensagens (ou à esquerda do painel, quando ele está aberto). */}
      <div
        style={toastLayoutVars}
        className="pointer-events-none fixed inset-x-0 bottom-[var(--toast-bottom-mobile)] z-[160] flex justify-center px-4 lg:inset-x-auto lg:bottom-[var(--toast-bottom-desktop)] lg:right-[var(--toast-right-desktop)] lg:justify-end lg:px-0 lg:[html[data-floating-chat=open]_&]:bottom-[var(--toast-bottom-open)] lg:[html[data-floating-chat=open]_&]:right-[var(--toast-right-open)]"
      >
        <div className="flex w-[var(--toast-width)] max-w-full flex-col gap-2">
          {toasts.map((toast) => (
            <ToastEntry key={toast.id} toast={toast} onDone={removeToast} onAction={(item) => item.onAction?.()} />
          ))}
        </div>
      </div>
    </ToastContext.Provider>
  );
};

export const useToast = () => {
  const context = useContext(ToastContext);

  if (!context) {
    throw new Error('useToast must be used within ToastProvider');
  }

  return context;
};
