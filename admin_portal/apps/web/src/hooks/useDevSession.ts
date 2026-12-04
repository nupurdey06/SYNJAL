"use client";

import { useSyncExternalStore } from "react";

// Dev-bypass sign-in state, kept in sessionStorage so it ends with the tab. Holds a flag only, never a credential.
const KEY = "synjal.dev-signed-in";
const listeners = new Set<() => void>();

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => void listeners.delete(cb);
};
const read = () => {
  try {
    return window.sessionStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
};
const emit = () => listeners.forEach((l) => l());
const noop = () => () => {};

export function devSignIn() {
  try {
    window.sessionStorage.setItem(KEY, "1");
  } catch {
    // ignore: sign-in just won't persist across reloads
  }
  emit();
}

export function devSignOut() {
  try {
    window.sessionStorage.removeItem(KEY);
  } catch {
    // ignore
  }
  emit();
}

/** `ready` is false during SSR/hydration so route guards don't redirect before the stored state is read. */
export function useDevSession() {
  const signedIn = useSyncExternalStore(subscribe, read, () => false);
  const ready = useSyncExternalStore(noop, () => true, () => false);
  return { signedIn, ready };
}
