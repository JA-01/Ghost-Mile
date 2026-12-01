import '@fontsource-variable/newsreader';
import '@fontsource-variable/overpass';
import 'maplibre-gl/dist/maplibre-gl.css';
import '../src/styles/tokens.css';
import '../src/styles/base.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { App } from './app/routes';

const container = document.getElementById('root');
if (!container) {
  throw new Error('Missing #root element');
}

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
