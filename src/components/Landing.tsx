import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import {
  CITIES, FACTIONS, FACTION_TEMPERAMENT_LABELS, GENERALS, SCENARIOS, getScenarioLeader,
  type FactionId,
} from '../data/content';
import type { SaveMetadata, SaveSlot } from '../engine/storage';
import type { GameDifficulty, GameState } from '../engine/types';
import type { AchievementStore } from '../engine/achievements';
import type { CustomGeneralDefinition } from '../engine/custom-generals';
import type { Settings, SettingsSetter } from '../app-types';
import { decodeSaveShareCode } from '../engine/share-code';
import { exportSave } from '../engine/storage';
import { ChallengeModal } from './ChallengeModal';
import { CodexModal } from './CodexModal';
import { CustomHeroModal } from './CustomHeroModal';
import type { ModalKind } from './StrategyModals';
import { SettingsModal } from './SettingsModal';
import { Frame } from './ModalFrame';

const DIFFICULTY_CHOICES = [
  { id: 'story', name: '从容', detail: 'AI 更谨慎' },
  { id: 'standard', name: '常规', detail: '标准 AI' },
  { id: 'veteran', name: '宿将', detail: '更积极扩张' },
] as const;

export function DifficultyPicker({ difficultyId, setDifficultyId }: {
  difficultyId: GameDifficulty;
  setDifficultyId: (difficulty: GameDifficulty) => void;
}) {
  const buttonRefs = useRef<HTMLButtonElement[]>([]);
  const selectedIndex = DIFFICULTY_CHOICES.findIndex((choice) => choice.id === difficultyId);

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const direction = event.key === 'ArrowRight' || event.key === 'ArrowDown'
      ? 1
      : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0;
    const nextIndex = direction === 0
      ? event.key === 'Home' ? 0 : event.key === 'End' ? DIFFICULTY_CHOICES.length - 1 : -1
      : (selectedIndex + direction + DIFFICULTY_CHOICES.length) % DIFFICULTY_CHOICES.length;
    if (nextIndex < 0) return;

    event.preventDefault();
    const choice = DIFFICULTY_CHOICES[nextIndex];
    setDifficultyId(choice.id);
    buttonRefs.current[nextIndex]?.focus();
  };

  return <div className="difficulty-options" role="radiogroup" aria-label="战局难度">
    {DIFFICULTY_CHOICES.map((choice, index) => {
      const selected = difficultyId === choice.id;
      return <button
        key={choice.id}
        ref={(element) => { if (element) buttonRefs.current[index] = element; }}
        type="button"
        role="radio"
        aria-checked={selected}
        tabIndex={selected ? 0 : -1}
        className={selected ? 'difficulty-selected' : ''}
        onClick={() => setDifficultyId(choice.id)}
        onKeyDown={handleKeyDown}
      ><b>{choice.name}</b><small>{choice.detail}</small></button>;
    })}
  </div>;
}

