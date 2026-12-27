import { promises as fs } from 'node:fs';
import path from 'node:path';
import { decompress } from 'fzstd';

const GRID_DIR = process.env.STL_DATA_DIR || path.join(process.env.HOME!, 'saturumah/grid-starter');
const LOL_DIR = path.join(GRID_DIR, 'lol');
const META_DIR = path.join(GRID_DIR, 'meta');
const OUTPUT_FILE = path.join(process.cwd(), 'src/global-draft-index.json');

interface TeamStats {
  name: string;
  picks: Record<string, number>;
  bans: Record<string, number>;
  totalGames: number; // HEURISTIC estimate (picks / 5), not a measured game count
}

async function main() {
  console.log('🚀 Building Global Draft Dictionary (Processing ALL .zst files)...');
  
  const teamMap = new Map<string, string>();
  try {
    const teamsCsv = await fs.readFile(path.join(META_DIR, 'teams.csv'), 'utf8');
    const lines = teamsCsv.replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean);
    const header = lines[0].split(',').map(h => h.trim());
    const titleIdx = header.indexOf('title');
    const idIdx = header.indexOf('team_id');
    const nameIdx = header.indexOf('name');
    if (titleIdx === -1 || idIdx === -1 || nameIdx === -1) {
      throw new Error(`meta/teams.csv missing required column(s): title=${titleIdx}, team_id=${idIdx}, name=${nameIdx}`);
    }

    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split(',').map(c => c.trim());
      if (cols.length > Math.max(titleIdx, idIdx, nameIdx) && cols[titleIdx] === 'lol') {
        teamMap.set(cols[idIdx], cols[nameIdx]);
      }
    }
    console.log(`   Loaded ${teamMap.size} lol teams from meta/teams.csv`);
  } catch (err) { console.error('❌ Failed to read meta/teams.csv.', err); process.exit(1); }

  const index: Record<string, TeamStats> = {};
  const files = await fs.readdir(LOL_DIR);
  const zstFiles = files.filter(f => f.endsWith('.jsonl.zst'));
  
  let processed = 0;
  for (const file of zstFiles) {
    try {
      const buf = await fs.readFile(path.join(LOL_DIR, file));
      const text = new TextDecoder().decode(decompress(new Uint8Array(buf)));
      
      for (const line of text.split('\n')) {
        if (!line.trim()) continue;
        try {
          const envelope = JSON.parse(line);
          for (const event of envelope.events || []) {
            if (event.type !== 'team-picked-character' && event.type !== 'team-banned-character') continue;
            const teamId = event.actor?.id;
            const champName = event.target?.state?.name;
            if (!teamId || !champName) continue;

            if (!index[teamId]) {
              index[teamId] = { name: teamMap.get(String(teamId).trim()) || `Unknown (${teamId})`, picks: {}, bans: {}, totalGames: 0 };
            }
            if (event.type === 'team-picked-character') {
              index[teamId].picks[champName] = (index[teamId].picks[champName] || 0) + 1;
            } else {
              index[teamId].bans[champName] = (index[teamId].bans[champName] || 0) + 1;
            }
          }
        } catch (e) {}
      }
      processed++;
    } catch (err) {}
  }

  // totalGames is a HEURISTIC estimate (total picks / 5), not a measured game count. Label it as such wherever shown.
  for (const teamId in index) {
    const totalPicks = Object.values(index[teamId].picks).reduce((a, b) => a + b, 0);
    index[teamId].totalGames = Math.round(totalPicks / 5);
  }

  await fs.writeFile(OUTPUT_FILE, JSON.stringify(index, null, 2));
  console.log(`🎉 SUCCESS! Generated ${OUTPUT_FILE}`);
  console.log(`   Size: ${(JSON.stringify(index).length / 1024).toFixed(2)} KB`);
}
main().catch(console.error);
