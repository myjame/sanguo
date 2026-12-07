import { useState } from 'react';
import { GENERAL_TRAIT_DESCRIPTIONS, HISTORICAL_GENERAL_NAMES, type Archetype } from '../data/content';
import {
  createRandomCustomHeroDraft, CUSTOM_GENERAL_IDS, CUSTOM_HERO_TEMPLATES, isValidCustomGeneral,
  MAX_CUSTOM_GENERALS, saveStoredCustomGenerals, type CustomGeneralDefinition,
} from '../engine/custom-generals';
import { GENERAL_STAT_LABELS, type GameCommand, type GameState, type GeneralStatKey } from '../engine/types';
import { Frame } from './ModalFrame';

const ARCHETYPE_LABELS: Record<Archetype, string> = {
  warlord: '统帅主将',
  warrior: '猛将冲阵',
  strategist: '谋士军师',
  governor: '内政贤臣',
  cavalry: '轻骑突击',
  naval: '水军都督',
};

const TRAIT_KEYS = Object.keys(GENERAL_TRAIT_DESCRIPTIONS);

export function CustomHeroModal({
  state = null,
  heroes,
  onSaveHeroes,
  dispatch,
  close,
}: {
  state?: GameState | null;
  heroes: CustomGeneralDefinition[];
  onSaveHeroes: (next: CustomGeneralDefinition[]) => void;
  dispatch?: (command: GameCommand) => boolean;
  close: () => void;
}) {
  const [draft, setDraft] = useState<CustomGeneralDefinition>(() => createRandomCustomHeroDraft(heroes));
  const [feedback, setFeedback] = useState('');

  const deployedIds = new Set((state?.customGenerals ?? []).map((item) => item.id));
  const deployedNames = new Set((state?.customGenerals ?? []).map((item) => item.name));

  const applyTemplate = (templateIndex: number) => {
    const tpl = CUSTOM_HERO_TEMPLATES[templateIndex];
    if (!tpl) return;
    setDraft((current) => ({
      ...current,
      archetype: tpl.archetype,
      stats: { ...tpl.stats },
      traits: [...tpl.traits],
      skill: tpl.skill,
      skillDescription: tpl.skillDescription,
      biography: tpl.biography,
    }));
    setFeedback(`已套用「${tpl.label}」能力模版。`);
  };

  const toggleTrait = (trait: string) => {
    setDraft((current) => {
      const exists = current.traits.includes(trait);
      if (exists) return { ...current, traits: current.traits.filter((item) => item !== trait) };
      if (current.traits.length >= 3) {
        setFeedback('每位自建武将最多佩带 3 项特技，请先取消一项。');
        return current;
      }
      return { ...current, traits: [...current.traits, trait] };
    });
  };

  const saveHero = () => {
    const trimmedName = draft.name.trim();
    if (!trimmedName || trimmedName.length > 12) {
      setFeedback('武将姓名须为 1 至 12 字。');
      return;
    }
    if (HISTORICAL_GENERAL_NAMES.has(trimmedName)) {
      setFeedback(`「${trimmedName}」与三国史实名将重名，请另拟表字或别号。`);
      return;
    }
    if (heroes.some((item) => item.name === trimmedName && item.id !== draft.id)) {
      setFeedback(`名册中已有名为「${trimmedName}」的自建武将。`);
      return;
    }
    const editingExisting = heroes.some((item) => item.id === draft.id);
    const targetId = editingExisting
      ? draft.id
      : CUSTOM_GENERAL_IDS.find((id) => !heroes.some((item) => item.id === id));
    if (!targetId) {
      setFeedback(`本地自建武将已达 ${MAX_CUSTOM_GENERALS} 位上限，请先编辑或移除旧武将。`);
      return;
    }
    const normalized: CustomGeneralDefinition = {
      ...draft,
      id: targetId,
      name: trimmedName,
      affinity: 'unaffiliated',
      born: 150,
      died: 300,
      skill: draft.skill.trim() || '奇策破阵',
      skillDescription: draft.skillDescription.trim() || '统率麾下锐士冲锋破敌。',
      biography: (draft.biography ?? '').trim(),
    };
    if (!isValidCustomGeneral(normalized)) {
      setFeedback('武将设定存在不合法字段，请检查各项输入。');
      return;
    }
    const next = editingExisting
      ? heroes.map((item) => (item.id === targetId ? normalized : item))
      : [...heroes, normalized];
    const saved = saveStoredCustomGenerals(next);
    onSaveHeroes(saved);
    setDraft(createRandomCustomHeroDraft(saved));
    setFeedback(`已将自建新将「${normalized.name}」录入本地名册。`);
  };

  const removeHero = (id: string) => {
    const next = saveStoredCustomGenerals(heroes.filter((item) => item.id !== id));
    onSaveHeroes(next);
    if (draft.id === id) setDraft(createRandomCustomHeroDraft(next));
    setFeedback('已从本地名册移除该自建武将。');
  };

  const deployHero = (hero: CustomGeneralDefinition) => {
    if (!state || !dispatch) return;
    if (dispatch({ type: 'DEPLOY_CUSTOM_GENERAL', general: hero })) {
      setFeedback(`自建名将「${hero.name}」已奉诏投效当前势力！`);
    }
  };

  const totalStats = draft.stats.warfare + draft.stats.strategy + draft.stats.governance + draft.stats.charisma;

  return <Frame title="自建武将阁 · 群英新造" subtitle="对齐《三国志 11 威力加强版》新武将登录工坊 · 纯本地存储，可携入新战役或局中随时派遣参战。" close={close} wide>
    <div className="custom-hero-layout">
      <section className="custom-hero-editor" aria-label="武将属性编辑">
        <div className="custom-hero-templates">
          <span>快速模版：</span>
          {CUSTOM_HERO_TEMPLATES.map((tpl, index) => (
            <button key={tpl.label} type="button" className="button button-small button-ghost" onClick={() => applyTemplate(index)}>{tpl.label}</button>
          ))}
          <button
            type="button"
            className="button button-small button-ghost"
            onClick={() => {
              setDraft(createRandomCustomHeroDraft(heroes));
              setFeedback('已生成全新随机英杰草稿。');
            }}
          >随机名号</button>
        </div>

        <div className="custom-hero-basics">
          <label className="form-field">
            <span>武将姓名（不可与 208 史实名将重名）</span>
            <input
              type="text"
              maxLength={12}
              aria-label="自建武将姓名"
              value={draft.name}
              onChange={(event) => setDraft({ ...draft, name: event.target.value })}
            />
          </label>
          <label className="form-field">
            <span>兵科定位</span>
            <select
              aria-label="自建武将兵科"
              value={draft.archetype}
              onChange={(event) => setDraft({ ...draft, archetype: event.target.value as Archetype })}
            >
              {(Object.entries(ARCHETYPE_LABELS) as [Archetype, string][]).map(([key, label]) => (
                <option key={key} value={key}>{label}</option>
              ))}
            </select>
          </label>
        </div>

        <div className="custom-hero-stats">
          <div className="custom-hero-stats-head">
            <b>四维能力（30 – 100）</b>
            <small>总和：{totalStats} / 400</small>
          </div>
          {(['warfare', 'strategy', 'governance', 'charisma'] as GeneralStatKey[]).map((key) => (
            <label key={key} className="custom-stat-slider">
              <span>{GENERAL_STAT_LABELS[key]} <b>{draft.stats[key]}</b></span>
              <input
                type="range"
                min={30}
                max={100}
                aria-label={`自建武将${GENERAL_STAT_LABELS[key]}`}
                value={draft.stats[key]}
                onChange={(event) => setDraft({
                  ...draft,
                  stats: { ...draft.stats, [key]: Number(event.target.value) },
                })}
              />
            </label>
          ))}
        </div>

        <div className="custom-hero-traits">
          <span>随身特技（已选 {draft.traits.length}/3）</span>
          <div className="trait-chip-grid">
            {TRAIT_KEYS.map((trait) => {
              const selected = draft.traits.includes(trait);
              return <button
                key={trait}
                type="button"
                aria-pressed={selected}
                title={GENERAL_TRAIT_DESCRIPTIONS[trait]}
                className={`trait-chip ${selected ? 'trait-chip-active' : ''}`}
                onClick={() => toggleTrait(trait)}
              >{trait}</button>;
            })}
          </div>
        </div>

        <div className="custom-hero-basics">
          <label className="form-field">
            <span>专属战法名</span>
            <input
              type="text"
              maxLength={12}
              aria-label="专属战法名"
              value={draft.skill}
              onChange={(event) => setDraft({ ...draft, skill: event.target.value })}
            />
          </label>
          <label className="form-field">
            <span>战法效果简述</span>
            <input
              type="text"
              maxLength={80}
              aria-label="战法效果简述"
              value={draft.skillDescription}
              onChange={(event) => setDraft({ ...draft, skillDescription: event.target.value })}
            />
          </label>
        </div>

        <label className="form-field">
          <span>人物小传（选填）</span>
          <input
            type="text"
            maxLength={160}
            aria-label="人物小传"
            value={draft.biography ?? ''}
            onChange={(event) => setDraft({ ...draft, biography: event.target.value })}
          />
        </label>

        <div className="modal-actions">
          <button type="button" className="button button-gold" onClick={saveHero}>收录至本地名册</button>
        </div>
      </section>

      <section className="custom-hero-roster" aria-label="已收录自建武将">
        <h3>本地名册（{heroes.length} / {MAX_CUSTOM_GENERALS}）</h3>
        {heroes.length === 0 ? (
          <p className="modal-note">尚无自建武将。请在左侧拟定姓名、四维与特技后收录。</p>
        ) : (
          <div className="custom-hero-cards">
            {heroes.map((hero) => {
              const alreadyInCampaign = deployedIds.has(hero.id) || deployedNames.has(hero.name);
              return <article key={hero.id} className="custom-hero-card">
                <div>
                  <b>{hero.name}</b>
                  <small>{ARCHETYPE_LABELS[hero.archetype]} · 武 {hero.stats.warfare} / 智 {hero.stats.strategy} / 政 {hero.stats.governance} / 魅 {hero.stats.charisma}</small>
                  <small>特技：{hero.traits.join('、') || '无'} · 战法：{hero.skill}</small>
                </div>
                <div className="custom-hero-card-actions">
                  <button type="button" className="button button-small button-ghost" onClick={() => setDraft(structuredClone(hero))}>编辑</button>
                  {state && dispatch && state.phase === 'planning' && (
                    <button
                      type="button"
                      className="button button-small button-gold"
                      disabled={alreadyInCampaign}
                      onClick={() => deployHero(hero)}
                    >{alreadyInCampaign ? '已在阵中' : '立即投效'}</button>
                  )}
                  <button type="button" className="button button-small button-ghost" onClick={() => removeHero(hero.id)}>移除</button>
                </div>
              </article>;
            })}
          </div>
        )}
      </section>
    </div>
    {feedback && <p className="modal-note" role="status">{feedback}</p>}
  </Frame>;
}
