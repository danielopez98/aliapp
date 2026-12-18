import { setupIonicReact } from '@ionic/react';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

/* Ionic: CSS núcleo y utilidades */
import '@ionic/react/css/core.css';
import '@ionic/react/css/normalize.css';
import '@ionic/react/css/structure.css';
import '@ionic/react/css/typography.css';
import '@ionic/react/css/padding.css';
import '@ionic/react/css/flex-utils.css';
import '@ionic/react/css/text-alignment.css';
import '@ionic/react/css/display.css';
/* Modo oscuro controlado por clase (.ion-palette-dark en <html>) */
import '@ionic/react/css/palettes/dark.class.css';

import './theme/variables.css';
import './theme/global.css';

import { App } from './App';
import { setupPwa } from './features/pwa/pwaStore';
import { startOfflinePersistence } from './lib/offline/persist';
import { reportError } from './lib/errors';
import { startGlobalErrorHandlers, startPageWatchdog } from './lib/pageWatchdog';
import { ErrorBoundary } from './components/ErrorBoundary';

setupIonicReact({ mode: 'md', swipeBackEnabled: true });
setupPwa();
void startOfflinePersistence();
startGlobalErrorHandlers(reportError);
startPageWatchdog();

const root = document.getElementById('root');
if (!root) throw new Error('No se encontró #root');

createRoot(root).render(
  <StrictMode>
    <ErrorBoundary scope="app">
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
