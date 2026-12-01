import { DB_FILE } from '../src/paths.ts';
import { runSeed } from '../src/seed.ts';

const db = await runSeed({ reset: false });
const withAudio = db.ghosts.filter((g) => g.audioFile).length;
console.log(`Seeded ${db.places.length} places and ${db.ghosts.length} ghosts (${withAudio} with audio) into ${DB_FILE}`);
