import { createBrowserRouter, Navigate } from 'react-router-dom';
import { AppShell } from '@/components/layout/AppShell';
import { RequireAuth, RequirePlatformAdmin } from '@/components/guards/guards';
import { LoginPage } from '@/features/auth/LoginPage';
import { AuthCallbackPage } from '@/features/auth/AuthCallbackPage';
import { ChangePasswordPage } from '@/features/auth/ChangePasswordPage';
import { HomePage } from '@/features/dashboard/HomePage';
import { TenantsPage } from '@/features/platform/TenantsPage';
import { ClubsPage } from '@/features/clubs/ClubsPage';
import { DivisionsPage } from '@/features/divisions/DivisionsPage';
import { StaffPage } from '@/features/staff/StaffPage';
import { MembersPage } from '@/features/tenant/MembersPage';
import { RosterPage } from '@/features/roster/RosterPage';
import { CompetitionsPage } from '@/features/competitions/CompetitionsPage';
import { InventoryPage } from '@/features/inventory/InventoryPage';
import { ReportsPage } from '@/features/reports/ReportsPage';
import { AttendancePage } from '@/features/attendance/AttendancePage';
import { LiveSessionPage } from '@/features/attendance/LiveSessionPage';
import { CheckinPage } from '@/features/attendance/public/CheckinPage';
import { CheckinResultPage } from '@/features/attendance/public/CheckinResultPage';
import { JustifyStartPage } from '@/features/attendance/public/JustifyStartPage';
import { JustifyFormPage } from '@/features/attendance/public/JustifyFormPage';
import { FinancePage } from '@/features/finance/FinancePage';
import { AthleteRegisterStart } from '@/features/attendance/public/AthleteRegisterStart';
import { AthleteRegisterForm } from '@/features/attendance/public/AthleteRegisterForm';
import { MatchSheetPage } from '@/features/sports-history/MatchSheetPage';
import { MedicalPage } from '@/features/medical/MedicalPage';
import { HealthProgressPage } from '@/features/health-progress/HealthProgressPage';

export const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  { path: '/auth/callback', element: <AuthCallbackPage /> },
  { path: '/change-password', element: <ChangePasswordPage /> },
  { path: '/a/checkin', element: <CheckinPage /> },
  { path: '/a/register', element: <AthleteRegisterStart /> },
  { path: '/a/register/form', element: <AthleteRegisterForm /> },
  { path: '/a/result', element: <CheckinResultPage /> },
  { path: '/a/justify', element: <JustifyStartPage /> },
  { path: '/a/justify/form', element: <JustifyFormPage /> },
  { path: '/live/:id', element: <LiveSessionPage /> },
  {
    element: <RequireAuth />,
    children: [{
      element: <AppShell />,
      children: [
        { path: '/', element: <HomePage /> },
        { path: '/clubs', element: <ClubsPage /> },
        { path: '/divisions', element: <DivisionsPage /> },
        { path: '/staff', element: <StaffPage /> },
        { path: '/roster', element: <RosterPage /> },
        { path: '/competitions', element: <CompetitionsPage /> },
        { path: '/inventory', element: <InventoryPage /> },
        { path: '/reports', element: <ReportsPage /> },
        { path: '/attendance', element: <AttendancePage /> },
        { path: '/finance', element: <FinancePage /> },
        { path: '/health-progress', element: <HealthProgressPage /> },
        { path: '/matches/:id/sheet', element: <MatchSheetPage /> },
        { path: '/medical/:aid', element: <MedicalPage /> },
        { path: '/tenant/members', element: <MembersPage /> },
        { element: <RequirePlatformAdmin />, children: [{ path: '/platform/tenants', element: <TenantsPage /> }] },
        { path: '*', element: <Navigate to="/" replace /> },
      ],
    }],
  },
]);
