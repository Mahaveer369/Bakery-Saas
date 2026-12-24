/// <reference types="vite/client" />

interface Window {
  /** Taps made before the app was ready, noted by index.html. Null once the app answers taps itself. */
  earlyTaps?: HTMLButtonElement[] | null;
}
