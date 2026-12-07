import type { ChangeEvent } from 'react';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { decodeSaveShareCode, encodeSaveShareCode } from '../engine/share-code';
import { exportOfflineVault, importOfflineVault } from '../engine/offline-vault';
import { exportSave, saveSlotName, type SaveMetadata, type SaveSlot } from '../engine/storage';
import { copyTextOfflineSafe } from '../utils/clipboard';
import type { GameState } from '../engine/types';
import { Frame } from './ModalFrame';

interface SaveModalProps {
  state: GameState;
  close: () => void;
  saves: SaveMetadata[];
  saveListError: string;
  onRefresh: () => Promise<boolean>;
  onSave: (slot: SaveSlot) => void;
  onLoad: (slot: SaveSlot) => void;
  onExport: () => void;
  onImport: (file: File) => void;
}
export function SaveModal({ state, close, saves, saveListError, onRefresh, onSave, onLoad, onExport, onImport }: SaveModalProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const vaultFileRef = useRef<HTMLInputElement>(null);
  const refreshRequest = useRef<Promise<boolean> | null>(null);
  const saveListErrorId = useId();
  const [refreshing, setRefreshing] = useState(false);
  const [shareCode, setShareCode] = useState('');
  const [shareStatus, setShareStatus] = useState('');
  const [vaultStatus, setVaultStatus] = useState('');
  const slots: SaveSlot[] = ['autosave', 'slot-1', 'slot-2', 'slot-3'];
  const refresh = useCallback(async () => {
    if (refreshRequest.current) return refreshRequest.current;

    setRefreshing(true);
    const request = Promise.resolve().then(onRefresh);
    refreshRequest.current = request;
    try {
      return await request;
    } catch {
      return false;
    } finally {
      if (refreshRequest.current === request) {
        refreshRequest.current = null;
        setRefreshing(false);
      }
    }
  }, [onRefresh]);
  useEffect(() => { void refresh(); }, [refresh]);
  const onFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) onImport(file);
    event.target.value = '';
  };
  const generateShareCode = async () => {
    const code = encodeSaveShareCode(state);
    setShareCode(code);
    const copied = await copyTextOfflineSafe(code);
    setShareStatus(copied ? '战局交换码已生成并复制到剪贴板，可直接发送给好友。' : '战局交换码已生成，可全选复制下方交换码。');
  };
  const exportVault = async () => {
    try {
      const payload = await exportOfflineVault();
      const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = '群雄志-全量离线宝匣备份.json';
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1200);
      setVaultStatus('已导出全量离线宝匣备份（包含全部存档槽位、方略库与系统设置）。');
    } catch {
      setVaultStatus('导出全量宝匣失败，请重试。');
    }
  };
  const onVaultFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const result = await importOfflineVault(text);
      await onRefresh();
      setVaultStatus(`已从离线宝匣恢复 ${result.restoredSlots} 份存档与 ${result.restoredPreferences} 项本地配置。`);
    } catch (error) {
      setVaultStatus(error instanceof Error ? error.message : '恢复离线宝匣失败。');
    }
  };
  const importShareCode = () => {
    try {
      const decoded = decodeSaveShareCode(shareCode);
      const serialized = exportSave(decoded);
      const file = new File([serialized], 'share-code.json', { type: 'application/json' });
      if (typeof file.text !== 'function') {
        Object.defineProperty(file, 'text', { configurable: true, value: async () => serialized });
      }
      onImport(file);
      setShareStatus('已解析战局交换码，正在载入战局。');
    } catch (error) {
      setShareStatus(error instanceof Error ? error.message : '战局交换码无效。');
    }
  };
  return <Frame title="存档管理" subtitle="每次军令和回合结算后自动保存，实时交战中每五秒留档。" close={close} wide>
    <div className="save-summary"><span className="save-symbol">简</span><div><b>{state.scenarioName} · {state.year} 年{['春','夏','秋','冬'][state.season]}</b><small>{state.turn} 回合 · {state.factions[state.playerFaction].roster.length} 位武将 · {Object.values(state.cities).filter((city) => city.owner === state.playerFaction).length} 座城</small></div><button className="button button-small button-ghost" onClick={onExport}>导出备份</button></div>
    {saveListError && <p id={saveListErrorId} className="modal-note" role="alert">{saveListError}</p>}
    <div className="save-slots">
      {slots.map((slot) => {
        const save = saves.find((item) => item.slot === slot);
        const name = saveSlotName(slot);
        const saveDescription = saveListError ? saveListErrorId : undefined;
        return <article className="save-slot" key={slot}>
          <div className="slot-icon">{slot === 'autosave' ? '⟳' : '册'}</div>
          <div className="slot-copy">
            <b>{name}</b>
            <small>{save ? `${save.scenario} · ${save.year} 年 · 第 ${save.turn} 回合 · ${new Date(save.updatedAt).toLocaleString('zh-CN')}`
              : saveListError ? '暂时无法读取' : '空白存档位'}</small>
          </div>
          <div className="slot-actions">
            <button
              className="button button-small button-gold"
              aria-label={`保存至${name}`}
              aria-describedby={saveDescription}
              disabled={Boolean(saveListError)}
              title={saveListError ? '先重新读取存档，避免覆盖已有存档。' : undefined}
              onClick={() => {
                if (!save || slot === 'autosave' || window.confirm(`覆盖${name}？`)) onSave(slot);
              }}
            >保存当前</button>
            {save && <button className="button button-small button-ghost" aria-label={`载入${name}`} onClick={() => onLoad(slot)}>载入</button>}
          </div>
        </article>;
      })}
    </div>
    {refreshing && saveListError && <p className="modal-note" role="status">正在重新读取存档列表…</p>}
    {saveListError && <div className="modal-actions">
      <button
        className="button button-ghost"
        aria-describedby={saveListErrorId}
        aria-busy={refreshing}
        disabled={refreshing}
        onClick={() => { void refresh(); }}
      >{refreshing ? '正在读取…' : '重试读取'}</button>
    </div>}
    <div className="import-line"><input ref={fileRef} type="file" accept="application/json,.json" onChange={onFile} hidden/><button className="button button-ghost" onClick={() => fileRef.current?.click()}>导入存档 JSON</button><small>导入前会校验版本与地图数据，不会执行文件中的脚本。</small></div>
    <section className="share-code-panel" aria-label="Web 战局交换码">
      <div className="share-code-head">
        <b>Web 战局交换码</b>
        <small>复制「QXZ1:」代码跨设备/联机好友交换战局</small>
      </div>
      <div className="share-code-row">
        <input
          type="text"
          aria-label="战局交换码"
          value={shareCode}
          onChange={(event) => setShareCode(event.target.value)}
          placeholder="点击生成或粘贴 QXZ1:... 战局交换码"
        />
        <button type="button" className="button button-small button-ghost" onClick={() => { void generateShareCode(); }}>生成交换码</button>
        <button type="button" className="button button-small button-gold" disabled={!shareCode.trim()} onClick={importShareCode}>交换码载入</button>
      </div>
      {shareStatus && <p className="modal-note share-code-feedback" role="status">{shareStatus}</p>}
    </section>
    <section className="share-code-panel vault-panel" aria-label="单机全量宝匣备份">
      <div className="share-code-head">
        <b>单机全量宝匣备份</b>
        <small>一键打包或还原全部 4 个存档位、自动方略库、自建武将与设置，离线换机无忧</small>
      </div>
      <div className="vault-actions-row">
        <input ref={vaultFileRef} type="file" accept="application/json,.json" onChange={(event) => { void onVaultFile(event); }} hidden />
        <button type="button" className="button button-small button-ghost" onClick={() => { void exportVault(); }}>导出全量宝匣</button>
        <button type="button" className="button button-small button-ghost" onClick={() => vaultFileRef.current?.click()}>导入全量宝匣</button>
      </div>
      {vaultStatus && <p className="modal-note share-code-feedback" role="status">{vaultStatus}</p>}
    </section>
  </Frame>;
}
