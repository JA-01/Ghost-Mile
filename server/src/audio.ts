import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { promisify } from 'node:util';
import { ElevenLabsClient } from '@elevenlabs/elevenlabs-js';
import type ffmpegInstaller from '@ffmpeg-installer/ffmpeg';
import type ffprobeInstaller from '@ffprobe-installer/ffprobe';
import { env } from './env.ts';
import { ApiFail } from './errors.ts';

const run = promisify(execFile);
const require = createRequire(import.meta.url);
const hosted = process.env.VERCEL_ENV === 'production' || process.env.VERCEL_ENV === 'preview';
const ffmpeg: typeof ffmpegInstaller | undefined = hosted ? require('@ffmpeg-installer/ffmpeg') : undefined;
const ffprobe: typeof ffprobeInstaller | undefined = hosted ? require('@ffprobe-installer/ffprobe') : undefined;

/** Transcodes to mono 44.1 kHz 96 kbps mp3 and returns its duration in seconds. */
export async function transcodeToMp3(inputPath: string, outPath: string): Promise<number> {
  try {
    await run(ffmpeg?.path ?? 'ffmpeg', ['-y', '-i', inputPath, '-ac', '1', '-ar', '44100', '-b:a', '96k', outPath]);
  } catch {
    throw new ApiFail(400, 'bad_request', 'That recording could not be read.');
  }
  const { stdout } = await run(ffprobe?.path ?? 'ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', outPath]);
  const duration = Number.parseFloat(stdout.trim());
  if (!(duration >= 1)) throw new ApiFail(422, 'too_short', 'That recording is too short. Speak for at least a second.');
  if (duration > 62) throw new ApiFail(422, 'too_long', 'That recording is too long. Keep it under a minute.');
  return duration;
}

export async function transcribe(mp3Path: string): Promise<{ text: string; language: string }> {
  let text: string;
  let language: string;
  try {
    const client = new ElevenLabsClient({ apiKey: env.apiKey });
    const bytes = await readFile(mp3Path);
    const res = await client.speechToText.convert({
      file: new Blob([bytes], { type: 'audio/mpeg' }),
      modelId: 'scribe_v3',
    });
    if (!('text' in res) || !('languageCode' in res)) throw new Error('Unexpected Scribe response');
    text = res.text;
    language = res.languageCode;
  } catch (err) {
    console.error(err);
    throw new ApiFail(502, 'upstream', 'The transcription service is not answering. Try again.');
  }
  text = text.trim();
  if (!text) throw new ApiFail(422, 'empty', 'No words were heard in that recording.');
  return { text, language };
}
