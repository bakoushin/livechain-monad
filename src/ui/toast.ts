// Transient notices: things that happened, not states of the page. They live
// above the layout so the panels below never reflow when one arrives.

import { create } from "zustand";

export type ToastKind = "ok" | "warn";

export interface Toast {
  id: number;
  kind: ToastKind;
  text: string;
  leaving?: boolean;
}

interface ToastState {
  toasts: Toast[];
}

export const useToasts = create<ToastState>(() => ({ toasts: [] }));

const LEAVE_MS = 180;
let nextId = 1;

export function dismissToast(id: number): void {
  const { toasts } = useToasts.getState();
  if (!toasts.some((t) => t.id === id && !t.leaving)) return;
  useToasts.setState({
    toasts: toasts.map((t) => (t.id === id ? { ...t, leaving: true } : t)),
  });
  setTimeout(() => {
    useToasts.setState((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
  }, LEAVE_MS);
}

export function pushToast(kind: ToastKind, text: string, ttlMs = kind === "warn" ? 8000 : 5000) {
  const id = nextId++;
  useToasts.setState((s) => ({ toasts: [...s.toasts, { id, kind, text }] }));
  setTimeout(() => dismissToast(id), ttlMs);
  return id;
}
