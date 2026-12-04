import { createReadStream } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { decompress } from 'fzstd';

const GRID = process.env.STL_DATA_DIR ?? join(process.env.HOME!, 'saturumah/grid-starter');

async function main() {
  // 1. Read series.csv
  const csv = await readFile(join(GRID, 'lol/series.csv'), 'utf8');
  const lines = csv.split('\n').filter(Boolean);
  const header = lines[0].split(',');
  const rows = lines.slice(1).map(l => {
    const vals = l.split(',');
    const obj: Record<string,string> = {};
    header.forEach((h,i) => obj[h.trim()] = (vals[i] ?? '').trim());
    return obj;
  });
  console.log(`📋 Found ${rows.length} LoL series`);
  console.log('   Columns:', header.join(' | '));

  // 2. Pick first series and find its event feed
  const first = rows[0];
  console.log('\n🎯 First series:', first.series_id, '|', first.event ?? '?', '|', first.stage ?? '?');

  // 3. Locate the .jsonl.zst file
  const feedPath = join(GRID, 'lol', `events_${first.series_id}_grid.jsonl.zst`);
  console.log('📡 Reading (in-memory):', feedPath);

  // 4. Stream first 3 events (decompress line-by-line)
  const buf = await readFile(feedPath);
  const decompressed = decompress(new Uint8Array(buf));
  const text = new TextDecoder().decode(decompressed);
  const eventLines = text.split('\n').filter(Boolean);
  console.log(`\n✅ Decompressed ${buf.length.toLocaleString()} bytes → ${eventLines.length} event envelopes\n`);

  eventLines.slice(0, 3).forEach((line, i) => {
    const envelope = JSON.parse(line);
    console.log(`Event ${i+1}:`);
    console.log('  occurredAt:', envelope.occurredAt);
    console.log('  types:', (envelope.events ?? []).map((e: any) => e.type ?? e.event_type).slice(0, 5));
  });

  console.log('\n🎉 SMOKE TEST PASSED — read pipeline operational (not bounded-memory; see docs/05-DIRECTION-DECISION.md).');
}

main().catch(err => {
  console.error('❌ Smoke test failed:', err.message);
  console.error('   STL_DATA_DIR =', GRID);
});
