const STORAGE_KEY = 'orthosight_gemini_api_keys';
const ORCA_STORAGE_KEY = 'orthosight_orcarouter_api_keys';
const PROVIDER_MODE_KEY = 'orthosight_ai_provider_mode';

export type AIProviderMode = 'orcarouter_first' | 'orcarouter_only' | 'gemini_only';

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

function readKeyList(storageKey: string): string[] {
  try {
    const raw = localStorage.getItem(storageKey);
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

function writeKeyList(storageKey: string, keys: string[]): string[] {
  const cleaned = Array.from(new Set(keys.map((k) => k.trim()).filter(Boolean)));
  try {
    localStorage.setItem(storageKey, JSON.stringify(cleaned));
    window.dispatchEvent(new CustomEvent('orthosight-api-keys-changed'));
  } catch {
    // Ignore storage quota errors
  }
  return cleaned;
}

export function getSavedApiKeys(): string[] {
  return readKeyList(STORAGE_KEY);
}

export function saveApiKeys(keys: string[]): string[] {
  return writeKeyList(STORAGE_KEY, keys);
}

export function getSavedOrcaApiKeys(): string[] {
  return readKeyList(ORCA_STORAGE_KEY);
}

export function saveOrcaApiKeys(keys: string[]): string[] {
  return writeKeyList(ORCA_STORAGE_KEY, keys);
}

export function getTotalSavedApiKeyCount(): number {
  return getSavedOrcaApiKeys().length + getSavedApiKeys().length;
}

export function getAIProviderMode(): AIProviderMode {
  try {
    const val = localStorage.getItem(PROVIDER_MODE_KEY);
    if (
      val === 'orcarouter_first' ||
      val === 'orcarouter_only' ||
      val === 'gemini_only'
    ) {
      return val;
    }
  } catch {
    // Ignore storage errors
  }
  return 'orcarouter_first';
}

export function saveAIProviderMode(mode: AIProviderMode): AIProviderMode {
  try {
    localStorage.setItem(PROVIDER_MODE_KEY, mode);
    window.dispatchEvent(new CustomEvent('orthosight-api-keys-changed'));
  } catch {
    // Ignore storage errors
  }
  return mode;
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