export function Landing({
  screen, setScreen, scenarioId, setScenarioId, factionId, setFactionId, difficultyId, setDifficultyId, activeFactions, selectedScenario,
  resumeSave, onContinue, onBegin, onManageSaves, onImport, modal, closeModal, onSettings, saves, refreshSaves, saveListError, onLoadSave,
  settings, setSettings, systemReducedMotion, toast, setToast, eternalRoster = false, setEternalRoster, onChallenges, onStartChallenge,
  customHeroes = [], onSaveCustomHeroes, includeCustomHeroes = false, setIncludeCustomHeroes, onCustomHeroes,
  achievements, onCodex,
}: {
  screen: 'home' | 'setup'; setScreen: (value: 'home' | 'setup') => void; scenarioId: string; setScenarioId: (value: string) => void;
  factionId: FactionId; setFactionId: (value: FactionId) => void; difficultyId: GameDifficulty; setDifficultyId: (value: GameDifficulty) => void; activeFactions: (typeof FACTIONS)[number][];
  selectedScenario: (typeof SCENARIOS)[number]; resumeSave: GameState | null; onContinue: () => void; onBegin: () => void;
  onManageSaves: () => void; onImport: (file: File) => void; modal: ModalKind; closeModal: () => void; onSettings: () => void; saves: SaveMetadata[];
  refreshSaves: () => Promise<boolean>; saveListError: string; onLoadSave: (slot: SaveSlot) => void | Promise<void>;
  settings: Settings; setSettings: SettingsSetter; systemReducedMotion: boolean;
  toast: string; setToast: (value: string) => void;
  eternalRoster?: boolean; setEternalRoster?: (value: boolean) => void; onChallenges?: () => void; onStartChallenge?: (state: GameState) => void;
  customHeroes?: CustomGeneralDefinition[]; onSaveCustomHeroes?: (next: CustomGeneralDefinition[]) => void;
  includeCustomHeroes?: boolean; setIncludeCustomHeroes?: (value: boolean) => void; onCustomHeroes?: () => void;
  achievements?: AchievementStore; onCodex?: () => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const active = activeFactions;
  const selectedFaction = activeFactions.find((faction) => faction.id === factionId)!;
  const selectScenario = (id: string) => {
    setScenarioId(id);
    const chosen = SCENARIOS.find((scenario) => scenario.id === id)!;
    if (!chosen.activeFactions.includes(factionId)) setFactionId(chosen.activeFactions[0]);
  };
  return <div className="landing-page">
    <header className="landing-topbar"><button className="brand-lockup" onClick={() => setScreen('home')}><span className="brand-seal">群</span><span><b>群雄志</b><small>三国策略战役</small></span></button><div className="top-actions"><span className="offline-tag"><i/>离线可玩 · 本地存档</span><button className="icon-button" onClick={() => setScreen('setup')} aria-label="开始新战役">＋</button></div></header>
    <main id="top" className="landing-content">
      {screen === 'home' && <section className="hero-panel">
        <div className="hero-copy"><h1>群雄志<br/><em>三国策略战役</em></h1><p>选择历史剧本，经营城池、调遣武将、缔结盟约，<br/>亲自指挥战斗或交由军师自动结算。</p><div className="hero-actions"><button className="button button-gold button-large" aria-label={resumeSave ? '继续上次战局' : '开始新战役'} onClick={resumeSave ? onContinue : () => setScreen('setup')}>{resumeSave ? '继续上次战局' : '开始新战役'}<span>↗</span></button>{resumeSave && <button className="button button-ghost button-large" onClick={() => setScreen('setup')}>新战役</button>}</div>{resumeSave && <div className="continue-note"><span>●</span>{resumeSave.scenarioName} · {resumeSave.year} 年{['春','夏','秋','冬'][resumeSave.season]} · 第 {resumeSave.turn} 回合</div>}</div>
        <div className="hero-art" aria-hidden="true"><div className="hero-disc"/><div className="hero-brush brush-one"/><div className="hero-brush brush-two"/><div className="hero-mountain mountain-a"/><div className="hero-mountain mountain-b"/><div className="hero-banner banner-red"><span>漢</span></div><div className="hero-banner banner-blue"><span>魏</span></div><div className="hero-spear spear-a"/><div className="hero-spear spear-b"/><div className="hero-stamp">逐鹿<br/>中原</div></div>
      </section>}

      {screen === 'setup' ? <section className="setup-section">
        <div className="section-heading"><div><h2>选择剧本</h2></div><button className="text-button" onClick={() => setScreen('home')}>返回主菜单</button></div>
        <div className="scenario-grid">{SCENARIOS.map((scenario) => <button key={scenario.id} onClick={() => selectScenario(scenario.id)} aria-pressed={scenarioId === scenario.id} className={`scenario-card ${scenarioId === scenario.id ? 'scenario-selected' : ''}`}><span className="scenario-year">{scenario.year}</span><span className="scenario-seal">{scenario.era.slice(-1)}</span><span className="scenario-copy"><b>{scenario.name}</b><small>{scenario.era}</small></span><span className="scenario-description">{scenario.description}</span><span className="scenario-underline"/></button>)}</div>
        <div className="section-heading faction-heading"><div><h2>选择势力</h2></div><span className="muted-label">{selectedScenario.year} 年 · {active.length} 方势力</span></div>
        <div className="faction-grid">{active.map((faction) => { const selected = faction.id === factionId; return <button key={faction.id} className={`faction-card ${selected ? 'faction-selected' : ''}`} style={{ '--faction-color': faction.color } as CSSProperties} aria-pressed={selected} onClick={() => setFactionId(faction.id)}><span className="faction-banner">{faction.name.slice(0,1)}</span><span className="faction-card-copy"><b>{faction.name}</b><small>{faction.epithet}</small><i>主公 · {getScenarioLeader(selectedScenario, faction.id)?.name ?? faction.leader}</i><i>AI 倾向 · {FACTION_TEMPERAMENT_LABELS[faction.temperament]}</i></span>{selected && <span className="selected-mark">✓</span>}</button>; })}</div>
        <div className="difficulty-row"><div><b>战局难度</b><small>不同难度调整 AI 战略审慎度，不额外修改资源或兵力。</small>{setEternalRoster && <label className="eternal-toggle-label"><input type="checkbox" checked={eternalRoster} onChange={(event) => setEternalRoster(event.target.checked)}/>跨时空英雄集结（全部名将不限生卒登场）</label>}{setIncludeCustomHeroes && <div className="custom-hero-setup-row"><label className="eternal-toggle-label"><input type="checkbox" checked={includeCustomHeroes} onChange={(event) => setIncludeCustomHeroes(event.target.checked)}/>携自建新武将入局（已收录 {customHeroes.length} 位）</label>{onCustomHeroes && <button type="button" className="text-button custom-hero-link-btn" onClick={onCustomHeroes}>打开自建武将阁 →</button>}</div>}</div><DifficultyPicker difficultyId={difficultyId} setDifficultyId={setDifficultyId}/></div>
        <div className="setup-footer"><div><b>{selectedScenario.name} · {selectedFaction.name}</b><span>{selectedScenario.objective}</span></div><button className="button button-gold button-large" onClick={onBegin}>开始征途 <span>→</span></button></div>
      </section> : <section className="campaign-intro"><div className="intro-card"><span className="eyebrow">本局可体验</span><div className="intro-features"><span><i>城</i><b>{CITIES.length} 座城池</b><small>经营 · 建设 · 调度</small></span><span><i>将</i><b>{new Set(GENERALS.map((general) => general.name)).size} 位武将</b><small>招贤 · 任命 · 养成</small></span><span><i>战</i><b>即时战场</b><small>亲自指挥或速决</small></span><span><i>史</i><b>{SCENARIOS.length} 段剧本</b><small>局势随你改写</small></span></div></div><div className="intro-callout"><span className="callout-seal">策</span><div><b>每一回合，天下都在变。</b><p>善用有限的军令，平衡钱粮、民心与前线。大军能破城，也会拖垮粮道。</p></div></div></section>}
      <footer className="landing-footer"><span>群雄志 · 网页策略战役</span><button onClick={onManageSaves}>存档管理</button>{onCustomHeroes && <button onClick={onCustomHeroes} aria-haspopup="dialog">自建武将</button>}{onCodex && <button onClick={onCodex} aria-haspopup="dialog">群英宝鉴</button>}{onChallenges && <button onClick={onChallenges} aria-haspopup="dialog">战帖擂台</button>}<button onClick={() => fileRef.current?.click()}>导入存档</button><button onClick={onSettings} aria-haspopup="dialog">设置</button></footer>
      <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(event) => { const file = event.target.files?.[0]; if (file) onImport(file); event.target.value = ''; }} />
    </main>
    {modal === 'saves' && <LandingSaveManager close={closeModal} saves={saves} saveListError={saveListError} onLoad={onLoadSave} onRefresh={refreshSaves} onImport={onImport} />}
    {modal === 'challenges' && <ChallengeModal state={null} close={closeModal} onStartChallenge={onStartChallenge} />}
    {modal === 'custom-heroes' && onSaveCustomHeroes && <CustomHeroModal state={null} heroes={customHeroes} onSaveHeroes={onSaveCustomHeroes} close={closeModal} />}
    {modal === 'codex' && achievements && <CodexModal customHeroes={customHeroes} achievements={achievements} close={closeModal} />}
    {modal === 'settings' && <SettingsModal close={closeModal} settings={settings} setSettings={setSettings} systemReducedMotion={systemReducedMotion} />}
    {toast && <div className="toast-notice" role="status">{toast}<button aria-label="关闭提示" onClick={() => setToast('')}>×</button></div>}
  </div>;
}

