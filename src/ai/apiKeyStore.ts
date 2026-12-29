const STORAGE_KEY = 'orthosight_gemini_api_keys';

export function parseApiKeysInput(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(/[\s,;]+/)
        .map((k) => k.trim())
        .filter((k) => k.length > 8)
    )
  );
}

export function getSavedApiKeys(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((k): k is string => typeof k === 'string')
      .map((k) => k.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

export function saveApiKeys(keys: string[]): string[] {
  const cleaned = Array.from(new Set(keys.map((k) => k.trim()).filter(Boolean)));
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cleaned));
    window.dispatchEvent(new CustomEvent('orthosight-api-keys-changed'));
  } catch {
    // Ignore storage quota errors
  }
  return cleaned;
}

export function maskApiKey(key: string): string {
  if (key.length <= 12) return '••••••••';
  return `${key.slice(0, 7)}••••${key.slice(-4)}`;
}

const SESSION_MODEL_KEY = 'orthosight_session_gemini_model';

export function getSessionModel(): string | null {
  try {
    const val = sessionStorage.getItem(SESSION_MODEL_KEY);
    return val && val.trim() ? val.trim() : null;
  } catch {
    return null;
  }
}

export function setSessionModel(modelId: string): void {
  try {
    if (modelId.trim()) {
      sessionStorage.setItem(SESSION_MODEL_KEY, modelId.trim());
    }
  } catch {
    // Ignore storage errors
  }
}

export function clearSessionModel(): void {
  try {
    sessionStorage.removeItem(SESSION_MODEL_KEY);
  } catch {
    // Ignore storage errors
  }
}
