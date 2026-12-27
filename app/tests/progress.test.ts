import { beforeEach, expect, it, vi } from 'vitest';
import type { SetPlan } from '../src/project';
import { savedPlace, savePlace } from '../src/progress';

const set = { id: 's', steps: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] } as unknown as SetPlan;
beforeEach(() => {
  const box = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => box.set(k, v) });
});

it('starts at the first step', () => expect(savedPlace('p', set)).toBe(0));
it('remembers each step, and the finish', () => {
  for (const at of [0, 1, 2, 3]) {
    expect(savePlace('p', set, at)).toBe(true);
    expect(savedPlace('p', set)).toBe(at);
  }
});
it('keeps projects apart', () => {
  savePlace('p', set, 2);
  expect(savedPlace('q', set)).toBe(0);
});
it('keeps the place when a step is added before it', () => {
  savePlace('p', set, 1);
  expect(savedPlace('p', { ...set, steps: [{ id: 'new' }, ...set.steps] } as SetPlan)).toBe(2);
});
it('reports it when the browser refuses to save', () => {
  vi.stubGlobal('localStorage', { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } });
  expect(savedPlace('p', set)).toBe(0);
  expect(savePlace('p', set, 1)).toBe(false);
});
