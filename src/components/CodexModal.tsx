import { useMemo, useState, type ReactNode } from 'react';
import {
  CITIES, CITY_LANDMARKS, FACTIONS, GENERALS, GENERAL_TRAIT_DESCRIPTIONS, PUK_SECRET_TRAITS, TREASURES,
  isCanonicalGeneral, type Archetype,
} from '../data/content';
import { SOLO_ACHIEVEMENTS, type AchievementStore } from '../engine/achievements';
import type { CustomGeneralDefinition } from '../engine/custom-generals';
import { CITY_SPECIALTIES, IMPERIAL_RANKS, UNIT_FORMATIONS } from '../engine/types';
import { Frame } from './ModalFrame';

type CodexTab = 'officers' | 'cities' | 'san11' | 'achievements';

const ARCHETYPE_NAMES: Record<Archetype, string> = {
  warlord: '统帅',
  warrior: '猛将',
  strategist: '谋士',
  governor: '内政',
  cavalry: '轻骑',
  naval: '水军',
};

const TERRAIN_NAMES = {
  plain: '平原',
  mountain: '山地',
  river: '江河',
  coast: '沿海',
  pass: '关隘',
} as const;

const FACTION_NAME_MAP = new Map<string, string>(FACTIONS.map((item) => [item.id, item.name]));

const HOTKEY_GUIDE: ReadonlyArray<[string, string]> = [
  ['Ctrl / ⌘ + K', '打开战略指令面板，快速定位城池或进入政务页面'],
  ['F5 / F9', '快速存至手动存档 1 / 一键快读（可用 Z 悔棋恢复）'],
  ['Z', '悔棋回溯上一步军令或自动方案（最多保留 16 步）'],
  ['F2 / `', '呼出「神策秘籍工具」（战局阶段与战场均可用）'],
  ['Q', '打开「朝堂议政 · 军师奏议」与四大国策诏令'],
  ['N', '打开「自建武将阁」，设计或派遣新武将'],
  ['B', '打开「群英宝鉴 · 图鉴与功勋殿」'],
  ['H / W', '开启《群雄春秋》史卷 / QXC1 限时战帖擂台'],
  ['C / G / D / T / A / E', '城池概览 / 名将录 / 外交 / 研习 / 自动方略 / 结束回合'],
];

