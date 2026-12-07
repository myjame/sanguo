import { useState } from 'react';
import { CITY_BY_ID } from '../data/content';
import { getGeneral } from '../engine/engine';
import { previewAttack } from '../engine/attack-preview';
import type { GameState, UnitFormation } from '../engine/types';

type Preview = ReturnType<typeof previewAttack>;
const number = (value: number) => Math.round(value).toLocaleString('zh-CN');

export function AttackPreviewPanel({ state, fromId, toId, amount, commanderId, lieutenantId = '', formation = 'standard', disabled }: {
  state: GameState;
  fromId: string;
  toId: string;
  amount: number;
  commanderId: string;
  lieutenantId?: string;
  formation?: UnitFormation;
  disabled: boolean;
}) {
  const [preview, setPreview] = useState<{ state: GameState; key: string; assessment: Preview } | null>(null);
  const input = {
    fromId,
    toId,
    amount,
    commanderId,
    ...(lieutenantId ? { lieutenantId } : {}),
    ...(formation !== 'standard' ? { formation } : {}),
  };
  const key = JSON.stringify(input);
  const current = !disabled && preview?.state === state && preview.key === key ? preview.assessment : null;
  const result = current?.result;
  const personName = (id: string) => `${state.generals[id]?.faction === state.playerFaction ? '我方' : '敌方'}${getGeneral(id)?.name ?? id}`;

  return <section className="attack-preview" aria-label="战前军师试算">
    <header><h3>军师试算</h3><button type="button" className="button button-ghost" aria-label="试算当前出征" disabled={disabled} onClick={() => setPreview({ state, key, assessment: previewAttack(state, input) })}>{current ? '重新试算' : '开始试算'}</button></header>
    <p className="attack-preview-hint">按当前配置模拟一次军师速决，不消耗军令或改变战局。手动指挥的阵令与技能使用会改变结果。</p>
    {disabled ? <p className="attack-preview-feedback">满足出征条件后可进行试算。</p>
      : current?.error ? <p className="attack-preview-feedback" role="alert">无法试算：{current.error}</p>
      : result ? <div className={`attack-preview-result ${result.attackerWon ? 'preview-victory' : 'preview-defeat'}`}>
        <p className="attack-preview-outcome" role="status">速决试算：{result.attackerWon ? '预计攻克城池' : '预计未能攻克'}</p>
        <dl className="attack-preview-stats">
          <div><dt>出征兵力</dt><dd>{number(result.committedTroops)} 人</dd></div>
          <div><dt>我军幸存</dt><dd>{number(result.attackerSurvivors)} 人</dd></div>
          <div><dt>我军损失</dt><dd>{number(result.attackerLosses)} 人</dd></div>
          <div><dt>守军减少（含溃散）</dt><dd>{number(result.defenderLosses)} 人</dd></div>
          <div><dt>源城驻军</dt><dd>{number(result.sourceGarrison)} 人</dd></div>
          <div><dt>{result.attackerWon ? '攻克后驻军' : '守军剩余'}</dt><dd>{number(result.targetGarrison)} 人</dd></div>
        </dl>
        <p className="attack-preview-consequence">幸存部队{result.attackerWon ? `驻守${CITY_BY_ID[toId]?.name ?? '目标城池'}` : `返回${CITY_BY_ID[fromId]?.name ?? '出发城池'}`}。目标城防 {result.fortBefore} → {result.fortAfter} 级，围城压力 {result.siegeBefore} → {result.siegeAfter}/3。</p>
        {result.capturedGenerals.length > 0 && <p className="attack-preview-personnel">模拟被俘：{result.capturedGenerals.map(personName).join('、')}</p>}
        {result.injuredGenerals.length > 0 && <p className="attack-preview-personnel">模拟负伤加重：{result.injuredGenerals.map(personName).join('、')}</p>}
      </div>
      : <p className="attack-preview-feedback">{preview ? '战局或出征配置已变化，请重新试算。' : '选择目标、主将和兵力后，可先查看模拟战损。'}</p>}
  </section>;
}
