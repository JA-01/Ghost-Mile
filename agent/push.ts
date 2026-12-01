/**
 * Creates or updates the Ghost Mile Keeper agent on ElevenLabs.
 *
 * `npm run keeper:push` (cwd agent/, env from ../.env). With KEEPER_AGENT_ID
 * set it PATCHes that agent; otherwise it creates one and writes its id back
 * into the root .env.
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildKeeperConfig } from './keeper-config.ts';

const API = 'https://api.elevenlabs.io/v1/convai/agents';
const ENV_PATH = resolve(import.meta.dirname, '..', '.env');

function upsertEnv(path: string, key: string, value: string): void {
  const line = `${key}=${value}`;
  const current = existsSync(path) ? readFileSync(path, 'utf8') : '';
  const pattern = new RegExp(`^${key}=.*$`, 'm');
  const next = pattern.test(current)
    ? current.replace(pattern, line)
    : `${current}${current === '' || current.endsWith('\n') ? '' : '\n'}${line}\n`;
  writeFileSync(path, next);
}

async function main(): Promise<void> {
  const apiKey = process.env.ELEVENLABS_API_KEY;
  if (!apiKey) {
    console.error('ELEVENLABS_API_KEY is not set in .env.');
    process.exit(1);
  }

  const prompt = readFileSync(resolve(import.meta.dirname, 'prompt.md'), 'utf8');
  const config = buildKeeperConfig(prompt, process.env.VITE_VOICE === 'true');
  const agentId = process.env.KEEPER_AGENT_ID?.trim() || undefined;

  const response = await fetch(
    agentId ? `${API}/${encodeURIComponent(agentId)}` : `${API}/create`,
    {
      method: agentId ? 'PATCH' : 'POST',
      headers: { 'xi-api-key': apiKey, 'content-type': 'application/json' },
      body: JSON.stringify(config),
    },
  );
  const body = await response.text();
  if (!response.ok) {
    console.error(`ElevenLabs answered ${response.status} ${response.statusText}`);
    console.error(body);
    process.exit(1);
  }

  if (agentId) {
    console.log(`Updated the Keeper: ${agentId}`);
    return;
  }

  const created = JSON.parse(body) as { agent_id?: string };
  if (!created.agent_id) {
    console.error('ElevenLabs created the agent but returned no agent_id:');
    console.error(body);
    process.exit(1);
  }
  upsertEnv(ENV_PATH, 'KEEPER_AGENT_ID', created.agent_id);
  console.log(`Created the Keeper: ${created.agent_id}`);
  console.log(`KEEPER_AGENT_ID written to ${ENV_PATH}`);
}

await main();
