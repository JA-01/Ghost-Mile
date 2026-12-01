import { DB_FILE } from '../src/paths.ts';
import { runSeed } from '../src/seed.ts';

const db = await runSeed({ reset: true });
console.log(`Reset ${DB_FILE} to ${db.places.length} places and ${db.ghosts.length} seed ghosts; non-seed audio removed`);
