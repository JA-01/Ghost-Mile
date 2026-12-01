import { ElevenLabsClient } from '@elevenlabs/elevenlabs-js';
import { Router } from 'express';
import type { KeeperSession } from '@ghostmile/shared';
import { env } from '../env.ts';
import { ApiFail } from '../errors.ts';

export const keeperRouter = Router();

let client: ElevenLabsClient | undefined;

keeperRouter.post('/api/keeper/session', async (_req, res) => {
  const { apiKey, keeperAgentId: agentId } = env;
  if (!apiKey || !agentId) throw new ApiFail(502, 'upstream', 'The Keeper is not set up yet.');
  client ??= new ElevenLabsClient({ apiKey });
  let session: KeeperSession;
  try {
    if (env.voice) {
      const { token } = await client.conversationalAi.conversations.getWebrtcToken({ agentId });
      session = { mode: 'voice', conversationToken: token };
    } else {
      const { signedUrl } = await client.conversationalAi.conversations.getSignedUrl({ agentId });
      session = { mode: 'text', signedUrl };
    }
  } catch (err) {
    console.error('Keeper session failed:', err);
    throw new ApiFail(502, 'upstream', 'The Keeper could not be reached.');
  }
  res.json(session);
});
