// Роутинг (React Router v6): публичные auth-экраны и защищённая зона.
// Guard: RequireAuth пускает только с accessToken; при его отсутствии
// редиректит на /login с сохранением исходного пути.

import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useAuthStore } from '@/lib/auth-store';
import AppLayout from '@/components/AppLayout';
import { Toaster } from '@/components/ui/Toast';
import LoginPage from '@/pages/auth/LoginPage';
import RegisterPage from '@/pages/auth/RegisterPage';
import ForgotPasswordPage from '@/pages/auth/ForgotPasswordPage';
import ResetPasswordPage from '@/pages/auth/ResetPasswordPage';
import DashboardPage from '@/pages/DashboardPage';
import CasesPage from '@/pages/cases/CasesPage';
import CaseDetailPage from '@/pages/cases/CaseDetailPage';
import AgreementsPage from '@/pages/agreements/AgreementsPage';
import CalendarPage from '@/pages/calendar/CalendarPage';
import MessengerPage from '@/pages/mail/MessengerPage';
import ProfilePage from '@/pages/ProfilePage';
import SettingsPage from '@/pages/SettingsPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
      staleTime: 30_000,
    },
  },
});

function RequireAuth({ children }: { children: ReactNode }) {
  const token = useAuthStore((state) => state.accessToken);
  const location = useLocation();
  if (token === null) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  return <>{children}</>;
}

/** Гость не должен видеть экраны входа, если уже залогинен. */
function RedirectIfAuthed({ children }: { children: ReactNode }) {
  const token = useAuthStore((state) => state.accessToken);
  if (token !== null) {
    return <Navigate to="/dashboard" replace />;
  }
  return <>{children}</>;
}

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <ScrollToTop />
        <Routes>
          <Route path="/login" element={<RedirectIfAuthed><LoginPage /></RedirectIfAuthed>} />
          <Route path="/register" element={<RedirectIfAuthed><RegisterPage /></RedirectIfAuthed>} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />

          <Route
            element={
              <RequireAuth>
                <AppLayout />
              </RequireAuth>
            }
          >
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/cases" element={<CasesPage />} />
            <Route path="/cases/:id" element={<CaseDetailPage />} />
            <Route path="/agreements" element={<AgreementsPage />} />
            <Route path="/calendar" element={<CalendarPage />} />
            <Route path="/messenger" element={<MessengerPage />} />
            <Route path="/mailbox" element={<Navigate to="/messenger" replace />} />
            <Route path="/profile" element={<ProfilePage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/analytics" element={<Navigate to="/dashboard" replace />} />
          </Route>

          <Route path="/" element={<Navigate to="/dashboard" replace />} />
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </BrowserRouter>
      <Toaster />
    </QueryClientProvider>
  );
}
