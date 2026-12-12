import { readFileSync } from 'node:fs';
import { HANOI_WARD_NAMES } from './hanoi-wards.js';

it('BLD-01/D-66: the frontend and backend use the same 126 current Hanoi wards', () => {
  const frontend = readFileSync(new URL('../../../../frontend/src/features/buildings/hanoi-wards.ts', import.meta.url), 'utf8');
  const names = [...frontend.matchAll(/name: ("[^"]+")/g)].map(match => JSON.parse(match[1]) as string);
  expect(names).toHaveLength(126);
  expect(new Set(names)).toEqual(HANOI_WARD_NAMES);
});
