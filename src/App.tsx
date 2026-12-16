import React, { Component, ErrorInfo, ReactNode, useEffect, useState } from 'react';
import { AuthScreen } from './components/auth/AuthScreen';
import { DashboardView } from './components/dashboard/DashboardView';
import { ExerciseLibraryView } from './components/exercises/ExerciseLibraryView';
import { WorkoutsView } from './components/workouts/WorkoutsView';
import { ProgramsView } from './components/programs/ProgramsView';
import { LiveWorkoutView } from './components/live/LiveWorkoutView';
import { HistoryView } from './components/history/HistoryView';
import { AnalyticsView } from './components/analytics/AnalyticsView';
import { ProgressView } from './components/progress/ProgressView';
import { ProfileSettingsView } from './components/profile/ProfileSettingsView';
import { AIAssistantView } from './components/ai/AIAssistantView';
import { CoachDashboardView } from './components/coach/CoachDashboardView';
import { MessagingView } from './components/messaging/MessagingView';
import { GymAdminView } from './components/admin/GymAdminView';
import { PhilosophiesView } from './components/philosophies/PhilosophiesView';
import { SupplementsStoreView } from './components/supplements/SupplementsStoreView';
import { RoleOnboardingScreen } from './components/auth/RoleOnboardingScreen';
import { AppShell } from './components/layout/AppShell';
import { BrandLogo } from './components/common/BrandLogo';
import { GoogleMapsAppProvider } from './components/maps/GoogleGymsMap';
import { AppProvider, useApp } from './context/AppContext';

class ErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean; errorMsg: string }
> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMsg: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, errorMsg: error.message };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('IRONLOG ErrorBoundary:', error, info);
  }

  render() {
    if (this.state.hasError) {
      let isAr = false;
      try {
        isAr =
          document.documentElement.lang === 'ar' ||
          localStorage.getItem('ironlog_lang') === 'ar';
      } catch {
        // ignore storage restrictions
      }
      return (
        <div
          dir={isAr ? 'rtl' : 'ltr'}
          className="min-h-screen flex items-center justify-center p-6 bg-neutral-50 dark:bg-[#0F0F11] text-neutral-900 dark:text-neutral-100"
        >
          <div className="max-w-md w-full bg-white dark:bg-[#17171A] border border-red-500/30 rounded-2xl p-6 space-y-4">
            <h1 className="text-lg font-bold">
              {isAr ? 'حدث خطأ غير متوقع في التطبيق' : 'Application Error'}
            </h1>
            <p className="text-xs font-mono text-red-500 break-words">{this.state.errorMsg}</p>
            <button
              onClick={() => window.location.reload()}
              className="min-h-[40px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
            >
              {isAr ? 'إعادة التحميل' : 'Reload'}
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const IronlogRouter: React.FC = () => {
  const {
    firebaseUser,
    authReady,
    dataLoading,
    profile,
    isCoach,
    isAdmin,
    isBanned,
    language,
    needsRoleOnboarding,
    activeSection,
    signOutUser,
  } = useApp();
  const isAr = language === 'ar';

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-neutral-50 dark:bg-[#0F0F11]">
        <BrandLogo size="lg" />
      </div>
    );
  }

  if (!firebaseUser || !firebaseUser.emailVerified) {
    return <AuthScreen />;
  }

  if (dataLoading && !profile) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-neutral-50 dark:bg-[#0F0F11]">
        <BrandLogo size="lg" />
      </div>
    );
  }

  if (isBanned) {
    return (
      <div
        dir={isAr ? 'rtl' : 'ltr'}
        className="min-h-screen flex items-center justify-center p-6 bg-neutral-50 dark:bg-[#0F0F11] text-neutral-900 dark:text-neutral-100"
      >
        <div className="max-w-md w-full bg-white dark:bg-[#17171A] border border-rose-500/35 rounded-2xl p-6 space-y-4 text-center">
          <BrandLogo size="sm" />
          <h1 className="text-lg font-bold text-rose-600 dark:text-rose-400">
            {isAr ? 'تم إيقاف هذا الحساب من الإدارة' : 'Account Suspended'}
          </h1>
          <p className="text-xs text-neutral-600 dark:text-neutral-300 leading-relaxed">
            {isAr
              ? 'تم حظر وصول هذا الحساب إلى التطبيق من قبل إدارة المنصة.'
              : 'Access to this account has been suspended by platform administration.'}
          </p>
          {profile?.banReason && (
            <p className="text-xs p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-700 dark:text-rose-300">
              {profile.banReason}
            </p>
          )}
          <button
            type="button"
            onClick={() => void signOutUser()}
            className="w-full min-h-[44px] px-5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold cursor-pointer"
          >
            {isAr ? 'تسجيل الخروج' : 'Sign Out'}
          </button>
        </div>
      </div>
    );
  }

  if (needsRoleOnboarding) {
    return <RoleOnboardingScreen />;
  }

  const renderSection = () => {
    if (isCoach && !isAdmin) {
      switch (activeSection) {
        case 'coach':
          return <CoachDashboardView />;
        case 'messaging':
          return <MessagingView />;
        case 'supplements':
          return <SupplementsStoreView />;
        case 'exercises':
          return <ExerciseLibraryView />;
        case 'profile':
          return <ProfileSettingsView />;
        default:
          return <CoachDashboardView />;
      }
    }

    switch (activeSection) {
      case 'dashboard':
        return <DashboardView />;
      case 'exercises':
        return <ExerciseLibraryView />;
      case 'philosophies':
        return <PhilosophiesView />;
      case 'workouts':
        return <WorkoutsView />;
      case 'programs':
        return <ProgramsView />;
      case 'live':
        return <LiveWorkoutView />;
      case 'history':
        return <HistoryView />;
      case 'analytics':
        return <AnalyticsView />;
      case 'progress':
        return <ProgressView />;
      case 'ai':
        return <AIAssistantView />;
      case 'coach':
        return isCoach ? <CoachDashboardView /> : <DashboardView />;
      case 'supplements':
        return <SupplementsStoreView />;
      case 'messaging':
        return <MessagingView />;
      case 'admin':
        return isAdmin ? <GymAdminView /> : <DashboardView />;
      case 'profile':
        return <ProfileSettingsView />;
      default:
        return isAdmin ? <GymAdminView /> : <DashboardView />;
    }
  };

  return <AppShell>{renderSection()}</AppShell>;
};

const GmpAwareShell: React.FC = () => {
  const { language } = useApp();
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);

  useEffect(() => {
    const onQuotaExceeded = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  return (
    <GoogleMapsAppProvider language={language}>
      {gmpQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}
      <IronlogRouter />
    </GoogleMapsAppProvider>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <GmpAwareShell />
      </AppProvider>
    </ErrorBoundary>
  );
}
