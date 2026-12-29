import { describe, expect, it } from 'vitest';
import { CITIES } from '../data/content';
import { createGameState, executeCommand } from './engine';
import { SALT_COST } from './types';

describe('coastal salt works', () => {
  it('spends gold for grain only in a coastal city', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 1930);
    const coast = CITIES.find((city) => state.cities[city.id].owner === 'cao-wei' && city.terrain === 'coast');
    const inland = CITIES.find((city) => state.cities[city.id].owner === 'cao-wei' && city.terrain !== 'coast');
    expect(coast && inland).toBeTruthy();
    const gold = state.factions['cao-wei'].gold;
    const food = state.factions['cao-wei'].food;
    const actions = state.factions['cao-wei'].actionPoints;
    const boiled = executeCommand(state, { type: 'BOIL_SALT', cityId: coast!.id });
    expect(boiled.error).toBeUndefined();
    expect(boiled.state.factions['cao-wei'].gold).toBe(gold - SALT_COST.gold);
    expect(boiled.state.factions['cao-wei'].food).toBe(food + SALT_COST.foodGain);
    expect(boiled.state.factions['cao-wei'].actionPoints).toBe(actions - 1);
    expect(boiled.state.log[0]?.text).toContain('煮盐');
    expect(executeCommand(state, { type: 'BOIL_SALT', cityId: inland!.id }).error).toContain('沿海');
  });

  it('lets the cheat boil salt on every owned coast without spending gold', () => {
    const state = createGameState('yellow-turban-184', 'han', 8);
    const coasts = CITIES.filter((city) => state.cities[city.id].owner === 'han' && city.terrain === 'coast');
    const gold = state.factions.han.gold;
    const food = state.factions.han.food;
    const cheated = executeCommand(state, { type: 'CHEAT', effect: 'boil-salt' });
    expect(cheated.error).toBeUndefined();
    expect(cheated.state.cheatUsed).toBe(true);
    expect(cheated.state.factions.han.gold).toBe(gold);
    expect(coasts.length).toBeGreaterThan(0);
    expect(cheated.state.factions.han.food).toBe(food + SALT_COST.foodGain * coasts.length);
  });
});
