"use client";

import React, { createContext, useCallback, useContext, useState } from "react";
import { AlertTriangle, CheckCircle2, ExternalLink, Info, X, XCircle } from "lucide-react";
import { getExplorerUrl } from "@/lib/utils";

export type ToastType = "success" | "error" | "info" | "warn";

export interface ToastInput {
  title: string;
  description?: string;
  type?: ToastType;
  txSignature?: string;
}

interface ToastItem extends ToastInput {
  id: string;
  type: ToastType;
}

interface ToastContextValue {
  showToast: (toast: ToastInput) => void;
}

const ToastContext = createContext<ToastContextValue>({
  showToast: () => {},
});

export function useToast() {
  return useContext(ToastContext);
}

const STYLE_MAP: Record<ToastType, string> = {
  success: "border-emerald-800/60 bg-[#0a120f]/95 text-emerald-100",
  error: "border-rose-800/60 bg-[#140a0d]/95 text-rose-100",
  warn: "border-amber-800/60 bg-[#141008]/95 text-amber-100",
  info: "border-purple-800/60 bg-[#0e0a14]/95 text-purple-100",
};

function ToastIcon({ type }: { type: ToastType }) {
  switch (type) {
    case "success":
      return <CheckCircle2 size={18} className="text-emerald-400 shrink-0 mt-0.5" />;
    case "error":
      return <XCircle size={18} className="text-rose-400 shrink-0 mt-0.5" />;
    case "warn":
      return <AlertTriangle size={18} className="text-amber-400 shrink-0 mt-0.5" />;
    default:
      return <Info size={18} className="text-purple-400 shrink-0 mt-0.5" />;
  }
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    ({ title, description, type = "info", txSignature }: ToastInput) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, title, description, type, txSignature }]);
      setTimeout(() => {
        dismiss(id);
      }, 5000);
    },
    [dismiss]
  );

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div
        aria-live="polite"
        className="fixed bottom-5 right-5 z-[100] flex flex-col gap-2.5 max-w-sm w-[calc(100vw-2.5rem)] pointer-events-none"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`pointer-events-auto rounded-2xl border backdrop-blur-xl p-4 shadow-2xl shadow-black/70 flex items-start gap-3 transition-all ${STYLE_MAP[toast.type]}`}
          >
            <ToastIcon type={toast.type} />
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold leading-snug">{toast.title}</p>
              {toast.description && (
                <p className="text-[11px] opacity-80 mt-1 leading-relaxed break-words">
                  {toast.description}
                </p>
              )}
              {toast.txSignature && (
                <a
                  href={getExplorerUrl(toast.txSignature)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 inline-flex items-center gap-1 text-[11px] font-mono text-sky-300 hover:text-sky-200 underline underline-offset-2"
                >
                  View Tx on Explorer <ExternalLink size={11} />
                </a>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismiss(toast.id)}
              aria-label="Dismiss notification"
              className="rounded-lg p-1 opacity-60 hover:opacity-100 hover:bg-white/5 transition-all shrink-0"
            >
              <X size={14} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
