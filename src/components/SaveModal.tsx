import type { ChangeEvent } from 'react';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { decodeSaveShareCode, encodeSaveShareCode } from '../engine/share-code';
import { exportSave, saveSlotName, type SaveMetadata, type SaveSlot } from '../engine/storage';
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
  const refreshRequest = useRef<Promise<boolean> | null>(null);
  const saveListErrorId = useId();
  const [refreshing, setRefreshing] = useState(false);
  const [shareCode, setShareCode] = useState('');
  const [shareStatus, setShareStatus] = useState('');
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
    try {
      await navigator.clipboard?.writeText(code);
      setShareStatus('战局交换码已生成并复制到剪贴板，可直接发送给好友。');
    } catch {
      setShareStatus('战局交换码已生成，可全选复制下方交换码。');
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
  </Frame>;
}
