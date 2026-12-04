import { useId, useState } from 'react';
import { CITY_BY_ID } from '../data/content';
import { DEFAULT_HISTORICAL_EVENT_PROFILE, HISTORICAL_EVENT_PROFILES_BY_ID } from '../data/historical-events';
import { getOwnedCities } from '../engine/engine';
import type { GameCommand, GameState, HistoricalEventChoice } from '../engine/types';
import { Frame } from './ModalFrame';

interface HistoricalEventModalProps {
  state: GameState;
  dispatch: (command: GameCommand) => boolean;
}

export function HistoricalEventModal({ state, dispatch }: HistoricalEventModalProps) {
  const event = state.pendingEvent;
  const ownedCities = getOwnedCities(state);
  const [choice, setChoice] = useState<HistoricalEventChoice>(event?.choices[0]?.id ?? 'relief');
  const [cityId, setCityId] = useState(() => ownedCities.find((city) => city.id === state.selectedCityId)?.id ?? ownedCities[0]?.id ?? '');
  const [dismissed, setDismissed] = useState(false);
  const noteId = useId();
  if (!event || dismissed) return null;

  const faction = state.factions[state.playerFaction];
  const mobilizeCity = ownedCities.find((city) => city.id === cityId);
  const choiceLabel = event.choices.find((item) => item.id === choice)?.label;
  const profile = event.outcomeProfile ? HISTORICAL_EVENT_PROFILES_BY_ID[event.outcomeProfile] : undefined;
  const effects = (profile ?? DEFAULT_HISTORICAL_EVENT_PROFILE).effects;
  let blockedReason: string | undefined;
  let awardNote: string | undefined;

  if (choice === 'mobilize') {
    if (!mobilizeCity) {
      blockedReason = ownedCities.length ? '请重选一座己方城池。' : '当前没有可整军的己方城池。';
    } else if (faction.food < 260) {
      blockedReason = '军粮不足，需要 260 粮草。';
    } else {
      const troops = Math.min(effects.mobilize.troops, Number.MAX_SAFE_INTEGER - mobilizeCity.troops);
      if (troops < effects.mobilize.troops) {
        awardNote = troops > 0
          ? `本次仅增兵 ${troops.toLocaleString()} 人，驻军将达数值上限。`
          : '驻军已达数值上限，本次不会增兵，但仍会消耗 260 粮草。';
      }
    }
  } else {
    const goldCost = choice === 'relief' ? 180 : 240;
    if (faction.gold < goldCost) {
      blockedReason = `金钱不足，需要 ${goldCost} 金。`;
    } else if (choice === 'relief') {
      const food = Math.min(effects.relief.food, Number.MAX_SAFE_INTEGER - faction.food);
      if (food < effects.relief.food) awardNote = `本次仅增加 ${food.toLocaleString()} 粮草，粮草将达数值上限。`;
    }
  }
  const note = blockedReason ?? awardNote;

  const resolve = () => {
    if (blockedReason) return;
    dispatch({ type: 'HISTORICAL_EVENT_CHOICE', eventId: event.id, choice, ...(choice === 'mobilize' ? { cityId } : {}) });
  };

  return <Frame title="史事抉择" subtitle={`${event.year} 年 · ${state.scenarioName} · 无需消耗军令`} close={() => setDismissed(true)} wide>
    <div className="historical-event-heading"><span aria-hidden="true">史</span><div><h3>{event.title}</h3><p>{event.description}</p></div></div>
    <fieldset className="historical-event-options"><legend>选择应对方略</legend>
      {event.choices.map((item) => <button key={item.id} type="button" className={`historical-event-choice ${choice === item.id ? 'selected' : ''}`} aria-pressed={choice === item.id} onClick={() => setChoice(item.id)}>
        <span className="event-choice-mark" aria-hidden="true">{choice === item.id ? '●' : '○'}</span><span><b>{item.label}</b><small>{item.description}</small></span>
      </button>)}
    </fieldset>
    {choice === 'mobilize' && <label className="form-field historical-event-city">
      <span>部署城池</span>
      <select value={mobilizeCity?.id ?? ''} disabled={!ownedCities.length} onChange={(event) => setCityId(event.target.value)}
        aria-label={`选择「${choiceLabel ?? '整军备战'}」的目标城池`} aria-describedby={!mobilizeCity ? noteId : undefined}>
        {!mobilizeCity && <option value="" disabled>选择己方城池</option>}
        {ownedCities.map((city) => <option key={city.id} value={city.id}>{CITY_BY_ID[city.id].name} · 驻军 {city.troops.toLocaleString()}</option>)}
      </select>
    </label>}
    <div role="status">{note && <p id={noteId} className="modal-note">{note}</p>}</div>
    <div className="modal-actions">
      <button className="button button-ghost" onClick={() => setDismissed(true)}>暂缓处理</button>
      <button className="button button-gold" disabled={Boolean(blockedReason)} aria-describedby={note ? noteId : undefined} onClick={resolve}>采纳「{choiceLabel ?? '方略'}」</button>
    </div>
    <p className="historical-event-footnote">抉择会保留至下一次年度史事；若逾期，军府将自动采取安抚民心的方案。</p>
  </Frame>;
}
