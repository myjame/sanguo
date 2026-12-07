import type { Dispatch, SetStateAction } from 'react';

export interface Settings {
  sound: boolean;
  reducedMotion: boolean;
  highContrast: boolean;
  largeText: boolean;
}

export type SettingsSetter = Dispatch<SetStateAction<Settings>>;

export interface SanguoCheatBridge {
  help: () => string[];
  open: () => boolean;
  state: () => unknown;
  gold: (amount?: number) => boolean;
  food: (amount?: number) => boolean;
  troops: (amount?: number, cityId?: string) => boolean;
  renown: (amount?: number) => boolean;
  ap: () => boolean;
  buffGeneral: (generalId?: string) => boolean;
  unlockPuk: () => boolean;
  treasures: () => boolean;
  promote: () => boolean;
  pacify: () => boolean;
  capture: (cityId?: string) => boolean;
  battleMorale: () => boolean;
  battleReinforce: () => boolean;
  battleWin: () => boolean;
  win: () => boolean;
  shareCode: () => string | null;
}

declare global {
  interface Window {
    __SANGUO_CHEAT__?: SanguoCheatBridge;
  }
}
