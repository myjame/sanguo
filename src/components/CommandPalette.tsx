import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { CITIES, FACTIONS } from '../data/content';
import type { GameState } from '../engine/types';
import { Frame } from './ModalFrame';
import type { ModalKind } from './StrategyModals';

interface CommandItem {
  id: string;
  label: string;
  detail: string;
  searchText: string;
  run: () => void | boolean;
}

type CampaignModal = Exclude<ModalKind, null>;

export function CommandPalette({
  state, close, onSelectCity, onOpenModal, onOpenAutomation, onSave, onSettings,
  canOpenCodex, canManageCustomHeroes,
}: {
  state: GameState;
  close: () => void;
  onSelectCity: (cityId: string) => boolean;
  onOpenModal: (modal: CampaignModal) => void;
  onOpenAutomation: () => void;
  onSave: () => void;
  onSettings: () => void;
  canOpenCodex: boolean;
  canManageCustomHeroes: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  useEffect(() => { inputRef.current?.focus(); }, []);
  const actions: CommandItem[] = [
    { id: 'cities', label: '城池总览', detail: '全境列表 · 收支与天下大势', searchText: '城池 总览 cities', run: () => onOpenModal('cities') },
    { id: 'generals', label: '武将名录', detail: '麾下将领 · 招募与俘虏', searchText: '武将 名将 将领 generals', run: () => onOpenModal('generals') },
    { id: 'court', label: '朝堂议政', detail: '军师奏议 · 国策诏令', searchText: '朝堂 军师 奏议 court', run: () => onOpenModal('court') },
    { id: 'diplomacy', label: '纵横外交', detail: '诸侯关系 · 盟约与军资换俘', searchText: '外交 诸侯 盟约 diplomacy', run: () => onOpenModal('diplomacy') },
    { id: 'technology', label: '科技研习', detail: '兵法研究 · 秘传特技', searchText: '科技 研究 研习 秘传 technology', run: () => onOpenModal('technology') },
    { id: 'chronicle', label: '群雄春秋', detail: '军争与国政编年史', searchText: '史册 史卷 战报 chronicle', run: () => onOpenModal('chronicle') },
    { id: 'challenges', label: '战帖擂台', detail: '限时战帖 · 捷报验印', searchText: '战帖 擂台 挑战 challenges', run: () => onOpenModal('challenges') },
    ...(canManageCustomHeroes ? [{ id: 'custom-heroes', label: '自建武将阁', detail: '编辑或派遣自建武将', searchText: '自建 新将 custom heroes', run: () => onOpenModal('custom-heroes') }] : []),
    { id: 'automation', label: '自动方略', detail: '编排并推演多季军令', searchText: '自动 方案 方略 推演 automation', run: onOpenAutomation },
    ...(canOpenCodex ? [{ id: 'codex', label: '群英宝鉴', detail: '武将、城池、兵科与功勋百科', searchText: '宝鉴 图鉴 百科 功勋 codex', run: () => onOpenModal('codex') }] : []),
    { id: 'saves', label: '存档管理', detail: '管理存档、导入导出与战局交换码', searchText: '存档 保存 读档 交换码 saves', run: onSave },
    { id: 'settings', label: '游戏设置', detail: '音效、动画、对比度与字号', searchText: '设置 音效 动画 settings', run: onSettings },
  ];
  const cities: CommandItem[] = CITIES.map((definition) => {
    const ownerId = state.cities[definition.id]?.owner;
    const owner = ownerId ? FACTIONS.find((faction) => faction.id === ownerId) : undefined;
    return {
      id: `city:${definition.id}`,
      label: `定位：${definition.name}`,
      detail: `${owner?.name ?? '中立'} · ${definition.region} · 地图选城`,
      searchText: `${definition.name} ${definition.region} ${owner?.name ?? '中立'} 城池 地图 定位`,
      run: () => onSelectCity(definition.id),
    };
  });
  const normalizedQuery = query.trim().toLocaleLowerCase('zh-CN');
  const matched = [...actions, ...cities].filter((item) => !normalizedQuery
    || `${item.label} ${item.detail} ${item.searchText}`.toLocaleLowerCase('zh-CN').includes(normalizedQuery));
  const visible = matched.slice(0, 12);
  const selectionIndex = Math.min(activeIndex, Math.max(0, visible.length - 1));
  const execute = (item: CommandItem | undefined) => {
    if (!item || item.run() === false) return;
    close();
  };
  const navigate = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (visible.length === 0) return;
      event.preventDefault();
      setActiveIndex((current) => (current + (event.key === 'ArrowDown' ? 1 : -1) + visible.length) % visible.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      execute(visible[selectionIndex]);
    }
  };

  return <Frame title="战局指令" subtitle="搜索城池、政务面板与桌面操作 · Ctrl + K 呼出 · Esc 关闭" close={close} className="command-palette-dialog">
    <div className="command-palette-search">
      <label htmlFor="command-palette-query">输入城名或指令</label>
      <input
        ref={inputRef}
        id="command-palette-query"
        type="search"
        autoFocus
        autoComplete="off"
        role="combobox"
        aria-expanded="true"
        aria-controls="command-palette-results"
        aria-activedescendant={visible.length ? `command-palette-option-${selectionIndex}` : undefined}
        aria-label="搜索城池或战略指令"
        placeholder="例如：长安、外交、存档管理"
        value={query}
        onChange={(event) => { setQuery(event.target.value); setActiveIndex(0); }}
        onKeyDown={navigate}
      />
      <kbd>Ctrl K</kbd>
    </div>
    <p className="command-palette-hint" role="status">{normalizedQuery
      ? `${matched.length} 项匹配${matched.length > 12 ? ' · 仅显示前 12 项' : ''}`
      : '输入城市名即可定位地图；↑ / ↓ 选择，Enter 执行。'}</p>
    <div id="command-palette-results" className="command-palette-results" role="listbox" aria-label="匹配的战略指令">
      {visible.map((item, index) => <button
        key={item.id}
        id={`command-palette-option-${index}`}
        type="button"
        role="option"
        aria-selected={index === selectionIndex}
        className={index === selectionIndex ? 'command-palette-option active' : 'command-palette-option'}
        onPointerMove={() => setActiveIndex(index)}
        onClick={() => execute(item)}
      >
        <span><b>{item.label}</b><small>{item.detail}</small></span>
        <i aria-hidden="true">↵</i>
      </button>)}
      {visible.length === 0 && <p className="command-palette-empty">没有找到相符的城池或指令。</p>}
    </div>
  </Frame>;
}
