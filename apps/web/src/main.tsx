import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router-dom';
import { router } from './app/router';
import { watchNetwork } from './store/syncStore';
import { watchSystemTheme } from './theme/themeStore';
import './theme/global.css';

watchSystemTheme();
watchNetwork();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