function LandingSaveManager({ close, saves, saveListError, onLoad, onRefresh, onImport }: { close: () => void; saves: SaveMetadata[]; saveListError: string; onLoad: (slot: SaveSlot) => void; onRefresh: () => Promise<boolean>; onImport?: (file: File) => void }) {
  const [message, setMessage] = useState('');
  const [shareCode, setShareCode] = useState('');
  useEffect(() => { void onRefresh(); }, [onRefresh]);
  const handleShareImport = () => {
    if (!onImport) return;
    try {
      const decoded = decodeSaveShareCode(shareCode);
      const serialized = exportSave(decoded);
      const file = new File([serialized], 'share-code.json', { type: 'application/json' });
      if (typeof file.text !== 'function') {
        Object.defineProperty(file, 'text', { configurable: true, value: async () => serialized });
      }
      onImport(file);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '战局交换码无效。');
    }
  };
  return <Frame title="本地存档" subtitle="选择存档或输入 Web 战局交换码继续战役。" close={close} wide>
    {saves.length ? <div className="save-slots">{saves.map((save) => <article className="save-slot" key={save.slot}>
      <div className="slot-icon">册</div>
      <div className="slot-copy"><b>{save.slot === 'autosave' ? '自动存档' : `手动存档 ${save.slot.slice(-1)}`}</b><small>{save.scenario} · {save.year} 年 · 第 {save.turn} 回合</small></div>
      <button className="button button-small button-gold" onClick={() => onLoad(save.slot)}>载入</button>
    </article>)}</div> : saveListError ? <div className="empty-state"><span>！</span><b>暂时无法读取存档</b><p>请检查浏览器存储权限后重试。</p></div> : <div className="empty-state"><span>册</span><b>尚无存档</b><p>开始战役后会自动创建本地存档。</p></div>}
    {onImport && <div className="share-code-row landing-share-row">
      <input
        type="text"
        aria-label="粘贴战局交换码"
        value={shareCode}
        onChange={(event) => setShareCode(event.target.value)}
        placeholder="粘贴 QXZ1:... 战局交换码直接载入"
      />
      <button type="button" className="button button-small button-gold" disabled={!shareCode.trim()} onClick={handleShareImport}>交换码载入</button>
    </div>}
    {saveListError && <p className="modal-note" role="alert">{saveListError}</p>}
    {message && <p className="modal-note" role="status">{message}</p>}
    <div className="modal-actions"><button className="button button-ghost" onClick={() => { void onRefresh().then((refreshed) => setMessage(refreshed ? '已刷新存档列表。' : '')); }}>刷新</button><button className="button button-ghost" onClick={close}>关闭</button></div>
  </Frame>;
}


