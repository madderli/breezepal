import { useEffect, useState } from "react";

const prefix = "breezepal.ui.v1.";
const legacyPrefix = "beivymate.ui.v1.";

export function readStoredPreference(key: string) {
  return localStorage.getItem(prefix + key) ?? localStorage.getItem(legacyPrefix + key);
}
export function readLocal<T>(
  key: string,
  initial: () => T,
  validate?: (value: unknown) => boolean,
): T {
  try {
    const raw = readStoredPreference(key);
    if (raw !== null) {
      const value = JSON.parse(raw);
      const fallback = initial();
      if (
        (validate === undefined || validate(value)) &&
        (Array.isArray(fallback)
          ? Array.isArray(value)
          : typeof value === typeof fallback && value !== null)
      )
        return value;
    }
  } catch {
    /* An unavailable or damaged cache falls back to the initial UI state. */
  }
  return initial();
}
function writeLocal(key: string, value: unknown) {
  try {
    localStorage.setItem(prefix + key, JSON.stringify(value));
  } catch {
    window.dispatchEvent(new Event("breezepal-storage-error"));
  }
}
export function useLocalState<T>(
  key: string,
  initial: () => T,
  validate?: (value: unknown) => boolean,
) {
  const [value, setValue] = useState<T>(() =>
    readLocal(key, initial, validate),
  );
  useEffect(() => writeLocal(key, value), [key, value]);
  return [value, setValue] as const;
}
