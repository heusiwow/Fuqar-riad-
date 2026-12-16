import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Bell,
  BookOpen,
  Building2,
  CalendarRange,
  ClipboardList,
  Compass,
  CreditCard,
  Dumbbell,
  Globe,
  History,
  LayoutDashboard,
  Menu,
  MessageSquare,
  Package,
  Play,
  Ruler,
  Search,
  Sparkles,
  User,
  Users,
  X,
  Check,
  Trash2,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { EQUIPMENT_LABELS, MUSCLE_LABELS, tLabel } from '../../i18n/translations';
import { deleteReminder, markReminderRead } from '../../services/firestoreService';
import { AppSection } from '../../types/ironlog';
import { OfflineIndicator, PWAInstallButton, SmartInstallBanner } from '../common/PWAStatusControls';
import { BrandLogo, BrandMark } from '../common/BrandLogo';
import { WelcomeRevealOverlay } from '../common/WelcomeRevealOverlay';
import { ExerciseQuickDetailModal } from '../exercises/ExerciseQuickDetailModal';
import { ExerciseThumbnail } from '../exercises/ExerciseThumbnail';

interface AppShellProps {
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({ children }) => {
  const {
    firebaseUser,
    profile,
    language,
    setLanguage,
    unit,
    t,
    activeSection,
    homeSection,
    canGoBack,
    setActiveSection,
    goBack,
    registerBackHandler,
    allExercises,
    workouts,
    activeProgram,
    activeSession,
    openExerciseDetail,
    startWorkoutFromTemplate,
    reminders,
    coachMessages,
    athleteCoachLink,
    activeOrg,
    isCoach,
    coachPermissions,
    isAdmin,
    toasts,
    showToast,
  } = useApp();

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [remindersOpen, setRemindersOpen] = useState(false);
  const [confirmClearReminders, setConfirmClearReminders] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [notifPermission, setNotifPermission] = useState<string>(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );

  useEffect(() => {
    if (activeSection === 'admin' && !isAdmin) {
      setActiveSection(homeSection);
    }
  }, [activeSection, isAdmin, homeSection, setActiveSection]);

  // Register overlays with hardware/system Back and Escape
  useEffect(() => {
    if (!moreMenuOpen) return;
    const unreg = registerBackHandler(() => setMoreMenuOpen(false));
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      unreg();
      window.removeEventListener('keydown', onKey);
    };
  }, [moreMenuOpen, registerBackHandler]);