export function CodexModal({
  customHeroes = [],
  achievements,
  close,
}: {
  customHeroes?: CustomGeneralDefinition[];
  achievements: AchievementStore;
  close: () => void;
}) {
  const [tab, setTab] = useState<CodexTab>('officers');
  const [query, setQuery] = useState('');
  const [terrainFilter, setTerrainFilter] = useState<string>('all');

  const officers = useMemo(() => {
    const canonical = GENERALS.filter((item) => isCanonicalGeneral(item));
    return [...customHeroes, ...canonical];
  }, [customHeroes]);

  const filteredOfficers = useMemo(() => {
    const q = query.trim();
    return officers.filter((item) => {
      if (!q) return true;
      return item.name.includes(q)
        || item.skill.includes(q)
        || item.traits.some((t) => t.includes(q))
        || (FACTION_NAME_MAP.get(item.affinity) ?? '').includes(q);
    });
  }, [officers, query]);

  const filteredCities = useMemo(() => {
    const q = query.trim();
    return CITIES.filter((city) => {
      if (terrainFilter !== 'all' && city.terrain !== terrainFilter) return false;
      if (!q) return true;
      return city.name.includes(q) || city.region.includes(q) || (CITY_LANDMARKS[city.id]?.verse ?? '').includes(q);
    });
  }, [query, terrainFilter]);

  const unlockedCount = Object.keys(achievements.unlocked).length;

  return <Frame title="群英宝鉴 · 单机离线百科与功勋殿" subtitle="收录全量 208 史实名将、九州 42 城地理志、三國志11 PUK 兵法宝鉴及单机功勋殿。" close={close} wide>
    <div className="overview-tabs" role="tablist" aria-label="群英宝鉴分类">
      <button type="button" role="tab" aria-selected={tab === 'officers'} className={tab === 'officers' ? 'tab-active' : ''} onClick={() => setTab('officers')}>武将图鉴 ({officers.length})</button>
      <button type="button" role="tab" aria-selected={tab === 'cities'} className={tab === 'cities' ? 'tab-active' : ''} onClick={() => setTab('cities')}>九州名城 ({CITIES.length})</button>
      <button type="button" role="tab" aria-selected={tab === 'san11'} className={tab === 'san11' ? 'tab-active' : ''} onClick={() => setTab('san11')}>名宝与兵法</button>
      <button type="button" role="tab" aria-selected={tab === 'achievements'} className={tab === 'achievements' ? 'tab-active' : ''} onClick={() => setTab('achievements')}>功勋殿 ({unlockedCount}/{SOLO_ACHIEVEMENTS.length})</button>
    </div>

    {(tab === 'officers' || tab === 'cities') && (
      <div className="codex-search-row">
        <label className="search-field">
          <span aria-hidden="true">⌕</span>
          <input
            aria-label={tab === 'officers' ? '检索图鉴武将、特技或势力' : '检索城池名、州域或风物'}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={tab === 'officers' ? '输入武将姓名、特技或势力名…' : '输入城池名、州域或名胜…'}
          />
        </label>
        {tab === 'cities' && (
          <select aria-label="按地形筛选城池" value={terrainFilter} onChange={(event) => setTerrainFilter(event.target.value)}>
            <option value="all">全部地形</option>
            {(Object.entries(TERRAIN_NAMES) as [keyof typeof TERRAIN_NAMES, string][]).map(([key, label]) => (
              <option key={key} value={key}>{label}</option>
            ))}
          </select>
        )}
      </div>
    )}

    {tab === 'officers' && (
      <div className="codex-grid" aria-label="武将图鉴列表">
        {filteredOfficers.slice(0, 80).map((general) => (
          <article key={general.id} className="codex-card">
            <div className="codex-card-head">
              <b>{general.name}</b>
              <small>{general.id.startsWith('custom-') ? '自建名将' : FACTION_NAME_MAP.get(general.affinity) ?? '在野'} · {ARCHETYPE_NAMES[general.archetype]}</small>
            </div>
            <div className="codex-stats">
              <span>武 {general.stats.warfare}</span>
              <span>智 {general.stats.strategy}</span>
              <span>政 {general.stats.governance}</span>
              <span>魅 {general.stats.charisma}</span>
            </div>
            <p className="codex-traits">
              特技：{general.traits.map((t) => <span key={t} title={GENERAL_TRAIT_DESCRIPTIONS[t] ?? ''}>{t}</span>).reduce((prev, curr, idx) => idx === 0 ? [curr] : [...prev, ' · ', curr], [] as ReactNode[])}
            </p>
            <small>战法「{general.skill}」· {general.born}–{general.died} 年</small>
          </article>
        ))}
        {filteredOfficers.length > 80 && <p className="modal-note">已匹配 {filteredOfficers.length} 位武将，展示前 80 条（请输入关键词进一步精确检索）。</p>}
      </div>
    )}

    {tab === 'cities' && (
      <div className="codex-grid" aria-label="九州名城列表">
        {filteredCities.map((city) => {
          const landmark = CITY_LANDMARKS[city.id];
          return <article key={city.id} className="codex-card">
            <div className="codex-card-head">
              <b>{city.name}</b>
              <small>{city.region} · {TERRAIN_NAMES[city.terrain]}</small>
            </div>
            <small>基础城防 {city.fortBase} 级 · 基础繁荣 {city.prosperity}% · 相邻 {city.neighbors.length} 城</small>
            {landmark && <p className="codex-landmark">【{landmark.seal}】{landmark.verse}</p>}
          </article>;
        })}
      </div>
    )}

    {tab === 'san11' && (
      <div className="codex-san11-sections">
        <section className="codex-section">
          <h3>单机快捷键速览</h3>
          <div className="codex-hotkey-grid">
            {HOTKEY_GUIDE.map(([keys, desc]) => (
              <div key={keys} className="codex-hotkey-item"><kbd>{keys}</kbd><span>{desc}</span></div>
            ))}
          </div>
        </section>
        <section className="codex-section">
          <h3>五兵科相克与攻城要义</h3>
          <div className="codex-grid">
            {Object.values(UNIT_FORMATIONS).map((form) => (
              <article key={form.name} className="codex-card"><b>{form.glyph} · {form.name}</b><p>{form.summary}</p></article>
            ))}
          </div>
        </section>
        <section className="codex-section">
          <h3>十二件传世名宝</h3>
          <div className="codex-grid">
            {TREASURES.map((item) => (
              <article key={item.id} className="codex-card">
                <div className="codex-card-head"><b>{item.glyph} · {item.name}</b><small>{item.category}</small></div>
                <p>{item.summary}</p>
              </article>
            ))}
          </div>
        </section>
        <section className="codex-section">
          <h3>六大秘传特技 · 五大唯一督府 · 六阶朝廷爵位</h3>
          <div className="codex-grid">
            {PUK_SECRET_TRAITS.map((trait) => (
              <article key={trait.id} className="codex-card"><b>秘传「{trait.id}」</b><p>{trait.summary}</p></article>
            ))}
            {Object.values(CITY_SPECIALTIES).map((spec) => (
              <article key={spec.name} className="codex-card"><b>督府 · {spec.name}</b><p>{spec.description}</p></article>
            ))}
            {Object.values(IMPERIAL_RANKS).map((rank) => (
              <article key={rank.name} className="codex-card"><b>爵位「{rank.name}」</b><p>{rank.minCities} 城 / {rank.minRenown} 声望 · 军令上限 {rank.maxActions} · 岁俸 +{rank.goldBonus}</p></article>
            ))}
          </div>
        </section>
      </div>
    )}

    {tab === 'achievements' && (
      <div className="codex-achievements-view">
        <div className="achievement-progress-bar" role="progressbar" aria-valuemin={0} aria-valuemax={SOLO_ACHIEVEMENTS.length} aria-valuenow={unlockedCount}>
          <span>已点亮霸业功勋：{unlockedCount} / {SOLO_ACHIEVEMENTS.length}</span>
          <div><i style={{ width: `${Math.round((unlockedCount / SOLO_ACHIEVEMENTS.length) * 100)}%` }} /></div>
        </div>
        <div className="codex-grid">
          {SOLO_ACHIEVEMENTS.map((item) => {
            const done = Boolean(achievements.unlocked[item.id]);
            return <article key={item.id} className={`achievement-card ${done ? 'achievement-unlocked' : ''}`}>
              <span className="achievement-seal" aria-hidden="true">{item.glyph}</span>
              <div>
                <b>{item.title}{done ? ' · 已达成' : ''}</b>
                <p>{item.description}</p>
              </div>
            </article>;
          })}
        </div>
        <section className="codex-section">
          <h3>个人名人堂战纪（{achievements.hallOfFame.length}）</h3>
          {achievements.hallOfFame.length === 0 ? (
            <p className="modal-note">尚无通关纪要，一统天下或完成剧本目标即可留名于此青史竹简。</p>
          ) : (
            <div className="hall-of-fame-list">
              {achievements.hallOfFame.map((entry) => (
                <article key={entry.id} className="hall-entry">
                  <b>{entry.scenarioName} · {entry.factionName}</b>
                  <small>{entry.year} 年大捷（耗时 {entry.turn} 季）· {entry.orthodox ? '正统青史本' : '神策推演本'}</small>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    )}
  </Frame>;
}
