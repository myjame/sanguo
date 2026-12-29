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
  undo: () => boolean;
  quickSave: () => boolean;
  gold: (amount?: number) => boolean;
  food: (amount?: number) => boolean;
  troops: (amount?: number, cityId?: string) => boolean;
  renown: (amount?: number) => boolean;
  ap: () => boolean;
  buffGeneral: (generalId?: string) => boolean;
  unlockPuk: () => boolean;
  treasures: () => boolean;
  promote: () => boolean;
  swear: () => boolean;
  spawnHero: (name?: string) => boolean;
  decree: (kind?: 'tuntian' | 'jianbi' | 'anmin' | 'dayue') => boolean;
  scout: () => boolean;
  tax: (policy?: 'light' | 'standard' | 'heavy') => boolean;
  relief: () => boolean;
  muster: () => boolean;
  conscript: () => boolean;
  feast: () => boolean;
  granary: () => boolean;
  comfort: () => boolean;
  drill: () => boolean;
  rest: () => boolean;
  forage: () => boolean;
  repair: () => boolean;
  market: () => boolean;
  settle: () => boolean;
  tribute: () => boolean;
  mounts: () => boolean;
  harass: () => boolean;
  dredge: () => boolean;
  levy: () => boolean;
  disband: () => boolean;
  survey: () => boolean;
  govern: () => boolean;
  daredevils: () => boolean;
  mint: () => boolean;
  oxen: () => boolean;
  salt: () => boolean;
  farm: () => boolean;
  herbs: () => boolean;
  beacon: () => boolean;
  grain: () => boolean;
  archery: () => boolean;
  courtesy: () => boolean;
  develop: () => boolean;
  tariff: () => boolean;
  hunt: () => boolean;
  volunteers: () => boolean;
  nets: () => boolean;
  banquet: () => boolean;
  pacify: () => boolean;
  capture: (cityId?: string) => boolean;
  battleMorale: () => boolean;
  battleReinforce: () => boolean;
  battleDemoralize: () => boolean;
  battleWin: () => boolean;
  win: () => boolean;
  eternal: () => boolean;
  unlockAchievements: () => boolean;
  challengeCode: (title?: string, maxTurns?: number) => string | null;
  victorySeal: () => string | null;
  shareCode: () => string | null;
}

declare global {
  interface Window {
    __SANGUO_CHEAT__?: SanguoCheatBridge;
  }
}
