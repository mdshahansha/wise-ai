import { lazy } from 'react';
import { createBrowserRouter } from 'react-router-dom';
import { AppLayout } from './AppLayout';

const Dashboard = lazy(() => import('../features/dashboard/DashboardPage'));
const ComingSoon = lazy(() => import('./ComingSoon'));

export const router = createBrowserRouter([
  {
    path: '/',
    element: <AppLayout />,
    children: [
      { index: true, element: <Dashboard /> },
      { path: '*', element: <ComingSoon /> },
    ],
  },
]);
