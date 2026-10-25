"use client";

// Telegram WebApp SDK'ning bizga kerakli qismi.
type WebApp = {
  initData: string;
  initDataUnsafe: { start_param?: string };
  colorScheme: "light" | "dark";
  ready(): void;
  expand(): void;
  setHeaderColor(color: string): void;
  setBackgroundColor(color: string): void;
  showConfirm(message: string, callback: (ok: boolean) => void): void;
  showAlert(message: string, callback?: () => void): void;
  HapticFeedback: {
    notificationOccurred(type: "error" | "success" | "warning"): void;
    impactOccurred(style: "light" | "medium" | "heavy"): void;
  };
  BackButton: {
    show(): void;
    hide(): void;
    onClick(cb: () => void): void;
    offClick(cb: () => void): void;
  };
  isVersionAtLeast(version: string): boolean;
};

declare global {
  interface Window {
    Telegram?: { WebApp?: WebApp };
  }
}

export function getWebApp(): WebApp | null {
  if (typeof window === "undefined") return null;
  const app = window.Telegram?.WebApp;
  // Skript Telegram'dan tashqarida ham yuklanadi, lekin initData bo'sh bo'ladi.
  return app && app.initData ? app : null;
}

let sdkLoaded: Promise<void> | null = null;

/** SDK skripti yuklanishini kutadi (u gidratsiyani to'smaydi). */
export function waitForWebApp(timeoutMs = 3000): Promise<WebApp | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  sdkLoaded ??= new Promise((resolve) => {
    const started = Date.now();
    const check = () => {
      if (window.Telegram?.WebApp || Date.now() - started > timeoutMs) {
        resolve();
      } else {
        setTimeout(check, 30);
      }
    };
    check();
  });
  return sdkLoaded.then(getWebApp);
}

export function haptic(type: "success" | "error" | "warning" | "tap") {
  const app = getWebApp();
  if (!app?.isVersionAtLeast("6.1")) return;
  if (type === "tap") app.HapticFeedback.impactOccurred("light");
  else app.HapticFeedback.notificationOccurred(type);
}

export function confirmDialog(message: string): Promise<boolean> {
  const app = getWebApp();
  if (app?.isVersionAtLeast("6.2")) {
    return new Promise((resolve) => app.showConfirm(message, resolve));
  }
  return Promise.resolve(window.confirm(message));
}
