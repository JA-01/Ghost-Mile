import { createApp } from './app.ts';
import { env } from './env.ts';

createApp().listen(env.port, () => {
  console.log(`Ghost Mile archive on http://localhost:${env.port} (voice ${env.voice ? 'on' : 'off'}, demo ${env.demoMode ? 'on' : 'off'})`);
});