  useEffect(() => {
    if (!searchOpen) return;
    const unreg = registerBackHandler(() => setSearchOpen(false));
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSearchOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      unreg();
      window.removeEventListener('keydown', onKey);
    };
  }, [searchOpen, registerBackHandler]);

  useEffect(() => {
    if (!remindersOpen) return;
    const closeReminders = () => {
      setConfirmClearReminders(false);
      setRemindersOpen(false);
    };
    const unreg = registerBackHandler(closeReminders);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeReminders();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      unreg();
      window.removeEventListener('keydown', onKey);
    };
  }, [remindersOpen, registerBackHandler]);

  // Hide mobile bottom bar while virtual keyboard / text input is active so IME insets never lift it over controls
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const baseHeight = window.innerHeight;
    const isTextInput = (el: Element | null): boolean => {
      if (!el) return false;
      if (el instanceof HTMLTextAreaElement) return !el.readOnly && !el.disabled;
      if (el instanceof HTMLInputElement) {
        const nonTextTypes = new Set([
          'checkbox',
          'radio',
          'range',
          'button',
          'submit',
          'reset',
          'file',
          'color',
        ]);
        return !nonTextTypes.has(el.type.toLowerCase()) && !el.readOnly && !el.disabled;
      }
      return (el as HTMLElement).isContentEditable === true;
    };

    const syncKeyboardState = () => {
      const activeIsText = isTextInput(document.activeElement);
      const vv = window.visualViewport;
      const viewportShrunk = vv ? baseHeight - vv.height > 140 : false;
      setKeyboardOpen(activeIsText || viewportShrunk);
    };

    const onFocusOut = () => {
      window.setTimeout(syncKeyboardState, 80);
    };

    document.addEventListener('focusin', syncKeyboardState);
    document.addEventListener('focusout', onFocusOut);
    window.visualViewport?.addEventListener('resize', syncKeyboardState);
    return () => {
      document.removeEventListener('focusin', syncKeyboardState);
      document.removeEventListener('focusout', onFocusOut);
      window.visualViewport?.removeEventListener('resize', syncKeyboardState);
    };
  }, []);

  const unreadCount = useMemo(() => reminders.filter((r) => !r.read).length, [reminders]);
  const unreadMessagesCount = useMemo(
    () => coachMessages.filter((m) => !m.read && m.senderId !== firebaseUser?.uid).length,
    [coachMessages, firebaseUser?.uid]
  );

  type NavItem = {
    id: AppSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  };

  const canSeeCoachMessaging =
    !isCoach ||
    coachPermissions.manageBroadcasts ||
    coachPermissions.manageAthletes ||
    unreadMessagesCount > 0;

  const hasGymStoreAccess = Boolean(athleteCoachLink?.coachId && profile?.coachId);

  const coachConsoleItems: NavItem[] = useMemo(() => {
    if (!isCoach) return [];
    return [
      { id: 'coach', label: t.nav.coach, icon: Users },
      ...(canSeeCoachMessaging
        ? [
            {
              id: 'messaging' as AppSection,
              label: t.nav.messaging,
              icon: MessageSquare,
              badge: unreadMessagesCount,
            },
          ]
        : []),
      { id: 'supplements' as AppSection, label: t.nav.supplements, icon: Package },
      { id: 'exercises', label: t.nav.exercises, icon: BookOpen },
      ...(isAdmin ? [{ id: 'admin' as AppSection, label: t.nav.admin, icon: Building2 }] : []),
    ];
  }, [isCoach, canSeeCoachMessaging, unreadMessagesCount, isAdmin, t.nav]);

  const personalTrainingItems: NavItem[] = useMemo(() => {
    if (isCoach && !isAdmin) {
      return [];
    }
    if (isAdmin) {
      return [
        { id: 'dashboard', label: t.nav.dashboard, icon: LayoutDashboard },
        { id: 'workouts', label: t.nav.workouts, icon: ClipboardList },
        { id: 'programs', label: t.nav.programs, icon: CalendarRange },
        { id: 'live', label: t.nav.live, icon: Play },
        { id: 'history', label: t.nav.history, icon: History },
        { id: 'analytics', label: t.nav.analytics, icon: BarChart3 },
        { id: 'progress', label: t.nav.progress, icon: Ruler },
        { id: 'philosophies', label: t.nav.philosophies, icon: Compass },
        { id: 'ai', label: t.nav.ai, icon: Sparkles },
      ];
    }
    return [
      { id: 'dashboard', label: t.nav.dashboard, icon: LayoutDashboard },
      { id: 'exercises', label: t.nav.exercises, icon: BookOpen },
      { id: 'philosophies', label: t.nav.philosophies, icon: Compass },
      { id: 'workouts', label: t.nav.workouts, icon: ClipboardList },
      { id: 'programs', label: t.nav.programs, icon: CalendarRange },
      { id: 'live', label: t.nav.live, icon: Play },
      { id: 'history', label: t.nav.history, icon: History },
      { id: 'analytics', label: t.nav.analytics, icon: BarChart3 },
      { id: 'progress', label: t.nav.progress, icon: Ruler },
      { id: 'ai', label: t.nav.ai, icon: Sparkles },
      ...(hasGymStoreAccess
        ? [{ id: 'supplements' as AppSection, label: t.nav.supplements, icon: Package }]
        : []),
      { id: 'messaging', label: t.nav.messaging, icon: MessageSquare, badge: unreadMessagesCount },
    ];
  }, [isCoach, isAdmin, hasGymStoreAccess, unreadMessagesCount, t.nav]);

  const navItems: NavItem[] = useMemo(
    () => [
      ...coachConsoleItems,
      ...personalTrainingItems,
      { id: 'profile', label: t.nav.profile, icon: User },
    ],
    [coachConsoleItems, personalTrainingItems, t.nav.profile]
  );

  const mobilePrimaryTabs: AppSection[] =
    isCoach && !isAdmin
      ? (canSeeCoachMessaging
          ? (['coach', 'messaging', 'supplements', 'exercises'] as AppSection[])
          : (['coach', 'supplements', 'exercises', 'profile'] as AppSection[]))
      : isAdmin
        ? (['admin', 'coach', 'messaging', 'supplements'] as AppSection[])
        : (['dashboard', 'exercises', 'live', 'programs'] as AppSection[]);

  const mobileSecondaryTabs: AppSection[] =
    isCoach && !isAdmin
      ? (['profile'] as AppSection[]).filter((id) => !mobilePrimaryTabs.includes(id))
      : isAdmin
        ? (
            [
              'exercises',
              'dashboard',
              'workouts',
              'programs',
              'live',
              'history',
              'analytics',
              'progress',
              'philosophies',
              'ai',
              'profile',
            ] as AppSection[]
          ).filter((id, idx, arr) => !mobilePrimaryTabs.includes(id) && arr.indexOf(id) === idx)
        : ([
            ...(hasGymStoreAccess ? (['supplements'] as AppSection[]) : []),
            'philosophies',
            'workouts',
            'history',
            'analytics',
            'progress',
            'ai',
            'messaging',
            'profile',
          ] as AppSection[]);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return { exercises: allExercises.slice(0, 6), workouts: workouts.slice(0, 4) };
    const matchedExercises = allExercises
      .filter(
        (ex) =>
          ex.nameEn.toLowerCase().includes(q) ||
          ex.nameAr.toLowerCase().includes(q) ||
          ex.primaryMuscles.some(
            (m) => MUSCLE_LABELS[m].en.toLowerCase().includes(q) || MUSCLE_LABELS[m].ar.includes(q)
          ) ||
          EQUIPMENT_LABELS[ex.equipment].en.toLowerCase().includes(q) ||
          EQUIPMENT_LABELS[ex.equipment].ar.includes(q)
      )
      .slice(0, 8);
    const matchedWorkouts = workouts
      .filter((w) => w.name.toLowerCase().includes(q) || (w.description || '').toLowerCase().includes(q))
      .slice(0, 6);
    return { exercises: matchedExercises, workouts: matchedWorkouts };
  }, [searchQuery, allExercises, workouts]);

  const handleMarkAllRead = async () => {
    if (!firebaseUser) return;
    try {
      const unread = reminders.filter((r) => !r.read);
      await Promise.all(unread.map((r) => markReminderRead(firebaseUser.uid, r.id)));
    } catch {
      showToast(t.common.errorGeneric, 'error');
    }
  };

  const handleMarkReminderRead = async (remId: string) => {
    if (!firebaseUser) return;
    try {
      await markReminderRead(firebaseUser.uid, remId);
    } catch {
      showToast(t.common.errorGeneric, 'error');
    }
  };

  const handleDeleteReminder = async (remId: string) => {
    if (!firebaseUser) return;
    try {
      await deleteReminder(firebaseUser.uid, remId);
    } catch {
      showToast(t.common.errorGeneric, 'error');
    }
  };

  const handleClearAllReminders = async () => {
    if (!firebaseUser || reminders.length === 0) return;
    try {
      await Promise.all(reminders.map((r) => deleteReminder(firebaseUser.uid, r.id)));
      setConfirmClearReminders(false);
      showToast(language === 'ar' ? 'تم مسح جميع الإشعارات' : 'Cleared all reminders', 'info');
    } catch {
      showToast(t.common.errorGeneric, 'error');
    }
  };

  const handleEnableDeviceNotifications = async () => {
    if (typeof Notification === 'undefined') return;
    try {
      const perm = await Notification.requestPermission();
      setNotifPermission(perm);
      if (perm === 'granted') {
        showToast(
          language === 'ar' ? 'تم تفعيل إشعارات الجهاز بنجاح' : 'Device notifications enabled',
          'success'
        );
      } else if (perm === 'denied') {
        showToast(
          language === 'ar'
            ? 'تم رفض الإشعارات من المتصفح، يمكنك تفعيلها من إعدادات الموقع.'
            : 'Notifications blocked in browser site settings.',
          'info'
        );
      }
    } catch {
      // Ignore unsupported browser environment
    }
  };

  const handleLaunchTodayWorkoutFromReminder = () => {
    const jsDay = new Date().getDay();
    const mondayIdx = jsDay === 0 ? 6 : jsDay - 1;
    const sched =
      activeProgram?.scheduledDays?.find((d) => d.dayIndex === mondayIdx) ??
      activeProgram?.scheduledDays?.[mondayIdx];
    const matched =
      sched && !sched.isRestDay
        ? (sched.workoutId ? workouts.find((w) => w.id === sched.workoutId) : undefined) ??
          (sched.workoutName ? workouts.find((w) => w.name === sched.workoutName) : undefined)
        : undefined;
    if (matched && !activeSession) {
      void startWorkoutFromTemplate(matched, activeProgram);
    } else if (activeSession) {
      setActiveSection('live');
    } else {
      setActiveSection(activeProgram ? 'live' : 'programs');
    }
  };

  const currentNavLabel = navItems.find((n) => n.id === activeSection)?.label || t.brand;

  return (
    <MotionConfig reducedMotion="user">
    <div className="min-h-screen flex bg-neutral-50 dark:bg-[#0F0F11] text-neutral-900 dark:text-neutral-100">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 border-e sticky top-0 h-screen ${
          isCoach && !isAdmin
            ? 'border-amber-500/25 bg-[#FFFDF8] dark:bg-[#141310]'
            : 'border-neutral-200/80 dark:border-neutral-800/80 bg-white/95 dark:bg-[#141417]'
        }`}
      >
        <div
          className={`h-16 px-5 flex items-center justify-between border-b ${
            isCoach && !isAdmin
              ? 'border-amber-500/20'
              : 'border-neutral-200/80 dark:border-neutral-800/80'
          }`}
        >
          <button
            type="button"
            onClick={() => setActiveSection(homeSection)}
            className="text-start cursor-pointer rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
            aria-label={t.brand}
          >
            <BrandLogo
              size="sm"
              subtitle={
                isAdmin
                  ? language === 'ar'
                    ? 'إدارة المنصة'
                    : 'Developer'
                  : isCoach
                    ? language === 'ar'
                      ? 'بوابة الكابتن'
                      : 'Coach Hub'
                    : language === 'ar'
                      ? 'فورم'
                      : undefined
              }
            />
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-5 overflow-y-auto">
          {isCoach && coachConsoleItems.length > 0 && (
            <div className="space-y-1">
              <p className="px-3 pb-1 text-[11px] font-semibold text-amber-600/90 dark:text-amber-400/80">
                {language === 'ar' ? 'مساحة عمل المدرب' : 'Coach Workspace'}
              </p>
              {coachConsoleItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeSection === item.id;
                const accentBg =
                  isCoach && !isAdmin
                    ? 'bg-amber-500/12 border-amber-500/25'
                    : 'bg-emerald-500/12 border-emerald-500/20';
                const accentText =
                  isCoach && !isAdmin
                    ? 'text-amber-700 dark:text-amber-300'
                    : 'text-emerald-700 dark:text-emerald-400';
                const accentIcon = isCoach && !isAdmin ? 'text-amber-500' : 'text-emerald-500';
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveSection(item.id)}
                    className={`relative w-full min-h-[42px] px-3 py-2 rounded-xl text-sm font-medium flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      isActive
                        ? accentText
                        : 'text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800/60 hover:text-neutral-900 dark:hover:text-neutral-100'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="sidebar-active-bg"
                        transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                        className={`absolute inset-0 rounded-xl border pointer-events-none ${accentBg}`}
                      />
                    )}
                    <span className="relative z-10 flex items-center gap-3 truncate">
                      <Icon className={`w-4 h-4 shrink-0 ${isActive ? accentIcon : ''}`} />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.badge && item.badge > 0 ? (
                      <span className="relative z-10 min-w-[20px] h-5 px-1.5 rounded-full bg-amber-500 text-white text-[10px] font-mono font-bold flex items-center justify-center shrink-0 tabular-nums">
                        {item.badge > 9 ? '9+' : item.badge}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          )}

          {personalTrainingItems.length > 0 && (
          <div className="space-y-1">
            {isCoach && (
              <p className="px-3 pb-1 text-[11px] font-semibold text-neutral-400 dark:text-neutral-500">
                {language === 'ar' ? 'التدريب الشخصي' : 'Personal Training'}
              </p>
            )}
            {personalTrainingItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeSection === item.id;
              const isLiveRunning = item.id === 'live' && Boolean(activeSession);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveSection(item.id)}
                  className={`relative w-full min-h-[42px] px-3 py-2 rounded-xl text-sm font-medium flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                    isActive
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800/60 hover:text-neutral-900 dark:hover:text-neutral-100'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="sidebar-active-bg"
                      transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                      className="absolute inset-0 rounded-xl bg-emerald-500/12 border border-emerald-500/20 pointer-events-none"
                    />
                  )}
                  <span className="relative z-10 flex items-center gap-3 truncate">
                    <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-emerald-500' : ''}`} />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {isLiveRunning ? (
                    <span className="relative z-10 text-[11px] font-mono text-emerald-600 dark:text-emerald-400 shrink-0">
                      {language === 'ar' ? 'نشط' : 'LIVE'}
                    </span>
                  ) : item.badge && item.badge > 0 ? (
                    <span className="relative z-10 min-w-[20px] h-5 px-1.5 rounded-full bg-emerald-500 text-white text-[10px] font-mono font-bold flex items-center justify-center shrink-0 tabular-nums">
                      {item.badge > 9 ? '9+' : item.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
          )}
        </nav>

        {/* User Footer */}
        <div className="p-3 border-t border-neutral-200 dark:border-neutral-800/80 space-y-2">
          <PWAInstallButton />
          <button
            type="button"
            onClick={() => setActiveSection('profile')}
            className={`w-full p-2.5 rounded-xl flex items-center gap-3 text-start transition-colors cursor-pointer ${
              activeSection === 'profile'
                ? 'bg-emerald-500/12'
                : 'hover:bg-neutral-100 dark:hover:bg-neutral-800/60'
            }`}
          >
            <div className="w-9 h-9 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-semibold text-sm shrink-0">
              {(profile?.displayName || (language === 'ar' ? (isCoach ? 'ك' : 'ر') : isCoach ? 'C' : 'A'))
                .slice(0, 1)
                .toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium truncate">
                {profile?.displayName ||
                  (isCoach
                    ? language === 'ar'
                      ? 'الكابتن'
                      : 'Coach'
                    : language === 'ar'
                      ? 'رياضي'
                      : 'Athlete')}
              </p>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
                {activeOrg?.name
                  ? activeOrg.name
                  : isCoach
                    ? language === 'ar'
                      ? coachPermissions.mode === 'coach_owner'
                        ? 'كابتن · مالك القاعة'
                        : coachPermissions.mode === 'coach_only'
                          ? 'كابتن تدريب'
                          : 'كابتن · صلاحيات مخصصة'
                      : coachPermissions.mode === 'coach_owner'
                        ? 'Coach · Gym Owner'
                        : coachPermissions.mode === 'coach_only'
                          ? 'Training Coach'
                          : 'Coach · Custom Access'
                    : `${unit === 'lb' ? t.common.lb : t.common.kg} · ${language === 'ar' ? 'العربية' : 'EN'}`}
              </p>
            </div>
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 pb-[calc(6rem+var(--app-safe-bottom))] lg:pb-0">
        {/* Top Bar */}
        <header
          style={{ paddingTop: 'var(--app-safe-top)' }}
          className="sticky top-0 z-30 min-h-[calc(3.25rem+var(--app-safe-top))] lg:min-h-[4rem] px-3 sm:px-4 lg:px-8 border-b border-neutral-200/80 dark:border-neutral-800/80 bg-white/90 dark:bg-[#0F0F11]/90 backdrop-blur-xl flex items-center justify-between gap-2 sm:gap-4"
        >
          <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0">
            {canGoBack && (
              <button
                type="button"
                onClick={() => goBack()}
                aria-label={t.common.back}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800/60 text-neutral-700 dark:text-neutral-200 transition-colors cursor-pointer shrink-0"
              >
                {language === 'ar' ? (
                  <ArrowRight className="w-4 h-4" />
                ) : (
                  <ArrowLeft className="w-4 h-4" />
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() => setActiveSection(homeSection)}
              aria-label={t.brand}
              className="lg:hidden shrink-0 cursor-pointer rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
            >
              <BrandMark size="xs" />
            </button>
            <h2 className="text-sm lg:text-base font-semibold truncate">{currentNavLabel}</h2>
          </div>

          {/* Search Trigger */}
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="hidden sm:flex items-center gap-2.5 min-h-[38px] w-64 md:w-80 px-4 rounded-full bg-neutral-100 dark:bg-[#17171A] border border-neutral-200 dark:border-neutral-800 text-xs text-neutral-500 dark:text-neutral-400 hover:border-emerald-500/40 transition-colors cursor-pointer"
          >
            <Search className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{t.common.search}</span>
          </button>

          {/* Right Actions */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <div className="lg:hidden">
              <PWAInstallButton compact />
            </div>
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="sm:hidden min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800/60 cursor-pointer"
              aria-label={t.common.search}
            >
              <Search className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setLanguage(language === 'en' ? 'ar' : 'en')}
              className="min-h-[38px] px-2 sm:px-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-800/60 text-xs font-medium inline-flex items-center gap-1 sm:gap-1.5 transition-colors cursor-pointer shrink-0"
              aria-label={t.profile.language}
              title={t.profile.language}
            >
              <Globe className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              <span>{language === 'en' ? 'العربية' : 'EN'}</span>
            </button>

            <button
              type="button"
              onClick={() => setRemindersOpen(true)}
              className="relative min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800/60 transition-colors cursor-pointer"
              aria-label={t.common.reminders}
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute top-1.5 end-1.5 min-w-[16px] h-4 px-1 rounded-full bg-emerald-500 text-white text-[10px] font-mono font-bold flex items-center justify-center">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>

            {isCoach && !isAdmin ? (
              <button
                type="button"
                onClick={() => setActiveSection('supplements')}
                className="min-h-[38px] px-3 sm:px-4 py-1.5 rounded-full bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-sm transition-colors cursor-pointer"
              >
                <Package className="w-3.5 h-3.5" />
                <span>{t.nav.supplements}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setActiveSection('live')}
                className="min-h-[38px] px-3 sm:px-4 py-1.5 rounded-full bg-[#141416] hover:bg-neutral-800 text-[#FAF7F0] dark:bg-[#F5F0E6] dark:hover:bg-white dark:text-[#111113] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-sm transition-colors cursor-pointer"
              >
                <Activity className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-700" />
                <span>{activeSession ? t.dashboard.resumeSession : t.nav.live}</span>
              </button>
            )}
          </div>
        </header>

        {/* Viewport Content with Crisp Non-Blocking Page Transition */}
        <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 lg:py-7 overflow-x-clip">
          <SmartInstallBanner />
          <motion.div
            key={activeSection}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.14 }}
          >
            {children}
          </motion.div>
        </main>
      </div>

      {/* Mobile Bottom Navigation (Anchored to safe-area-bottom, auto-hides while virtual keyboard is open) */}
      <nav
        aria-label={language === 'ar' ? 'التنقل على الجوال' : 'Mobile navigation'}
        aria-hidden={keyboardOpen}
        style={{
          paddingBottom: 'var(--app-safe-bottom)',
          height: 'calc(3.5rem + var(--app-safe-bottom))',
        }}
        className={`${
          keyboardOpen ? 'hidden' : 'lg:hidden grid'
        } fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#141417]/95 backdrop-blur-md border-t border-neutral-200 dark:border-neutral-800 grid-cols-5 items-stretch`}
      >
        {mobilePrimaryTabs.map((tabId) => {
          const item = navItems.find((n) => n.id === tabId);
          if (!item) return null;
          const Icon = item.icon;
          const isActive = activeSection === tabId;
          return (
            <button
              key={tabId}
              type="button"
              onClick={() => setActiveSection(tabId)}
              className={`relative h-full flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors cursor-pointer ${
                isActive ? 'text-emerald-600 dark:text-emerald-400' : 'text-neutral-500 dark:text-neutral-400'
              }`}
            >
              {isActive && (
                <span className="absolute top-0 inset-x-3 h-0.5 rounded-full bg-emerald-500 pointer-events-none" />
              )}
              <div className="relative">
                <Icon className="w-4 h-4" />
                {item.badge && item.badge > 0 ? (
                  <span className="absolute -top-1 -end-2 min-w-[14px] h-3.5 px-1 rounded-full bg-emerald-500 text-white text-[9px] font-mono font-bold flex items-center justify-center tabular-nums">
                    {item.badge > 9 ? '9+' : item.badge}
                  </span>
                ) : null}
              </div>
              <span className="truncate max-w-[68px]">{item.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMoreMenuOpen(true)}
          className={`relative h-full flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors cursor-pointer ${
            mobileSecondaryTabs.includes(activeSection)
              ? 'text-emerald-600 dark:text-emerald-400'
              : 'text-neutral-500 dark:text-neutral-400'
          }`}
        >
          {mobileSecondaryTabs.includes(activeSection) && (
            <span className="absolute top-0 inset-x-3 h-0.5 rounded-full bg-emerald-500 pointer-events-none" />
          )}
          <Menu className="w-4 h-4" />
          <span>{t.nav.more}</span>
        </button>
      </nav>

      {/* Mobile More Drawer */}
      <AnimatePresence>
        {moreMenuOpen && (
          <motion.div
            key="mobile-more-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={() => setMoreMenuOpen(false)}
            className="lg:hidden fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end"
          >
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
              onClick={(e) => e.stopPropagation()}
              style={{ paddingBottom: 'calc(1.5rem + var(--app-safe-bottom))' }}
              className="w-full bg-white dark:bg-[#17171A] border-t border-neutral-200 dark:border-neutral-800 rounded-t-3xl p-5 space-y-3 max-h-[82vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between pb-2 border-b border-neutral-200 dark:border-neutral-800">
                <span className="font-semibold text-sm">{t.nav.more}</span>
                <button
                  type="button"
                  onClick={() => setMoreMenuOpen(false)}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="grid grid-cols-1 gap-1">
                {mobileSecondaryTabs.map((tabId) => {
                  const item = navItems.find((n) => n.id === tabId);
                  if (!item) return null;
                  const Icon = item.icon;
                  const isActive = activeSection === tabId;
                  return (
                    <button
                      key={tabId}
                      type="button"
                      onClick={() => {
                        setActiveSection(tabId);
                        setMoreMenuOpen(false);
                      }}
                      className={`w-full min-h-[48px] px-4 rounded-xl flex items-center justify-between gap-3 text-sm font-medium ${
                        isActive
                          ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                          : 'hover:bg-neutral-100 dark:hover:bg-neutral-800/60'
                      }`}
                    >
                      <span className="flex items-center gap-3">
                        <Icon className="w-5 h-5" />
                        <span>{item.label}</span>
                      </span>
                      {item.badge && item.badge > 0 ? (
                        <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-emerald-500 text-white text-[10px] font-mono font-bold flex items-center justify-center tabular-nums">
                          {item.badge > 9 ? '9+' : item.badge}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Global Search Modal with Exercise Thumbnails */}
      <AnimatePresence>
        {searchOpen && (
          <motion.div
            key="global-search-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-start justify-center p-4 pt-16 sm:pt-24"
            onClick={() => setSearchOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, y: -12, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.98 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="w-full max-w-xl bg-white dark:bg-[#17171A] border border-neutral-200/80 dark:border-white/[0.07] rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.03)] dark:shadow-none overflow-hidden shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center gap-3 px-4 py-3 border-b border-neutral-200 dark:border-neutral-800">
                <Search className="w-4 h-4 text-neutral-400 shrink-0" />
                <input
                  type="text"
                  autoFocus
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t.common.searchPlaceholder}
                  className="flex-1 bg-transparent text-sm focus:outline-none"
                />
                <button
                  onClick={() => setSearchOpen(false)}
                  className="p-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-500 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="max-h-[60vh] overflow-y-auto p-3 space-y-4">
                {/* Exercises Results */}
                <div>
                  <p className="px-2 pb-1.5 text-xs font-medium text-neutral-500 dark:text-neutral-400">
                    {t.nav.exercises}
                  </p>
                  {searchResults.exercises.length === 0 ? (
                    <div className="px-2 py-2 flex items-center justify-between gap-2">
                      <p className="text-xs text-neutral-400">{t.common.noResults}</p>
                      {searchQuery.trim() && searchResults.workouts.length === 0 && (
                        <button
                          type="button"
                          onClick={() => setSearchQuery('')}
                          className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                        >
                          {language === 'ar' ? 'مسح البحث' : 'Clear search'}
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-1">
                      {searchResults.exercises.map((ex) => (
                        <button
                          key={ex.id}
                          onClick={() => {
                            openExerciseDetail(ex.id);
                            setSearchOpen(false);
                          }}
                          className="group w-full px-2.5 py-2 rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800/60 flex items-center justify-between text-start gap-3 transition-colors cursor-pointer"
                        >
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <ExerciseThumbnail exercise={ex} size="sm" showVideoBadge />
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-semibold truncate group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors">
                                {language === 'ar' ? ex.nameAr : ex.nameEn}
                              </p>
                              <p className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                                {language === 'ar' ? ex.nameEn : ex.nameAr} ·{' '}
                                {ex.primaryMuscles
                                  .map((m) => tLabel(MUSCLE_LABELS[m], language))
                                  .join(language === 'ar' ? '، ' : ', ')}{' '}
                                · {tLabel(EQUIPMENT_LABELS[ex.equipment], language)}
                              </p>
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Workouts Results (Athletes & Admin only) */}
                {(!isCoach || isAdmin) && searchResults.workouts.length > 0 && (
                  <div>
                    <p className="px-2 pb-1.5 text-xs font-medium text-neutral-500 dark:text-neutral-400">
                      {t.nav.workouts}
                    </p>
                    <div className="space-y-1">
                      {searchResults.workouts.map((w) => {
                        const isSameActive = activeSession?.workoutId === w.id;
                        return (
                        <div
                          key={w.id}
                          className="px-3 py-2.5 rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800/60 flex items-center justify-between gap-3"
                        >
                          <button
                            onClick={() => {
                              setActiveSection('workouts');
                              setSearchOpen(false);
                            }}
                            className="min-w-0 flex-1 text-start cursor-pointer"
                          >
                            <p className="text-sm font-medium truncate">{w.name}</p>
                            <p className="text-xs text-neutral-500 dark:text-neutral-400">
                              {w.exercises.length} {t.workouts.exercisesInWorkout}
                            </p>
                          </button>
                          <button
                            onClick={() => {
                              if (isSameActive) {
                                setActiveSection('live');
                              } else {
                                startWorkoutFromTemplate(w);
                              }
                              setSearchOpen(false);
                            }}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium shrink-0 cursor-pointer"
                          >
                            {isSameActive ? t.dashboard.resumeSession : t.common.start}
                          </button>
                        </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Reminders Drawer */}
      <AnimatePresence>
        {remindersOpen && (
          <motion.div
            key="reminders-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex justify-end"
            onClick={() => setRemindersOpen(false)}
          >
            <motion.div
              initial={{ x: language === 'ar' ? '-100%' : '100%' }}
              animate={{ x: 0 }}
              exit={{ x: language === 'ar' ? '-100%' : '100%' }}
              transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
              className="w-full max-w-md bg-white dark:bg-[#17171A] border-s border-neutral-200 dark:border-neutral-800 h-full flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
            <div className="p-4 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-3">
              <h3 className="font-semibold text-base">{t.common.reminders}</h3>
              <div className="flex items-center gap-2">
                {unreadCount > 0 && (
                  <button
                    onClick={handleMarkAllRead}
                    className="text-xs text-emerald-600 dark:text-emerald-400 hover:underline px-2 py-1 cursor-pointer"
                  >
                    {t.common.markAllRead}
                  </button>
                )}
                {reminders.length > 0 &&
                  (confirmClearReminders ? (
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleClearAllReminders()}
                        className="text-xs font-semibold text-red-600 dark:text-red-400 hover:underline px-1.5 py-1 cursor-pointer"
                      >
                        {t.common.confirm}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClearReminders(false)}
                        className="text-xs text-neutral-500 hover:underline px-1.5 py-1 cursor-pointer"
                      >
                        {t.common.cancel}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmClearReminders(true)}
                      className="text-xs text-neutral-500 hover:text-red-500 hover:underline px-2 py-1 cursor-pointer"
                    >
                      {language === 'ar' ? 'مسح الكل' : 'Clear All'}
                    </button>
                  ))}
                <button
                  onClick={() => {
                    setConfirmClearReminders(false);
                    setRemindersOpen(false);
                  }}
                  className="p-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
              {notifPermission === 'default' && (
                <div className="p-3 rounded-xl bg-emerald-500/8 border border-emerald-500/25 flex items-center justify-between gap-2.5">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-200">
                      {language === 'ar'
                        ? 'فعّل إشعارات الجهاز للتنبيه الفوري'
                        : 'Enable device notifications'}
                    </p>
                    <p className="text-[11px] text-neutral-600 dark:text-neutral-400">
                      {language === 'ar'
                        ? 'لتصلك تنبيهات جدول اليوم وقرب انتهاء الاشتراك مباشرة.'
                        : 'Receive instant daily workout and expiry alerts.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleEnableDeviceNotifications()}
                    className="min-h-[32px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold shrink-0 cursor-pointer"
                  >
                    {language === 'ar' ? 'تفعيل' : 'Enable'}
                  </button>
                </div>
              )}
              {reminders.length === 0 ? (
                <p className="text-sm text-neutral-500 dark:text-neutral-400 text-center py-12">
                  {t.common.noReminders}
                </p>
              ) : (
                reminders.map((rem) => {
                  const isSubAlert = rem.type === 'subscription_alert';
                  const isWorkoutAlert =
                    rem.type === 'program_schedule' ||
                    rem.type === 'scheduled_workout' ||
                    rem.type === 'program_change';
                  return (
                    <div
                      key={rem.id}
                      className={`p-3.5 rounded-xl border transition-colors ${
                        rem.read
                          ? 'bg-neutral-50 dark:bg-[#0F0F11] border-neutral-200 dark:border-neutral-800/80 opacity-80'
                          : isSubAlert
                            ? 'bg-amber-500/10 border-amber-500/40'
                            : 'bg-emerald-500/5 border-emerald-500/30'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-1 min-w-0 flex-1">
                          <p className="text-sm font-medium flex items-center gap-1.5">
                            {isSubAlert ? (
                              <CreditCard className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                            ) : isWorkoutAlert ? (
                              <Dumbbell className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                            ) : (
                              <Bell className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                            )}
                            <span>{language === 'ar' ? rem.titleAr : rem.titleEn}</span>
                          </p>
                          <p className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed">
                            {language === 'ar' ? rem.messageAr : rem.messageEn}
                          </p>
                          {(rem.type === 'program_change' ||
                            rem.type === 'program_schedule' ||
                            rem.type === 'scheduled_workout' ||
                            rem.type === 'subscription_alert') && (
                            <div className="pt-1.5 flex flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  if (!rem.read && firebaseUser) {
                                    void handleMarkReminderRead(rem.id);
                                  }
                                  if (rem.type === 'subscription_alert') {
                                    if (isCoach) {
                                      setActiveSection('profile');
                                    } else {
                                      setActiveSection('messaging');
                                    }
                                  } else if (
                                    rem.type === 'program_schedule' ||
                                    rem.type === 'scheduled_workout'
                                  ) {
                                    handleLaunchTodayWorkoutFromReminder();
                                  } else {
                                    setActiveSection('programs');
                                  }
                                  setRemindersOpen(false);
                                }}
                                className={`min-h-[32px] px-3 rounded-lg text-white text-[11px] font-semibold cursor-pointer ${
                                  rem.type === 'subscription_alert'
                                    ? 'bg-amber-600 hover:bg-amber-500'
                                    : 'bg-emerald-600 hover:bg-emerald-500'
                                }`}
                              >
                                {rem.type === 'subscription_alert'
                                  ? isCoach
                                    ? language === 'ar'
                                      ? 'حالة الاشتراك'
                                      : 'Subscription Status'
                                    : language === 'ar'
                                      ? 'تواصل مع الكابتن'
                                      : 'Message Coach'
                                  : rem.type === 'program_schedule' ||
                                      rem.type === 'scheduled_workout'
                                    ? t.apex.startCourseTodayBtn
                                    : t.apex.viewCourseBtn}
                              </button>
                            </div>
                          )}
                        </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {!rem.read && firebaseUser && (
                          <button
                            onClick={() => handleMarkReminderRead(rem.id)}
                            className="p-1.5 rounded-lg hover:bg-emerald-500/15 text-emerald-500"
                            title={language === 'ar' ? 'تحديد كمقروء' : 'Mark read'}
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {firebaseUser && (
                          <button
                            onClick={() => handleDeleteReminder(rem.id)}
                            className="p-1.5 rounded-lg hover:bg-red-500/15 text-neutral-400 hover:text-red-500"
                            title={t.common.delete}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                  );
                })
              )}
            </div>
          </motion.div>
        </motion.div>
        )}
      </AnimatePresence>

      {/* Toast Stack */}
      <div className="fixed bottom-[calc(4.25rem+var(--app-safe-bottom))] lg:bottom-6 end-4 z-50 flex flex-col gap-2 max-w-sm pointer-events-none">
        <AnimatePresence>
          {toasts.map((toast) => (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: 12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.96 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className={`pointer-events-auto px-4 py-3 rounded-xl text-xs font-medium shadow-lg border ${
                toast.type === 'error'
                  ? 'bg-red-950 text-red-100 border-red-800'
                  : 'bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900 border-neutral-800 dark:border-neutral-200'
              }`}
            >
              {toast.text}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      <ExerciseQuickDetailModal />
      <WelcomeRevealOverlay />
      <OfflineIndicator />
    </div>
    </MotionConfig>
  );
};
