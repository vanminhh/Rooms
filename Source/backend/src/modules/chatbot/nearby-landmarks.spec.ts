import { readFileSync } from 'node:fs';
import { NEARBY_LANDMARKS } from './nearby-landmarks.js';

// CHAT-13: the BE keeps a copy of the frontend list; this fails as soon as the two differ.
describe('nearby landmarks (CHAT-13)', () => {
  it('CHAT-13: the BE copy matches the frontend nearby-search list (31 places)', () => {
    const frontend = readFileSync(new URL('../../../../frontend/src/features/public/nearby-search.ts', import.meta.url), 'utf8');
    const parsed = [...frontend.matchAll(/\{ id: '([^']+)', name: '([^']+)', latitude: ([\d.]+), longitude: ([\d.]+) \}/g)]
      .map(([, id, name, lat, lng]) => ({ id, name, latitude: Number(lat), longitude: Number(lng) }));
    expect(parsed).toHaveLength(31);
    expect(NEARBY_LANDMARKS).toEqual(parsed);
  });
});
