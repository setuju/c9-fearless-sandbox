import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  extractDraftRecord,
  parseCsv,
  PROFILE_SERIES,
  SCENARIO_SERIES,
  validateSeriesSelection,
} from '../scripts/build-multi-series-fixture.ts';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const seriesId = 'test-series';
const feedPath = '/fixture/lol/events_test-series_grid.jsonl.zst';
const draftAction = {
  sequenceNumber: 1,
  type: 'pick',
  drafter: { id: 'team-a' },
  draftable: { name: 'Ashe' },
};

function validDraftEvent() {
  return {
    type: 'team-picked-character',
    actor: { id: 'team-a', state: { id: 'team-a', side: 'blue' } },
    target: { state: { id: 'champion-1', name: 'Ashe' } },
    seriesStateDelta: {
      id: seriesId,
      games: [{ id: 'delta-game-1', draftActions: [draftAction] }],
    },
    seriesState: {
      id: seriesId,
      games: [{ id: 'delta-game-1', sequenceNumber: 1, draftActions: [draftAction] }],
    },
  };
}

function selectionRows() {
  return new Map([
    ...PROFILE_SERIES.map(([id, date]) => [id, {
      scheduled_start: `${date}T12:00:00Z`,
      teams: 'Karmine Corp vs Opponent',
    }]),
    [SCENARIO_SERIES[0], {
      scheduled_start: `${SCENARIO_SERIES[1]}T12:00:00Z`,
      teams: `Karmine Corp vs ${SCENARIO_SERIES[2]}`,
    }],
  ]);
}

describe('multi-series fixture builder parser', () => {
  it('parses CSV fields including quoted commas', () => {
    expect(parseCsv('id,name\n1,"Karmine, Corp"\n', 'test.csv')).toEqual([
      { id: '1', name: 'Karmine, Corp' },
    ]);
  });

  it('validates the eight chronological profile dates and later held-out date', () => {
    expect(() => validateSeriesSelection(selectionRows())).not.toThrow();
    const invalidRows = selectionRows();
    invalidRows.set(SCENARIO_SERIES[0], {
      scheduled_start: '2025-01-30T12:00:00Z',
      teams: `Karmine Corp vs ${SCENARIO_SERIES[2]}`,
    });
    expect(() => validateSeriesSelection(invalidRows)).toThrow(/not later than every profile series/);
  });

  it('maps actor, side, event type, target, action slot, and game sequence', () => {
    expect(extractDraftRecord(validDraftEvent(), seriesId, feedPath, 7, new Set(['team-a', 'team-b']))).toEqual({
      deltaGameId: 'delta-game-1',
      gameNumber: 1,
      action: { slot: 1, type: 'pick', drafterId: 'team-a', character: 'Ashe' },
      side: 'blue',
    });
  });

  it.each([
    ['missing actor', (event: any) => { delete event.actor; }, /actor/],
    ['missing target', (event: any) => { delete event.target; }, /target/],
    ['missing delta game ID', (event: any) => { event.seriesStateDelta.games[0].id = ''; }, /game is missing its game ID/],
  ])('fails with the series and feed path for %s', (_label, damage, message) => {
    const event = validDraftEvent();
    damage(event);
    expect(() => extractDraftRecord(event, seriesId, feedPath, 7, new Set(['team-a', 'team-b'])))
      .toThrow(new RegExp(`${seriesId} .*events_test-series_grid\\.jsonl\\.zst line 7:.*${message.source}`));
  });

  it('champion-roles.json has required simulator fields', async () => {
    const [raw, canonical] = await Promise.all([
      readFile(join(ROOT, 'c9-fearless-sandbox/src/champion-roles.json'), 'utf8'),
      readFile(join(ROOT, 'data/champion-roles.json'), 'utf8'),
    ]);
    expect(canonical).toBe(raw);
    const data = JSON.parse(raw);
    const champions = Object.entries(data.champions ?? {});
    const withThreatTags = champions.filter(([, champion]: any) => Array.isArray(champion.threatTags) && champion.threatTags.length > 0).length;
    const withSoftCounters = champions.filter(([, champion]: any) => Array.isArray(champion.laneOpponentSoftCounters) && champion.laneOpponentSoftCounters.length > 0).length;
    expect(withThreatTags, `expected >=50 champions with threatTags, got ${withThreatTags}`).toBeGreaterThanOrEqual(50);
    expect(withSoftCounters, `expected >=40 champions with laneOpponentSoftCounters, got ${withSoftCounters}`).toBeGreaterThanOrEqual(40);
  });
});