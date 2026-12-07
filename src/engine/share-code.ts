import {
  normalizeAutomationOptions, normalizeAutomationSchemeName, parseAutomationLibrary,
  serializeAutomationLibrary, type SavedAutomationScheme,
} from './automation-preferences';
import type { AutomationOptions } from './automation';
import { MAX_IMPORT_FILE_SIZE, parseImportedSave } from './storage';
import type { GameState } from './types';

export const SAVE_SHARE_PREFIX = 'QXZ1:';
export const AUTOMATION_SHARE_PREFIX = 'QXA1:';
const AUTOMATION_SHARE_MAX_LENGTH = 64 * 1024;

export function encodeBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  const chunkSize = 0x8000;
  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function decodeBase64Url(encoded: string): string {
  const normalized = encoded.replace(/-/g, '+').replace(/_/g, '/');
  const padding = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  const binary = atob(normalized + padding);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return new TextDecoder().decode(bytes);
}

export function encodeSaveShareCode(state: GameState): string {
  return `${SAVE_SHARE_PREFIX}${encodeBase64Url(JSON.stringify({ version: 1, state }))}`;
}

export function decodeSaveShareCode(input: string): GameState {
  const trimmed = input.trim();
  if (!trimmed) throw new Error('请输入战局交换码。');
  if (trimmed.length > MAX_IMPORT_FILE_SIZE * 1.5) throw new Error('战局交换码过长，已超出安全上限。');

  let jsonText: string;
  if (trimmed.startsWith(SAVE_SHARE_PREFIX)) {
    try {
      jsonText = decodeBase64Url(trimmed.slice(SAVE_SHARE_PREFIX.length));
    } catch {
      throw new Error('战局交换码损坏，无法解码。');
    }
  } else if (trimmed.startsWith('{')) {
    jsonText = trimmed;
  } else {
    throw new Error('无法识别该战局交换码格式（应以 QXZ1: 开头）。');
  }

  return parseImportedSave(jsonText);
}

export function encodeAutomationShareCode(name: string, options: AutomationOptions): string {
  const schemeName = normalizeAutomationSchemeName(name) || '共享方略';
  const payload = serializeAutomationLibrary([{
    id: `shared-${Date.now().toString(36)}`,
    name: schemeName,
    options: normalizeAutomationOptions(options),
  }]);
  return `${AUTOMATION_SHARE_PREFIX}${encodeBase64Url(payload)}`;
}

export function decodeAutomationShareCode(input: string): SavedAutomationScheme[] {
  const trimmed = input.trim();
  if (!trimmed) throw new Error('请输入方略分享码。');
  if (trimmed.length > AUTOMATION_SHARE_MAX_LENGTH) throw new Error('方略分享码过长，请确认内容完整。');

  let jsonText: string;
  if (trimmed.startsWith(AUTOMATION_SHARE_PREFIX)) {
    try {
      jsonText = decodeBase64Url(trimmed.slice(AUTOMATION_SHARE_PREFIX.length));
    } catch {
      throw new Error('方略分享码损坏，无法解码。');
    }
  } else if (trimmed.startsWith('{')) {
    jsonText = trimmed;
  } else {
    throw new Error('无法识别该方略分享码格式（应以 QXA1: 开头）。');
  }

  return parseAutomationLibrary(jsonText).schemes;
}
