import type { Dispatch, SetStateAction } from 'react';

export interface Settings {
  sound: boolean;
  reducedMotion: boolean;
  highContrast: boolean;
  largeText: boolean;
}

export type SettingsSetter = Dispatch<SetStateAction<Settings>>;
