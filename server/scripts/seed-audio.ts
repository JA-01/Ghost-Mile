import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { ElevenLabsClient, type ElevenLabs } from '@elevenlabs/elevenlabs-js';
import { env } from '../src/env.ts';
import { ARRIVAL_SFX_FILE, GHOSTS_FILE, SEED_AUDIO_DIR, SEED_DURATIONS_FILE } from '../src/paths.ts';
import { runSeed } from '../src/seed.ts';
import type { SeedGhost, SeedPreset } from '../src/seed-types.ts';

const PRESETS: Record<SeedPreset, ElevenLabs.EffectsSpecInput> = {
  car: { filterPresetId: 'cheap_microphone', environmentId: 'small_room', sendLevel: 0.25 },
  roadside: { filterPresetId: 'bright_phone', environmentId: 'valley', sendLevel: 0.35, distance: 0.15 },
  cavern: { environmentId: 'tunnel', sendLevel: 0.7 },
  town: { filterPresetId: 'bright_phone', environmentId: 'street', backgroundNoiseId: 'city', sendLevel: 0.3 },
  store: { filterPresetId: 'cheap_microphone', environmentId: 'small_room', backgroundNoiseId: 'cafe', sendLevel: 0.3 },
};

const ARRIVAL_TEXT =
  'A soft swell of analog car radio static that settles into a warm, low, distant hum at night. No music, no voice.';

const execFileAsync = promisify(execFile);

async function measure(file: string): Promise<number> {
  const { stdout } = await execFileAsync('ffprobe', [
    '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file,
  ]);
  return Number(stdout.trim());
}

if (!env.apiKey) {
  console.error('seed:audio: ELEVENLABS_API_KEY is not set in the root .env');
  process.exit(1);
}

const client = new ElevenLabsClient({ apiKey: env.apiKey });
const ghosts = JSON.parse(await readFile(GHOSTS_FILE, 'utf8')) as SeedGhost[];
await mkdir(SEED_AUDIO_DIR, { recursive: true });

const durations: Record<string, number> = existsSync(SEED_DURATIONS_FILE)
  ? JSON.parse(await readFile(SEED_DURATIONS_FILE, 'utf8'))
  : {};

for (const g of ghosts) {
  const file = join(SEED_AUDIO_DIR, `${g.id}.mp3`);
  if (existsSync(file)) continue;
  console.log(`tts ${g.id} (${g.text.length} chars)`);
  try {
    const audio = await client.textToSpeech.convert(g.voiceId, {
      text: g.text,
      modelId: 'eleven_v4',
      outputFormat: 'mp3_44100_128',
      languageCode: g.languageCode,
      voiceSettings: { stability: 0.35, similarityBoost: 0.75 },
      audioEffects: PRESETS[g.preset],
    });
    await writeFile(file, Buffer.from(await new Response(audio).arrayBuffer()));
  } catch (err) {
    console.error(`seed:audio: TTS failed for ${g.id}:`, err);
    process.exit(1);
  }
  durations[g.id] = await measure(file);
}

for (const name of await readdir(SEED_AUDIO_DIR)) {
  if (!name.endsWith('.mp3')) continue;
  const id = name.slice(0, -4);
  if (durations[id] === undefined) durations[id] = await measure(join(SEED_AUDIO_DIR, name));
}
await writeFile(SEED_DURATIONS_FILE, JSON.stringify(durations, null, 2) + '\n');

if (!existsSync(ARRIVAL_SFX_FILE)) {
  console.log('sfx arrival');
  try {
    const sfx = await client.textToSoundEffects.convert({
      text: ARRIVAL_TEXT,
      durationSeconds: 3,
      promptInfluence: 0.6,
      modelId: 'eleven_text_to_sound_v3',
    });
    await mkdir(dirname(ARRIVAL_SFX_FILE), { recursive: true });
    await writeFile(ARRIVAL_SFX_FILE, Buffer.from(await new Response(sfx).arrayBuffer()));
  } catch (err) {
    console.error('seed:audio: sound effect failed for arrival.mp3:', err);
    process.exit(1);
  }
}

await runSeed({ reset: false });
console.log('seed:audio done');
