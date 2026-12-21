import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router-dom';
import { router } from './app/router';
import { onAlertOpened } from './services/push';
import { startSyncEngine } from './services/syncEngine';
import { watchSystemTheme } from './theme/themeStore';
import '@fontsource-variable/inter';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource-variable/jetbrains-mono';
import './theme/global.css';
import { Environment } from './components/Environment';

watchSystemTheme();
startSyncEngine();
onAlertOpened((path) => void router.navigate(path));

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Environment />
    <RouterProvider router={router} />
  </StrictMode>,
);
