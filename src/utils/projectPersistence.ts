import type { CustomRoomProjectConfig } from '../types/roomConfig';
import { sanitizeProjectConfig } from './projectDefaults';

export type PersistedScreen = 'builder' | 'results';

export interface FormSnapshot {
  draft: CustomRoomProjectConfig;
  step: number;
  savedAt: number;
}

const VERSION = 'v2';
const FORM_KEY = `roomplanner.${VERSION}.form`;
const PROJECT_KEY = `roomplanner.${VERSION}.project`;
const SCREEN_KEY = `roomplanner.${VERSION}.screen`;

function storage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

function readJson(key: string): unknown {
  const store = storage();
  if (!store) return null;
  try {
    const raw = store.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): boolean {
  const store = storage();
  if (!store) return false;
  try {
    store.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    // Private-mode Safari can expose localStorage but throw on write; quota
    // errors are also possible. Persistence is a convenience, never a crash.
    return false;
  }
}

function removeKey(key: string): void {
  const store = storage();
  if (!store) return;
  try {
    store.removeItem(key);
  } catch {
    // Ignore unavailable storage.
  }
}

export function loadFormSnapshot(): FormSnapshot | null {
  const raw = readJson(FORM_KEY);
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as Record<string, unknown>;
  const savedAt = typeof record.savedAt === 'number' && Number.isFinite(record.savedAt) ? record.savedAt : 0;
  const rawStep = typeof record.step === 'number' ? record.step : 0;
  const step = Math.min(9, Math.max(0, Math.round(rawStep)));
  if (!('draft' in record)) return null;
  return {
    draft: sanitizeProjectConfig(record.draft),
    step,
    savedAt,
  };
}

export function saveFormSnapshot(
  draft: CustomRoomProjectConfig,
  step: number
): { ok: boolean; savedAt: number } {
  const savedAt = Date.now();
  const ok = writeJson(FORM_KEY, {
    version: VERSION,
    draft: sanitizeProjectConfig(draft),
    step: Math.min(9, Math.max(0, Math.round(step))),
    savedAt,
  });
  return { ok, savedAt };
}

export function clearFormSnapshot(): void {
  removeKey(FORM_KEY);
}

export function loadProject(): CustomRoomProjectConfig | null {
  const raw = readJson(PROJECT_KEY);
  if (raw === null) return null;
  return sanitizeProjectConfig(raw);
}

export function saveProject(config: CustomRoomProjectConfig): boolean {
  return writeJson(PROJECT_KEY, sanitizeProjectConfig(config));
}

export function clearProject(): void {
  removeKey(PROJECT_KEY);
}

export function loadLastScreen(): PersistedScreen | null {
  const store = storage();
  if (!store) return null;
  try {
    const value = store.getItem(SCREEN_KEY);
    return value === 'builder' || value === 'results' ? value : null;
  } catch {
    return null;
  }
}

export function saveLastScreen(screen: PersistedScreen): void {
  const store = storage();
  if (!store) return;
  try {
    store.setItem(SCREEN_KEY, screen);
  } catch {
    // Ignore unavailable storage.
  }
}
