import { expect, it } from 'vitest';
import { framesFor, isBlank, moments, sharpness } from '../src/media';

it('spreads frames over the whole walk and never past the end', () => {
  const all = moments(12, 4).flat();
  expect(all).toHaveLength(12);
  expect(all).toEqual([...all].sort((a, b) => a - b));
  expect(all[0]).toBeGreaterThan(0);
  expect(all.at(-1)).toBeLessThan(12);
  expect(framesFor(30, 8)).toBe(6);
  expect(framesFor(30, 2)).toBe(2);
  expect(framesFor(1, 8)).toBe(1);
});

it('scores a crisp edge above a smear', () => {
  const line = (values: number[]) => new Uint8ClampedArray(values.flatMap((v) => [v, v, v, 255]));
  expect(sharpness(line([0, 255, 0, 255]), 4)).toBeGreaterThan(sharpness(line([120, 130, 120, 130]), 4));
});

it('does not take an empty frame for a picture', () => {
  const black = new Uint8ClampedArray(16 * 4);
  expect(isBlank(sharpness(black, 4), 16)).toBe(true);
  const wall = new Uint8ClampedArray(Array.from({ length: 16 }, (_, i) => [200 + (i % 3), 200 + (i % 3), 200, 255]).flat());
  expect(isBlank(sharpness(wall, 4), 16)).toBe(false);
});
