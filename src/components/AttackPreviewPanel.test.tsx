import { act, createElement, type ComponentProps } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createGameState, executeCommand, getAvailableCommanders } from '../engine/engine';
import * as attackPreview from '../engine/attack-preview';
import { AttackPreviewPanel } from './AttackPreviewPanel';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
type Props = ComponentProps<typeof AttackPreviewPanel>;
const number = (value: number) => Math.round(value).toLocaleString('zh-CN');

describe('on-demand battle assessment', () => {
  let root: Root | undefined;
  let host: HTMLDivElement | undefined;

  afterEach(async () => {
    if (root) await act(async () => root?.unmount());
    host?.remove();
    root = undefined;
    host = undefined;
    vi.restoreAllMocks();
  });

  function campaign(): Props {
    const state = createGameState('three-kingdoms-214', 'sun-wu', 1933);
    state.selectedCityId = 'lujiang';
    Object.assign(state.cities.lujiang, { troops: 6000, morale: 90 });
    Object.assign(state.cities.shouchun, { troops: 1000, morale: 60, fort: 2, siege: 1 });
    Object.assign(state.cities.chaishang, { owner: 'cao-wei', governorId: null, troops: 1000 });
    return { state, fromId: 'lujiang', toId: 'shouchun', amount: 4000, commanderId: getAvailableCommanders(state)[0].id, disabled: false };
  }

  async function mount(props: Props) {
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await render(props);
  }

  async function render(props: Props) {
    await act(async () => root!.render(createElement(AttackPreviewPanel, props)));
  }

  async function assess() {
    await act(async () => host!.querySelector<HTMLButtonElement>('[aria-label="试算当前出征"]')!.click());
  }

  function stat(label: string) {
    const term = [...host!.querySelectorAll('dt')].find((node) => node.textContent === label)!;
    return term.nextElementSibling!.textContent;
  }

  it.each([false, true])('waits for a click and matches a real automatic battle without spending resources (defeat: %s)', async (defeat) => {
    const props = campaign();
    if (defeat) Object.assign(props.state.cities.shouchun, { troops: 50000, morale: 100, fort: 7 });
    const original = structuredClone(props.state);
    const simulation = executeCommand(props.state, { type: 'START_ATTACK', fromId: props.fromId, toId: props.toId, amount: props.amount, commanderId: props.commanderId, mode: 'auto' });
    expect(simulation.error).toBeUndefined();
    const won = simulation.state.cities[props.toId].owner === props.state.playerFaction;
    expect(won).toBe(!defeat);
    const survivors = won ? simulation.state.cities[props.toId].troops : simulation.state.cities[props.fromId].troops - (props.state.cities[props.fromId].troops - props.amount);
    const simulate = vi.spyOn(attackPreview, 'previewAttack');
    await mount(props);
    expect(simulate).not.toHaveBeenCalled();
    expect(host!.querySelector('.attack-preview-result')).toBeNull();

    await assess();
    expect(simulate).toHaveBeenCalledTimes(1);
    expect(host!.querySelector('[role="status"]')?.textContent).toContain(won ? '预计攻克城池' : '预计未能攻克');
    expect(stat('我军幸存')).toBe(`${number(survivors)} 人`);
    expect(stat('我军损失')).toBe(`${number(props.amount - survivors)} 人`);
    expect(stat('源城驻军')).toBe(`${number(simulation.state.cities[props.fromId].troops)} 人`);
    expect(stat(won ? '攻克后驻军' : '守军剩余')).toBe(`${number(simulation.state.cities[props.toId].troops)} 人`);
    expect(host!.querySelector('.attack-preview-consequence')?.textContent).toContain(won ? '幸存部队驻守寿春' : '幸存部队返回庐江');
    expect(props.state).toEqual(original);
    expect(props.state.factions[props.state.playerFaction].actionPoints).toBe(original.factions[original.playerFaction].actionPoints);
  });

  it.each(['amount', 'target', 'commander', 'state'] as const)('immediately hides the old result when %s changes and waits for another click', async (change) => {
    const props = campaign();
    const simulate = vi.spyOn(attackPreview, 'previewAttack');
    await mount(props);
    await assess();
    expect(host!.querySelector('.attack-preview-result')).not.toBeNull();
    const next = { ...props };
    if (change === 'amount') next.amount = 3500;
    if (change === 'target') next.toId = 'chaishang';
    if (change === 'commander') next.commanderId = getAvailableCommanders(props.state)[1].id;
    if (change === 'state') {
      next.state = structuredClone(props.state);
      next.state.factions[next.state.playerFaction].gold += 1;
    }
    await render(next);
    expect(host!.querySelector('.attack-preview-result')).toBeNull();
    expect(host!.querySelector('.attack-preview-feedback')?.textContent).toContain('已变化，请重新试算');
    expect(simulate).toHaveBeenCalledTimes(1);
    await assess();
    expect(simulate).toHaveBeenCalledTimes(2);
    expect(host!.querySelector('.attack-preview-result')).not.toBeNull();
  });

  it('shows the actual command rejection instead of displaying invented losses', async () => {
    const props = campaign();
    props.amount = 299;
    const original = structuredClone(props.state);
    const actual = executeCommand(props.state, { type: 'START_ATTACK', fromId: props.fromId, toId: props.toId, amount: props.amount, commanderId: props.commanderId, mode: 'auto' });
    expect(actual.error).toBeTruthy();
    await mount(props);
    await assess();
    expect(host!.querySelector('[role="alert"]')?.textContent).toBe(`无法试算：${actual.error}`);
    expect(host!.querySelector('.attack-preview-stats')).toBeNull();
    expect(props.state).toEqual(original);
  });

  it('disables unavailable assessments and hides a previous result as soon as availability changes', async () => {
    const props = campaign();
    const simulate = vi.spyOn(attackPreview, 'previewAttack');
    await mount({ ...props, disabled: true });
    const button = () => host!.querySelector<HTMLButtonElement>('[aria-label="试算当前出征"]')!;
    expect(button().disabled).toBe(true);
    await assess();
    expect(simulate).not.toHaveBeenCalled();
    expect(host!.textContent).toContain('满足出征条件后可进行试算');
    await render(props);
    await assess();
    expect(host!.querySelector('.attack-preview-result')).not.toBeNull();
    await render({ ...props, disabled: true });
    expect(host!.querySelector('.attack-preview-result')).toBeNull();
    expect(button().disabled).toBe(true);
    await assess();
    expect(simulate).toHaveBeenCalledTimes(1);
  });
});
