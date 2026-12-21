import { lazy } from 'react';
import { createBrowserRouter } from 'react-router-dom';
import { AppLayout } from './AppLayout';
import { AuthGate } from './AuthGate';

const Dashboard = lazy(() => import('../features/dashboard/DashboardPage'));
const Members = lazy(() => import('../features/members/MembersPage'));
const Rooms = lazy(() => import('../features/rooms/RoomsPage'));
const Expenses = lazy(() => import('../features/expenses/ExpensesPage'));
const Payments = lazy(() => import('../features/payments/PaymentsPage'));
const Rentomojo = lazy(() => import('../features/rentomojo/RentomojoPage'));
const MemberDetail = lazy(() => import('../features/members/MemberDetailPage'));
const Settings = lazy(() => import('../features/settings/SettingsPage'));
const Reports = lazy(() => import('../features/reports/ReportsPage'));
const Groups = lazy(() => import('../features/groups/GroupsPage'));
const Group = lazy(() => import('../features/groups/GroupPage'));
const Ai = lazy(() => import('../features/ai/AiPage'));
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
        { path: 'members/:id', element: <MemberDetail /> },
        { path: 'payments', element: <Payments /> },
        { path: 'rentomojo', element: <Rentomojo /> },
        { path: 'rooms', element: <Rooms /> },
        { path: 'expenses', element: <Expenses source="SHARED" /> },
        { path: 'extra', element: <Expenses source="EXTRA" /> },
        { path: 'groups', element: <Groups /> },
        { path: 'groups/:id', element: <Group /> },
        { path: 'reports', element: <Reports /> },
        { path: 'ai', element: <Ai /> },
        { path: 'settings', element: <Settings /> },
        { path: '*', element: <ComingSoon /> },
      ],
    }],
  },
]);
