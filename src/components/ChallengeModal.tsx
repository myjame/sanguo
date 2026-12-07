import { useState } from 'react';
import {
  BUILTIN_CHALLENGES, createBuiltinChallengeState, decodeChallengeCode, decodeVictorySeal,
  encodeChallengeCode, encodeVictorySeal, type VictorySeal,
} from '../engine/challenge-code';
import type { GameState } from '../engine/types';
import { Frame } from './ModalFrame';

export function ChallengeModal({ state, ownedCount = 0, close, onStartChallenge }: {
  state: GameState | null;
  ownedCount?: number;
  close: () => void;
  onStartChallenge?: (nextState: GameState) => void;
}) {
  const [challengeInput, setChallengeInput] = useState('');
  const [customTitle, setCustomTitle] = useState(state ? `${state.scenarioName} · ${state.turn}回合破局` : '群雄限时战帖');
  const [maxTurns, setMaxTurns] = useState(12);
  const [createdCode, setCreatedCode] = useState('');
  const [sealInput, setSealInput] = useState('');
  const [verifiedSeal, setVerifiedSeal] = useState<VictorySeal | null>(null);
  const [feedback, setFeedback] = useState('');

  const startState = (nextState: GameState, okMessage: string) => {
    if (!onStartChallenge) {
      setFeedback('当前界面暂不支持直接开局，请前往登录页或主战局使用。');
      return;
    }
    onStartChallenge(nextState);
    setFeedback(okMessage);
    close();
  };

  const handleImportChallenge = () => {
    try {
      const nextState = decodeChallengeCode(challengeInput);
      startState(nextState, `已开启战帖「${nextState.challengeGoal?.title ?? '限时挑战'}」。`);
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : '战帖分享码无效。');
    }
  };

  const handleMintChallenge = async () => {
    if (!state) return;
    const code = encodeChallengeCode(state, customTitle, maxTurns);
    setCreatedCode(code);
    try {
      await navigator.clipboard?.writeText(code);
      setFeedback('战帖口令 QXC1 已生成并复制到剪贴板，可发给好友限时挑战！');
    } catch {
      setFeedback('战帖口令 QXC1 已生成，可全选复制下方口令分享。');
    }
  };

  const handleMintVictorySeal = async () => {
    if (!state) return;
    const sealCode = encodeVictorySeal(state, ownedCount);
    setSealInput(sealCode);
    setVerifiedSeal(decodeVictorySeal(sealCode));
    try {
      await navigator.clipboard?.writeText(sealCode);
      setFeedback('捷报铭文 QXM1 已生成并复制，可与同好比对回合与正统印信。');
    } catch {
      setFeedback('捷报铭文 QXM1 已生成，可复制保存战绩凭证。');
    }
  };

  const handleVerifySeal = () => {
    try {
      const decoded = decodeVictorySeal(sealInput);
      setVerifiedSeal(decoded);
      setFeedback(`验印成功：${decoded.factionName}（${decoded.imperialRank} · ${decoded.sandbox ? '神策推演' : '正统青史'}）。`);
    } catch (error) {
      setVerifiedSeal(null);
      setFeedback(error instanceof Error ? error.message : '铭文校验失败。');
    }
  };

  return <Frame title="战帖擂台 · 铭文交换" subtitle="发起限时破局战帖（QXC1）、一键挑战名局或校验通关捷报铭文（QXM1）。" close={close} wide>
    <section className="challenge-section">
      <h3>精选名局战帖</h3>
      <div className="challenge-card-grid">
        {BUILTIN_CHALLENGES.map((item) => (
          <article key={item.id} className="challenge-preset-card">
            <div>
              <b>{item.title}</b>
              <p>{item.subtitle}</p>
            </div>
            <button
              type="button"
              className="button button-small button-gold"
              disabled={!onStartChallenge}
              onClick={() => startState(createBuiltinChallengeState(item.id), `已开启「${item.title}」。`)}
            >迎战 · 限 {item.maxTurns} 季</button>
          </article>
        ))}
      </div>
    </section>

    <section className="challenge-section">
      <h3>输入战帖口令（QXC1）应战</h3>
      <div className="share-code-row">
        <input
          type="text"
          aria-label="粘贴战帖口令"
          value={challengeInput}
          onChange={(event) => setChallengeInput(event.target.value)}
          placeholder="粘贴好友发来的 QXC1:... 限时战帖口令"
        />
        <button
          type="button"
          className="button button-small button-gold challenge-import-btn"
          disabled={!challengeInput.trim()}
          onClick={handleImportChallenge}
        >接帖开战</button>
      </div>
    </section>

    {state && (
      <section className="challenge-section">
        <h3>以当前战局制帖发令（QXC1）</h3>
        <div className="challenge-mint-row">
          <label className="form-field">
            <span>战帖名号</span>
            <input
              type="text"
              aria-label="战帖名号"
              maxLength={80}
              value={customTitle}
              onChange={(event) => setCustomTitle(event.target.value)}
            />
          </label>
          <label className="form-field">
            <span>限期季数</span>
            <select aria-label="战帖限期季数" value={maxTurns} onChange={(event) => setMaxTurns(Number(event.target.value))}>
              {[4, 8, 12, 16, 24].map((turns) => <option key={turns} value={turns}>{turns} 季</option>)}
            </select>
          </label>
          <button
            type="button"
            className="button button-small button-ghost challenge-mint-btn"
            onClick={() => { void handleMintChallenge(); }}
          >制帖生成 QXC1</button>
        </div>
        {createdCode && (
          <div className="share-code-row">
            <input type="text" readOnly aria-label="生成的战帖口令" value={createdCode} onFocus={(event) => event.currentTarget.select()} />
          </div>
        )}
      </section>
    )}

    <section className="challenge-section">
      <h3>捷报铭文（QXM1）验印</h3>
      <div className="share-code-row">
        <input
          type="text"
          aria-label="捷报铭文输入框"
          value={sealInput}
          onChange={(event) => setSealInput(event.target.value)}
          placeholder="粘贴 QXM1:... 捷报铭文查验战绩"
        />
        <button
          type="button"
          className="button button-small button-ghost challenge-verify-btn"
          disabled={!sealInput.trim()}
          onClick={handleVerifySeal}
        >验印查证</button>
        {state && (
          <button
            type="button"
            className="button button-small button-gold challenge-seal-btn"
            onClick={() => { void handleMintVictorySeal(); }}
          >拓印本局铭文</button>
        )}
      </div>
      {verifiedSeal && (
        <dl className="victory-seal-card">
          <div><dt>剧本</dt><dd>{verifiedSeal.scenarioName}</dd></div>
          <div><dt>势力</dt><dd>{verifiedSeal.factionName}（{verifiedSeal.imperialRank}）</dd></div>
          <div><dt>战果</dt><dd>{verifiedSeal.outcome === 'victory' ? '破局称雄' : '折戟收兵'} · 历 {verifiedSeal.turnsUsed} 季</dd></div>
          <div><dt>实绩</dt><dd>{verifiedSeal.citiesOwned} 城 · 声望 {verifiedSeal.renown} · 名宝 {verifiedSeal.treasuresCount} 件</dd></div>
          <div><dt>印信</dt><dd>{verifiedSeal.sandbox ? '神策推演（曾用秘籍）' : '正统青史（零秘籍通关）'}</dd></div>
        </dl>
      )}
    </section>

    {feedback && <p className="modal-note challenge-feedback" role="status">{feedback}</p>}
  </Frame>;
}
