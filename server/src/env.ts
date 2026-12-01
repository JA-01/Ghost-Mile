export const env = {
  apiKey: process.env.ELEVENLABS_API_KEY || undefined,
  keeperAgentId: process.env.KEEPER_AGENT_ID || undefined,
  voice: process.env.VITE_VOICE === 'true',
  port: Number(process.env.PORT) || 8787,
  demoMode: process.env.DEMO_MODE === '1',
};
