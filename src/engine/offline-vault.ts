import { loadGame, MAX_IMPORT_FILE_SIZE, saveGame, validateSave, type SaveSlot } from './storage';
import type { GameState } from './types';

export const OFFLINE_VAULT_FORMAT = 'qunxiong-zhi-vault';
const VAULT_SLOTS: readonly SaveSlot[] = ['autosave', 'slot-1', 'slot-2', 'slot-3'];
const VAULT_LOCAL_KEYS = [
  'qunxiong-zhi:settings',
  'qunxiong-zhi:automation-library',
  'qunxiong-zhi:custom-generals',
  'qunxiong-zhi:achievements',
] as const;

type VaultLocalKey = (typeof VAULT_LOCAL_KEYS)[number];

export interface OfflineVaultPayload {
  format: typeof OFFLINE_VAULT_FORMAT;
  version: 1;
  exportedAt: string;
  saves: Partial<Record<SaveSlot, GameState>>;
  localData: Partial<Record<VaultLocalKey, string>>;
}

export async function exportOfflineVault(): Promise<string> {
  const saves: Partial<Record<SaveSlot, GameState>> = {};
  for (const slot of VAULT_SLOTS) {
    try {
      const loaded = await loadGame(slot);
      if (loaded) saves[slot] = loaded;
    } catch {
      // Skip unreadable slot without blocking remaining slots.
    }
  }
  const localData: Partial<Record<VaultLocalKey, string>> = {};
  if (typeof localStorage !== 'undefined') {
    for (const key of VAULT_LOCAL_KEYS) {
      try {
        const raw = localStorage.getItem(key);
        if (typeof raw === 'string' && raw.length <= MAX_IMPORT_FILE_SIZE) {
          localData[key] = raw;
        }
      } catch {
        // Ignore restricted storage access.
      }
    }
  }
  const payload: OfflineVaultPayload = {
    format: OFFLINE_VAULT_FORMAT,
    version: 1,
    exportedAt: new Date().toISOString(),
    saves,
    localData,
  };
  return JSON.stringify(payload, null, 2);
}

export async function importOfflineVault(text: string): Promise<{ restoredSlots: number; restoredPreferences: number }> {
  if (text.length > MAX_IMPORT_FILE_SIZE * 4) {
    throw new Error('离线宝匣备份文件过大，无法导入。');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('文件不是有效的离线宝匣 JSON 备份。');
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('离线宝匣备份结构无效。');
  }
  const envelope = parsed as Record<string, unknown>;
  if (envelope.format !== OFFLINE_VAULT_FORMAT || envelope.version !== 1) {
    throw new Error('不受支持的离线宝匣格式或版本。');
  }
  if (typeof envelope.saves !== 'object' || envelope.saves === null || Array.isArray(envelope.saves)) {
    throw new Error('离线宝匣中的存档集合无效。');
  }
  const rawSaves = envelope.saves as Record<string, unknown>;
  const validatedSaves: [SaveSlot, GameState][] = [];
  for (const [slot, candidate] of Object.entries(rawSaves)) {
    if (!(VAULT_SLOTS as readonly string[]).includes(slot)) {
      throw new Error(`离线宝匣包含无效存档槽位：${slot}`);
    }
    if (!validateSave(candidate)) {
      throw new Error(`存档槽位「${slot}」数据校验未通过，已中止恢复。`);
    }
    validatedSaves.push([slot as SaveSlot, candidate]);
  }
  let restoredPreferences = 0;
  if (envelope.localData !== undefined) {
    if (typeof envelope.localData !== 'object' || envelope.localData === null || Array.isArray(envelope.localData)) {
      throw new Error('离线宝匣的偏好配置数据无效。');
    }
    const rawLocal = envelope.localData as Record<string, unknown>;
    if (typeof localStorage !== 'undefined') {
      for (const key of VAULT_LOCAL_KEYS) {
        const entry = rawLocal[key];
        if (typeof entry === 'string' && entry.length <= MAX_IMPORT_FILE_SIZE) {
          localStorage.setItem(key, entry);
          restoredPreferences += 1;
        }
      }
    }
  }
  for (const [slot, state] of validatedSaves) {
    await saveGame(state, slot);
  }
  return { restoredSlots: validatedSaves.length, restoredPreferences };
}
