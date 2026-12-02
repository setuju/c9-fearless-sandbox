import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { decompress } from 'fzstd';

const GRID = process.env.STL_DATA_DIR ?? join(process.env.HOME!, 'saturumah/grid-starter');
const SERIES_ID = process.argv[2] ?? '2754338';

async function main() {
  const feedPath = join(GRID, 'lol', `events_${SERIES_ID}_grid.jsonl.zst`);
  const buf = await readFile(feedPath);
  const text = new TextDecoder().decode(decompress(new Uint8Array(buf)));
  const envelopes = text.split('\n').filter(Boolean).map((l: string) => JSON.parse(l));

  const events: any[] = [];
  for (const env of envelopes) {
    for (const ev of env.events ?? []) events.push({ ...ev, _occurredAt: env.occurredAt });
  }

  const dump = (label: string, ev: any) => {
    console.log(`\n========== ${label} ==========`);
    console.log('type:', ev.type);
    console.log('actor.type:', ev.actor?.type, '| actor.id:', ev.actor?.id);
    console.log('actor.state.side:', ev.actor?.state?.side);
    console.log('action:', JSON.stringify(ev.action));
    console.log('target:', JSON.stringify(ev.target, null, 2));
    console.log('seriesStateDelta (first 1500 chars):');
    console.log(JSON.stringify(ev.seriesStateDelta, null, 2).slice(0, 1500));
    const g0 = ev.seriesState?.games?.[0];
    if (g0) {
      console.log('seriesState.games[0] keys:', Object.keys(g0));
      const t0 = g0.teams?.[0];
      if (t0) {
        console.log('  teams[0] keys:', Object.keys(t0));
        const p0 = t0.players?.[0];
        if (p0) console.log('  players[0] keys:', Object.keys(p0));
      }
    }
  };

  dump('FIRST BAN', events.find(e => e.type === 'team-banned-character'));
  dump('FIRST PICK', events.find(e => e.type === 'team-picked-character'));

  // Full-state events
  console.log('\n========== FULL-STATE EVENTS ==========');
  const fullState = events.filter(e => e.includesFullState && e.seriesState?.games);
  console.log('Count with includesFullState + games:', fullState.length);
  fullState.forEach((e, i) => console.log(`  [${i}] ${e.type} | games=${e.seriesState.games.length}`));

  // Final state — should contain complete draft for all games
  if (fullState.length > 0) {
    const last = fullState[fullState.length - 1];
    await writeFile('data/inspect-final-state.json', JSON.stringify(last.seriesState, null, 2));
    console.log(`\n💾 Final state saved: data/inspect-final-state.json`);

    const g0 = last.seriesState.games[0];
    console.log('\n=== Game 1 final structure ===');
    console.log('keys:', Object.keys(g0));
    for (const team of g0.teams ?? []) {
      console.log(`\nTeam "${team.name}" (id=${team.id}, side=${team.side}):`);
      for (const p of team.players ?? []) {
        const chars = (p.characters ?? []).map((c: any) => `${c.name ?? c.id}`);
        console.log(`  ${p.name} (id=${p.id}): [${chars.join(', ')}]`);
      }
    }
  }

  // Group draft events by game to verify the 20-per-game structure
  console.log('\n========== DRAFT EVENT GROUPING BY GAME ==========');
  let gameIdx = 0;
  let draftCount = 0;
  for (const e of events) {
    if (e.type === 'series-started-game') {
      if (gameIdx > 0) console.log(`Game ${gameIdx}: ${draftCount} draft events`);
      gameIdx++; draftCount = 0;
    }
    if (e.type === 'team-banned-character' || e.type === 'team-picked-character') draftCount++;
  }
  if (gameIdx > 0) console.log(`Game ${gameIdx}: ${draftCount} draft events`);
}

main().catch(e => console.error('ERR:', e.message));
