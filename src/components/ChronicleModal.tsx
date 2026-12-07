import { useState } from 'react';
import { FACTIONS, SEASONAL_POETICS } from '../data/content';
import { IMPERIAL_RANKS, SEASONS, type GameLogEntry, type GameState } from '../engine/types';
import { copyTextOfflineSafe } from '../utils/clipboard';
import { Frame } from './ModalFrame';

type ChronicleFilter = 'all' | 'battle' | 'diplomacy' | 'domestic';

const LOG_KIND_SEAL: Record<GameLogEntry['kind'], string> = {
  battle: '军争',
  diplomacy: '盟策',
  economy: '国政',
  event: '天命',
  system: '实录',
};

export function exportChronicleMarkdown(state: GameState, ownedCount: number): string {
  const faction = state.factions[state.playerFaction];
  const factionName = FACTIONS.find((item) => item.id === state.playerFaction)?.name ?? state.playerFaction;
  const rankName = IMPERIAL_RANKS[faction.imperialRank ?? 'prefect'].name;
  const seasonLabel = `${state.year} 年${SEASONS[state.season]}（${SEASONAL_POETICS[state.season]}）`;
  const sealType = state.cheatUsed ? '神策推演本' : '正统青史本';
  const lines = [
    `# 《群雄春秋》 · ${state.scenarioName}`,
    '',
    `- **撰修势力**：${factionName}（${rankName} · ${sealType}）`,
    `- **纪元时令**：${seasonLabel} · 第 ${state.turn} 回合`,
    `- **国势汇总**：辖城 ${ownedCount} 座 · 声望 ${faction.renown} · 麾下将星 ${faction.roster.length} 位`,
    '',
    '## 编年大事记',
    ...state.log.map((entry) => `- [第 ${entry.turn} 回合 · ${LOG_KIND_SEAL[entry.kind]}] ${entry.text}`),
  ];
  return lines.join('\n');
}

export function ChronicleModal({ state, ownedCount, close }: {
  state: GameState;
  ownedCount: number;
  close: () => void;
}) {
  const [filter, setFilter] = useState<ChronicleFilter>('all');
  const [notice, setNotice] = useState('');
  const faction = state.factions[state.playerFaction];
  const factionName = FACTIONS.find((item) => item.id === state.playerFaction)?.name ?? state.playerFaction;
  const rankName = IMPERIAL_RANKS[faction.imperialRank ?? 'prefect'].name;
  const treasuryCount = (faction.treasury?.length ?? 0)
    + faction.roster.reduce((sum, id) => sum + (state.generals[id]?.treasureId ? 1 : 0), 0);
  const filteredEntries = state.log.filter((entry) => {
    if (filter === 'all') return true;
    if (filter === 'battle') return entry.kind === 'battle';
    if (filter === 'diplomacy') return entry.kind === 'diplomacy';
    return entry.kind === 'economy' || entry.kind === 'event' || entry.kind === 'system';
  });

  const handleCopyChronicle = async () => {
    const markdown = exportChronicleMarkdown(state, ownedCount);
    const copied = await copyTextOfflineSafe(markdown);
    if (copied) {
      setNotice('《群雄春秋》史卷已拓印至剪贴板。');
    } else {
      const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `chronicle-turn-${state.turn}.md`;
      anchor.click();
      URL.revokeObjectURL(url);
      setNotice('《群雄春秋》史卷已生成下载。');
    }
  };

  return <Frame title="群雄春秋 · 水墨史卷" subtitle={`${state.scenarioName} · ${factionName}建制纪实`} close={close} wide>
    <article className="chronicle-scroll">
      <header className="chronicle-header">
        <span className="chronicle-vermilion-seal" aria-hidden="true">史</span>
        <div className="chronicle-meta">
          <b>{state.year} 年{SEASONS[state.season]} · {SEASONAL_POETICS[state.season]} · 第 {state.turn} 回合</b>
          <small>{factionName} · {rankName} · 辖城 {ownedCount} 座 · 声望 {faction.renown} · 名宝 {treasuryCount} 件</small>
        </div>
        <span className={`chronicle-authenticity ${state.cheatUsed ? 'is-sandbox' : 'is-canon'}`}>
          {state.cheatUsed ? '神策推演' : '正统青史'}
        </span>
      </header>
      <div className="chronicle-toolbar">
        <div className="overview-tabs" role="tablist" aria-label="史卷分类">
          {([
            ['all', '全史'],
            ['battle', '军争'],
            ['diplomacy', '盟策'],
            ['domestic', '国政史事'],
          ] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={filter === id} className={filter === id ? 'tab-active' : ''} onClick={() => setFilter(id)}>{label}</button>
          ))}
        </div>
        <button type="button" className="button button-small button-gold chronicle-export-btn" onClick={() => { void handleCopyChronicle(); }}>拓印史卷</button>
      </div>
      {notice && <p className="chronicle-notice" role="status">{notice}</p>}
      <ol className="chronicle-entries">
        {filteredEntries.length ? filteredEntries.map((entry) => (
          <li key={entry.id} className={`chronicle-entry chronicle-kind-${entry.kind}`}>
            <span className="chronicle-entry-turn">第 {entry.turn} 回合</span>
            <span className="chronicle-entry-seal">{LOG_KIND_SEAL[entry.kind]}</span>
            <p>{entry.text}</p>
          </li>
        )) : <li className="chronicle-empty">此卷暂无所录之事。</li>}
      </ol>
    </article>
  </Frame>;
}
