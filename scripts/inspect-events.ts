import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { decompress } from 'fzstd';

const GRID = process.env.STL_DATA_DIR ?? join(process.env.HOME!, 'saturumah/grid-starter');
const SERIES_ID = process.argv[2] ?? '2754338'; // first LCK series from smoke test

async function main() {
  const feedPath = join(GRID, 'lol', `events_${SERIES_ID}_grid.jsonl.zst`);
  console.log(`📡 Inspecting: ${feedPath}\n`);

  const buf = await readFile(feedPath);
  const text = new TextDecoder().decode(decompress(new Uint8Array(buf)));
  const envelopes = text.split('\n').filter(Boolean).map(l => JSON.parse(l));

  // 1. Count all event types across the whole feed
  const typeCounts = new Map<string, number>();
  for (const env of envelopes) {
    for (const ev of env.events ?? []) {
      const t = ev.type ?? ev.event_type ?? 'UNKNOWN';
      typeCounts.set(t, (typeCounts.get(t) ?? 0) + 1);
    }
  }
  console.log('📊 All event types in this series:');
  [...typeCounts.entries()].sort((a,b) => b[1]-a[1]).forEach(([t,n]) =>
    console.log(`   ${n.toString().padStart(5)}  ${t}`)
  );

  // 2. Dump full structure of draft-relevant events
  const DRAFT_TYPES = ['team-banned-character', 'team-picked-character',
                       'team-picked-side', 'game-started', 'game-finished',
                       'tournament-started-series', 'tournament-finished-series'];

  console.log('\n🔍 Full structure of draft-relevant events (first occurrence of each):');
  const seen = new Set<string>();
  for (const env of envelopes) {
    for (const ev of env.events ?? []) {
      const t = ev.type ?? ev.event_type;
      if (!DRAFT_TYPES.includes(t) || seen.has(t)) continue;
      seen.add(t);
      console.log(`\n─── ${t} ───`);
      console.log('Envelope keys:', Object.keys(env));
      console.log('Event keys   :', Object.keys(ev));
      console.log('Full event   :', JSON.stringify(ev, null, 2).slice(0, 800));
    }
    if (seen.size === DRAFT_TYPES.length) break;
  }

  // 3. First 10 draft events in order (picks + bans) to see the sequencing
  console.log('\n🎯 First 10 draft actions in chronological order:');
  let count = 0;
  for (const env of envelopes) {
    for (const ev of env.events ?? []) {
      const t = ev.type ?? ev.event_type;
      if (t !== 'team-banned-character' && t !== 'team-picked-character') continue;
      console.log(`  [${env.occurredAt}] ${t.padEnd(24)} ` +
        `team=${ev.team_id ?? ev.teamId ?? '?'} ` +
        `champion=${ev.character_id ?? ev.champion_id ?? ev.characterId ?? '?'} ` +
        `player=${ev.player_id ?? ev.playerId ?? '?'}`);
      if (++count >= 10) break;
    }
    if (count >= 10) break;
  }
}

main().catch(e => console.error('❌', e.message));
