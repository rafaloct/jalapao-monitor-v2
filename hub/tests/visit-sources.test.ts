import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { dropMirroredPlaceVisits } from '../src/lib/places-service';

describe('fervedouro: espelho em place_visits não conta o grupo duas vezes', () => {
  it('descarta place_visit com o mesmo id do grupo legado (group_id ou id)', () => {
    const pv = [{ id: 'grp1' }, { id: 'rec2' }, { id: 'cachoeira9' }];
    const legacy = [
      { id: 'recA', group_id: 'grp1' },
      { id: 'rec2', group_id: null },
    ];
    assert.deepEqual(dropMirroredPlaceVisits(pv, legacy).map((v) => v.id), ['cachoeira9']);
  });

  it('sem legado, nada muda', () => {
    const pv = [{ id: 'a' }];
    assert.equal(dropMirroredPlaceVisits(pv, []), pv);
  });
});
