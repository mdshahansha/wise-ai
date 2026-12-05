import { lazy } from 'react';
import { createBrowserRouter } from 'react-router-dom';
import { AppLayout } from './AppLayout';
import { AuthGate } from './AuthGate';

const Dashboard = lazy(() => import('../features/dashboard/DashboardPage'));
const Members = lazy(() => import('../features/members/MembersPage'));
const Rooms = lazy(() => import('../features/rooms/RoomsPage'));
const Expenses = lazy(() => import('../features/expenses/ExpensesPage'));
const Settings = lazy(() => import('../features/settings/SettingsPage'));
const ComingSoon = lazy(() => import('./ComingSoon'));

export const router = createBrowserRouter([
  {
    element: <AuthGate />,
    children: [{
      path: '/',
      element: <AppLayout />,
      children: [
        { index: true, element: <Dashboard /> },
        { path: 'members', element: <Members /> },
        { path: 'rooms', element: <Rooms /> },
        { path: 'expenses', element: <Expenses source="SHARED" /> },
        { path: 'extra', element: <Expenses source="EXTRA" /> },
        { path: 'settings', element: <Settings /> },
        { path: '*', element: <ComingSoon /> },
      ],
    }],
  },
]);
