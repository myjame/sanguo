import { useId } from 'react';
import type { Settings, SettingsSetter } from '../app-types';
import { Frame } from './ModalFrame';

const SETTINGS_OPTIONS = [
  { key: 'sound', label: '界面音效', help: '播放军令提示音。' },
  { key: 'reducedMotion', label: '始终减少动效', help: '关闭时跟随系统设置。' },
  { key: 'highContrast', label: '高对比度', help: '让文字和地图标记更醒目。' },
  { key: 'largeText', label: '大字模式', help: '放大说明、状态和地图文字。' },
] as const satisfies ReadonlyArray<{ key: keyof Settings; label: string; help: string }>;

interface SettingsModalProps {
  close: () => void;
  settings: Settings;
  setSettings: SettingsSetter;
  systemReducedMotion: boolean;
}

export function SettingsModal({ close, settings, setSettings, systemReducedMotion }: SettingsModalProps) {
  const id = useId();

  return <Frame title="设置" subtitle="更改立即生效，保存在此浏览器。" close={close} className="settings-modal">
    <div className="settings-list">
      {SETTINGS_OPTIONS.map(({ key, label, help }) => {
        const enabled = settings[key];
        const followsSystem = key === 'reducedMotion' && !enabled;
        const description = followsSystem && systemReducedMotion
          ? '系统已开启减动。关闭此开关后仍会跟随系统。'
          : help;
        const status = followsSystem ? '跟随系统' : enabled ? '已开启' : '已关闭';
        const descriptionId = `${id}-${key}`;

        return <button
          className="setting-row"
          key={key}
          type="button"
          role="switch"
          aria-label={label}
          aria-checked={enabled}
          aria-describedby={descriptionId}
          onClick={() => setSettings((current) => ({ ...current, [key]: !current[key] }))}
        >
          <span className="setting-copy">
            <strong>{label}</strong>
            <span id={descriptionId}>{description}</span>
          </span>
          <span className="setting-control" data-checked={enabled} aria-hidden="true">
            <span>{status}</span>
            <span className="setting-switch-track"><span /></span>
          </span>
        </button>;
      })}
    </div>
  </Frame>;
}
