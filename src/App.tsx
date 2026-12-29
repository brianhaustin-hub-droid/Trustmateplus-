import React from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { Navbar } from './components/layout/Navbar';
import { Footer } from './components/layout/Footer';
import { ToastContainer } from './components/ui/ToastContainer';
import { ContactUnlockModal } from './components/modals/ContactUnlockModal';
import { BookingRequestModal } from './components/modals/BookingRequestModal';
import { ReportModal } from './components/modals/ReportModal';

import { LandingPage } from './pages/LandingPage';
import { MarketplacePage } from './pages/MarketplacePage';
import { LiveMapPage } from './pages/LiveMapPage';
import { CategoriesPage } from './pages/CategoriesPage';
import { ProviderProfilePage } from './pages/ProviderProfilePage';
import {
  FaqsPage,
  HowItWorksPage,
  PrivacyPage,
  SafetyPage,
  TermsPage,
} from './pages/InfoPages';
import { SupportPage } from './pages/SupportPage';
import {
  AdminLoginPage,
  AuthCallbackPage,
  ChangePasswordPage,
  ForgotPasswordPage,
  GoogleAuthDemoPage,
  LoginPage,
  RegisterPage,
  ResetPasswordPage,
} from './pages/AuthPages';
import { BecomeProviderPage } from './pages/BecomeProviderPage';
import { CustomerDashboard } from './pages/CustomerDashboard';
import { ProviderDashboard } from './pages/ProviderDashboard';
import { AdminDashboard } from './pages/AdminDashboard';
import { AccountPage } from './pages/AccountPage';

const RouterView: React.FC = () => {
  const { route, authReady, currentUser, mustChangePassword } = useApp();
  const cleanPath = route.split('?')[0] || '/';

  const isProtectedPath =
    cleanPath === '/dashboard/customer' ||
    cleanPath.startsWith('/dashboard/customer/') ||
    cleanPath === '/dashboard/provider' ||
    cleanPath.startsWith('/dashboard/provider/') ||
    cleanPath === '/account' ||
    cleanPath.startsWith('/account/') ||
    ((cleanPath === '/admin' || cleanPath.startsWith('/admin/')) && cleanPath !== '/admin/login');

  // Wait for the Supabase session check before showing protected screens.
  if (isProtectedPath && !authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FAFAFA] text-sm text-[#737373]">
        Checking your session…
      </div>
    );
  }

  // Forced password change: no dashboard or account access until the server
  // confirms the password update and clears must_change_password.
  if (isProtectedPath && currentUser && mustChangePassword) {
    return (
      <div className="min-h-screen flex flex-col bg-[#FAFAFA]">
        <Navbar />
        <main className="flex-1">
          <ChangePasswordPage />
        </main>
        <Footer />
      </div>
    );
  }

  // Dashboard full-viewport routes (no public navbar/footer)
  if (cleanPath === '/dashboard/customer' || cleanPath.startsWith('/dashboard/customer/')) {
    return <CustomerDashboard />;
  }
  if (cleanPath === '/dashboard/provider' || cleanPath.startsWith('/dashboard/provider/')) {
    return <ProviderDashboard />;
  }
  if (cleanPath === '/admin' || cleanPath.startsWith('/admin/')) {
    if (cleanPath === '/admin/login') {
      return (
        <>
          <Navbar />
          <main className="flex-1">
            <AdminLoginPage />
          </main>
          <Footer />
        </>
      );
    }
    const sub = cleanPath.replace(/^\/admin\/?/, '') || 'overview';
    if (sub === 'settings/storage') {
      return <AdminDashboard initialTab="storage-settings" />;
    }
    if (sub === 'settings/branding') {
      return <AdminDashboard initialTab="branding-settings" />;
    }
    const valid = [
      'overview',
      'applications',
      'providers',
      'locations',
      'media',
      'video-categories',
      'categories',
      'content',
      'users',
      'bookings',
      'payments',
      'settings',
    ];
    return <AdminDashboard initialTab={valid.includes(sub) ? sub : 'overview'} />;
  }

  let page: React.ReactNode = <LandingPage />;

  if (cleanPath === '/marketplace') {
    page = <MarketplacePage />;
  } else if (cleanPath === '/map') {
    page = <LiveMapPage />;
  } else if (cleanPath === '/categories') {
    page = <CategoriesPage />;
  } else if (cleanPath.startsWith('/providers/')) {
    const id = cleanPath.replace('/providers/', '');
    page = <ProviderProfilePage providerId={id} />;
  } else if (cleanPath === '/how-it-works') {
    page = <HowItWorksPage />;
  } else if (cleanPath === '/safety') {
    page = <SafetyPage />;
  } else if (cleanPath === '/faqs') {
    page = <FaqsPage />;
  } else if (cleanPath === '/privacy') {
    page = <PrivacyPage />;
  } else if (cleanPath === '/terms') {
    page = <TermsPage />;
  } else if (cleanPath === '/support') {
    page = <SupportPage />;
  } else if (cleanPath === '/become-a-provider') {
    page = <BecomeProviderPage />;
  } else if (cleanPath === '/auth/login') {
    page = <LoginPage />;
  } else if (cleanPath === '/auth/register') {
    page = <RegisterPage />;
  } else if (cleanPath === '/auth/google') {
    page = <GoogleAuthDemoPage />;
  } else if (cleanPath === '/auth/forgot-password') {
    page = <ForgotPasswordPage />;
  } else if (cleanPath === '/auth/reset-password') {
    page = <ResetPasswordPage />;
  } else if (cleanPath === '/auth/change-password') {
    page = <ChangePasswordPage />;
  } else if (cleanPath === '/auth/callback') {
    page = <AuthCallbackPage />;
  } else if (cleanPath === '/account' || cleanPath.startsWith('/account/')) {
    page = <AccountPage />;
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAFA] text-[#262626]">
      <Navbar />
      <main className="flex-1">{page}</main>
      <Footer />
    </div>
  );
};

export default function App() {
  return (
    <AppProvider>
      <RouterView />
      <ContactUnlockModal />
      <BookingRequestModal />
      <ReportModal />
      <ToastContainer />
    </AppProvider>
  );
}
