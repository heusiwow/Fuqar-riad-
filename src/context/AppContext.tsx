import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  deleteUser,
  EmailAuthProvider,
  onIdTokenChanged,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import { BUILTIN_EXERCISES } from '../data/exercises';
import { TRANSLATIONS } from '../i18n/translations';
import { auth, googleProvider } from '../lib/firebase';
import {
  acceptCoachAssignment,
  claimCoachUsername,
  createActiveSession,
  createReminder,
  deactivateCoachUsername,
  deleteUserAccountData,
  ensureOrGetCoachCode,
  ensureUserProfile,
  generateSafeId,
  isDeveloperAdminEmail,
  isValidCoachUsernameFormat,
  linkAthleteToAcceptedCoach,
  loadCachedProfile,
  loadLocalActiveSession,
  normalizeCoachUsername,
  saveCachedProfile,
  saveLocalActiveSession,
  subscribeActiveSession,
  subscribeAthleteCoachLinks,
  subscribeAthleteGymSubscriptions,
  subscribeAthleteJoinRequests,
  subscribeCoachAssignmentsForAthlete,
  subscribeCoachAssignmentsForCoach,
  subscribeCoachCode,
  subscribeCoachDirectory,
  subscribeCoachGroups,
  subscribeCoachJoinRequests,
  subscribeCoachMessages,
  subscribeCoachRoster,
  subscribeCoachTeamMembers,
  subscribeGymOrganizations,
  subscribeGymStore,
  subscribeGymSubscriptions,
  subscribeSupportedGymContacts,
  subscribeSupportedGyms,
  subscribeUserProfile,
  subscribeUserSubcollection,
  syncAssignmentAthleteUid,
  syncSubscriptionAthleteUid,
  touchUserPresence,
  updateUserFavorites,
  updateUserProfileSettings,
} from '../services/firestoreService';
import {
  isLocalDeviceModeEnabled,
  LOCAL_DEVICE_UID,
  localEnsureUserProfile,
  setLocalDeviceModeEnabled,
} from '../services/localDeviceStore';
import {
  ActiveWorkoutSession,
  AppSection,
  BodyMeasurement,
  CoachAssignment,
  CoachGroup,
  CoachJoinRequest,
  CoachingLink,
  CoachMessage,
  CoachPermissions,
  CoachProfileCode,
  CoachTeamMember,
  CoachUsernameDirectoryEntry,
  Exercise,
  ExerciseNote,
  GymOrganization,
  GymStore,
  GymSubscriptionRecord,
  SupportedGym,
  SupportedGymContact,
  Language,
  LiveExerciseEntry,
  LiveSetEntry,
  ManualMacroLog,
  PerformanceGoal,
  PersonalRecord,
  ThemeMode,
  TrainingProgram,
  UserProfile,
  UserReminder,
  UserRole,
  WeightUnit,
  WorkoutSessionHistory,
  WorkoutTemplate,
} from '../types/ironlog';
import {
  describeWorkoutMuscles,
  evaluateSubscriptionExpiry,
  getLocalDateKey,
  getPreviousExercisePerformance,
} from '../utils/calculations';
import { resolveCoachPermissions } from '../utils/coachPermissions';
import { getExerciseBiomechanics } from '../utils/exerciseBiomechanics';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  text: string;
}

export interface CoachCourseNotice {
  assignmentId: string;
  coachName: string;
  programName: string;
  notes?: string;
  programId?: string;
  receivedAtIso: string;
}

interface AppContextValue {
  firebaseUser: User | null;
  isLocalDeviceMode: boolean;
  authReady: boolean;
  dataLoading: boolean;
  profile: UserProfile | null;
  userRole: UserRole;
  isCoach: boolean;
  isAdmin: boolean;
  isBanned: boolean;
  coachPlatformActive: boolean;
  coachPermissions: CoachPermissions;
  updateCoachPermissions: (perms: CoachPermissions) => Promise<void>;
  needsRoleOnboarding: boolean;
  completeRoleOnboarding: (
    role: 'athlete' | 'coach',
    displayName?: string,
    coachPermissions?: CoachPermissions,
    coachUsername?: string
  ) => Promise<void>;
  switchRole: (role: 'athlete' | 'coach', coachUsername?: string) => Promise<void>;
  claimMyCoachUsername: (
    username: string,
    extras?: {
      coachName?: string;
      gymName?: string;
      governorateId?: string;
      governorateAr?: string;
      governorateEn?: string;
      coachSpecialty?: string;
      coachExperience?: string;
      coachBio?: string;
    }
  ) => Promise<string>;
  latestCoachCourseNotice: CoachCourseNotice | null;
  dismissCoachCourseNotice: () => void;
  language: Language;
  theme: ThemeMode;
  unit: WeightUnit;
  t: (typeof TRANSLATIONS)['en'] | (typeof TRANSLATIONS)['ar'];
  activeSection: AppSection;
  homeSection: AppSection;
  canGoBack: boolean;
  setActiveSection: (section: AppSection) => void;
  goBack: () => boolean;
  registerBackHandler: (handler: () => void) => () => void;
  selectedExerciseId: string | null;
  openExerciseDetail: (exerciseId: string) => void;
  clearSelectedExercise: () => void;
  previewExerciseId: string | null;
  openExercisePreview: (exerciseId: string) => void;
  closeExercisePreview: () => void;
  selectedHistorySessionId: string | null;
  openHistorySession: (sessionId: string) => void;
  clearSelectedHistorySession: () => void;
  selectedChatAthleteUid: string | null;
  openCoachChat: (athleteUid: string) => void;
  clearSelectedChatAthlete: () => void;
  requestedCoachTab: 'roster' | 'accounts' | 'team' | null;
  clearRequestedCoachTab: () => void;
  pendingJoinCode: string | null;
  clearPendingJoinCode: () => void;
  activeOrg: GymOrganization | null;
  allExercises: Exercise[];
  customExercises: Exercise[];
  exerciseNotes: Record<string, ExerciseNote>;
  workouts: WorkoutTemplate[];
  programs: TrainingProgram[];
  activeProgram: TrainingProgram | null;
  activeSession: ActiveWorkoutSession | null;
  setActiveSessionLocal: (session: ActiveWorkoutSession | null) => void;
  sessions: WorkoutSessionHistory[];
  personalRecords: Record<string, PersonalRecord>;
  goals: PerformanceGoal[];
  measurements: BodyMeasurement[];
  macros: ManualMacroLog[];
  reminders: UserReminder[];
  coachGroups: CoachGroup[];
  coachRoster: CoachingLink[];
  coachTeamMembers: CoachTeamMember[];
  athleteCoachLink: CoachingLink | null;
  coachAssignments: CoachAssignment[];
  coachMessages: CoachMessage[];
  coachProfileCode: CoachProfileCode | null;
  gymStore: GymStore | null;
  gymSubscriptions: GymSubscriptionRecord[];
  athleteGymSubscriptions: GymSubscriptionRecord[];
  supportedGyms: SupportedGym[];
  supportedGymContacts: SupportedGymContact[];
  coachDirectory: CoachUsernameDirectoryEntry[];
  athleteJoinRequests: CoachJoinRequest[];
  coachJoinRequests: CoachJoinRequest[];
  toasts: ToastMessage[];
  showToast: (text: string, type?: 'success' | 'error' | 'info') => void;
  setLanguage: (lang: Language) => Promise<void>;
  setTheme: (theme: ThemeMode) => Promise<void>;
  setUnit: (unit: WeightUnit) => Promise<void>;
  toggleFavoriteExercise: (exerciseId: string) => Promise<void>;
  startWorkoutFromTemplate: (workout: WorkoutTemplate, program?: TrainingProgram | null) => Promise<void>;
  startBlankWorkout: () => Promise<void>;
  refreshAuthUser: () => Promise<boolean>;
  enterLocalDeviceMode: (displayName?: string) => void;
  signOutUser: () => Promise<void>;
  deleteCurrentAccount: (currentPassword?: string) => Promise<void>;
}

const AppContext = createContext<AppContextValue | undefined>(undefined);

function readInitialJoinCode(): string | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('join');
    if (raw) {
      const clean = raw.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
      if (clean.length >= 4 && clean.length <= 32) {
        sessionStorage.setItem('apex_pending_join_code', clean);
        params.delete('join');
        const nextSearch = params.toString();
        const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
        window.history.replaceState({}, '', nextUrl);
        return clean;
      }
    }
    const stored = sessionStorage.getItem('apex_pending_join_code');
    return stored || null;
  } catch {
    return null;
  }
}

function safeGetLocal(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSetLocal(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Ignore storage errors
  }
}

function safeRemoveLocal(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // Ignore storage errors
  }
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [rawFirebaseUser, setRawFirebaseUser] = useState<User | null>(null);
  const [localDeviceMode, setLocalDeviceMode] = useState<boolean>(() => isLocalDeviceModeEnabled());
  const [authRefreshTick, setAuthRefreshTick] = useState(0);
  const [authReady, setAuthReady] = useState(false);
  const [dataLoading, setDataLoading] = useState(false);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [guestLang, setGuestLang] = useState<Language>(() => {
    try {
      const stored = localStorage.getItem('ironlog_lang');
      if (stored === 'ar' || stored === 'en') return stored;
      if (typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('ar')) {
        return 'ar';
      }
      return 'en';
    } catch {
      return 'en';
    }
  });
  const [guestTheme, setGuestTheme] = useState<ThemeMode>(() => {
    try {
      return (localStorage.getItem('ironlog_theme') as ThemeMode) === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });

  const [activeSection, setActiveSectionState] = useState<AppSection>('dashboard');
  const [selectedExerciseId, setSelectedExerciseId] = useState<string | null>(null);
  const [previewExerciseId, setPreviewExerciseId] = useState<string | null>(null);
  const [selectedHistorySessionId, setSelectedHistorySessionId] = useState<string | null>(null);
  const [selectedChatAthleteUid, setSelectedChatAthleteUid] = useState<string | null>(null);
  const [requestedCoachTab, setRequestedCoachTab] = useState<'roster' | 'accounts' | 'team' | null>(null);
  const [pendingJoinCode, setPendingJoinCode] = useState<string | null>(() => readInitialJoinCode());
  const roleGuardRef = useRef<{ isCoach: boolean; isAdmin: boolean }>({ isCoach: false, isAdmin: false });

  type NavSnapshot = {
    section: AppSection;
    exerciseId: string | null;
    historySessionId: string | null;
    chatAthleteUid: string | null;
  };
  const navStackRef = useRef<NavSnapshot[]>([
    { section: 'dashboard', exerciseId: null, historySessionId: null, chatAthleteUid: null },
  ]);
  const [navStackLength, setNavStackLength] = useState(1);
  const backHandlersRef = useRef<{ id: string; handler: () => void }[]>([]);
  const pushedHistoryCountRef = useRef(0);
  const ignoreNextPopStateRef = useRef(0);

  const registerBackHandler = useCallback((handler: () => void) => {
    const id = generateSafeId('bh');
    backHandlersRef.current = [...backHandlersRef.current, { id, handler }];
    return () => {
      backHandlersRef.current = backHandlersRef.current.filter((item) => item.id !== id);
    };
  }, []);

  const commitNavigation = useCallback(
    (next: NavSnapshot, options?: { replace?: boolean; skipScroll?: boolean }) => {
      const top = navStackRef.current[navStackRef.current.length - 1];
      const sameAsTop =
        top &&
        top.section === next.section &&
        top.exerciseId === next.exerciseId &&
        top.historySessionId === next.historySessionId &&
        top.chatAthleteUid === next.chatAthleteUid;

      setActiveSectionState(next.section);
      setSelectedExerciseId(next.exerciseId);
      setSelectedHistorySessionId(next.historySessionId);
      setSelectedChatAthleteUid(next.chatAthleteUid);

      if (options?.replace) {
        navStackRef.current = [next];
        setNavStackLength(1);
        try {
          window.history.replaceState({ formNav: true, ...next }, '');
        } catch {
          // Ignore restricted history contexts
        }
      } else if (!sameAsTop) {
        const nextStack = [...navStackRef.current.slice(-29), next];
        navStackRef.current = nextStack;
        setNavStackLength(nextStack.length);
        try {
          window.history.pushState({ formNav: true, ...next }, '');
          pushedHistoryCountRef.current += 1;
        } catch {
          // Ignore restricted history contexts
        }
      }

      if (!options?.skipScroll && typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'auto' });
      }
    },
    []
  );

  const setActiveSection = useCallback(
    (section: AppSection) => {
      let targetSection = section;
      if (targetSection === 'admin' && !roleGuardRef.current.isAdmin) {
        targetSection = roleGuardRef.current.isCoach ? 'coach' : 'dashboard';
      } else if (targetSection === 'coach' && !roleGuardRef.current.isCoach) {
        targetSection = 'dashboard';
      }

      const top = navStackRef.current[navStackRef.current.length - 1];
      if (top && top.section === targetSection && top.exerciseId === null && top.historySessionId === null) {
        if (typeof window !== 'undefined') {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
        return;
      }
      commitNavigation({
        section: targetSection,
        exerciseId: null,
        historySessionId: null,
        chatAthleteUid: targetSection === 'messaging' ? top?.chatAthleteUid ?? null : null,
      });
    },
    [commitNavigation]
  );

  const [customExercises, setCustomExercises] = useState<Exercise[]>([]);
  const [exerciseNotesList, setExerciseNotesList] = useState<ExerciseNote[]>([]);
  const [workouts, setWorkouts] = useState<WorkoutTemplate[]>([]);
  const [workoutsLoaded, setWorkoutsLoaded] = useState(false);
  const [programs, setPrograms] = useState<TrainingProgram[]>([]);
  const [activeSession, setActiveSession] = useState<ActiveWorkoutSession | null>(null);
  const [sessions, setSessions] = useState<WorkoutSessionHistory[]>([]);
  const [prList, setPrList] = useState<PersonalRecord[]>([]);
  const [goals, setGoals] = useState<PerformanceGoal[]>([]);
  const [measurements, setMeasurements] = useState<BodyMeasurement[]>([]);
  const [macros, setMacros] = useState<ManualMacroLog[]>([]);
  const [reminders, setReminders] = useState<UserReminder[]>([]);
  const [remindersLoaded, setRemindersLoaded] = useState(false);
  const [coachGroups, setCoachGroups] = useState<CoachGroup[]>([]);
  const [coachRoster, setCoachRoster] = useState<CoachingLink[]>([]);
  const [coachTeamMembers, setCoachTeamMembers] = useState<CoachTeamMember[]>([]);
  const [athleteCoachLinks, setAthleteCoachLinks] = useState<CoachingLink[]>([]);
  const [coachAssignments, setCoachAssignments] = useState<CoachAssignment[]>([]);
  const [coachMessages, setCoachMessages] = useState<CoachMessage[]>([]);
  const [coachProfileCode, setCoachProfileCode] = useState<CoachProfileCode | null>(null);
  const [gymStore, setGymStore] = useState<GymStore | null>(null);
  const [gymSubscriptions, setGymSubscriptions] = useState<GymSubscriptionRecord[]>([]);
  const [athleteGymSubscriptions, setAthleteGymSubscriptions] = useState<GymSubscriptionRecord[]>([]);
  const [supportedGyms, setSupportedGyms] = useState<SupportedGym[]>([]);
  const [supportedGymContacts, setSupportedGymContacts] = useState<SupportedGymContact[]>([]);
  const [coachDirectory, setCoachDirectory] = useState<CoachUsernameDirectoryEntry[]>([]);
  const [athleteJoinRequests, setAthleteJoinRequests] = useState<CoachJoinRequest[]>([]);
  const [coachJoinRequests, setCoachJoinRequests] = useState<CoachJoinRequest[]>([]);
  const [orgs, setOrgs] = useState<GymOrganization[]>([]);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [latestCoachCourseNotice, setLatestCoachCourseNotice] = useState<CoachCourseNotice | null>(null);

  const initialRoleRoutedUidRef = useRef<string | null>(null);
  const autoActivatingAssignmentIdsRef = useRef<Set<string>>(new Set());
  const failedAssignmentIdsRef = useRef<Set<string>>(new Set());
  const autoLinkedReqIdsRef = useRef<Set<string>>(new Set());

  const language: Language = profile?.language ?? guestLang;
  const theme: ThemeMode = profile?.theme ?? guestTheme;
  const unit: WeightUnit = profile?.unit ?? 'kg';
  const t = language === 'ar' ? TRANSLATIONS.ar : TRANSLATIONS.en;

  const isLocalDeviceMode = !rawFirebaseUser && localDeviceMode;

  const firebaseUser: User | null = useMemo(() => {
    if (rawFirebaseUser) return rawFirebaseUser;
    if (localDeviceMode) {
      return {
        uid: LOCAL_DEVICE_UID,
        displayName: guestLang === 'ar' ? 'رياضي FORM' : 'FORM Athlete',
        email: '',
        emailVerified: true,
      } as unknown as User;
    }
    return null;
    // authRefreshTick ensures consumers re-evaluate mutated fields like emailVerified / displayName after reload()
  }, [rawFirebaseUser, localDeviceMode, guestLang, authRefreshTick]);

  const firebaseUserRef = useRef<User | null>(firebaseUser);
  firebaseUserRef.current = firebaseUser;
  const activeUid = firebaseUser?.uid ?? null;
  const activeEmailVerified = Boolean(firebaseUser?.emailVerified);

  const isAdmin = Boolean(
    firebaseUser?.emailVerified && isDeveloperAdminEmail(firebaseUser.email)
  );
  const userRole: UserRole =
    profile?.role === 'gym_admin' && !isAdmin
      ? 'athlete'
      : profile?.role ?? (isAdmin ? 'gym_admin' : 'athlete');
  const isCoach = userRole === 'coach' || isAdmin;
  roleGuardRef.current = { isCoach, isAdmin };

  const isBanned = Boolean(profile?.accountStatus === 'banned' && !isAdmin);
  const todayLocalKey = getLocalDateKey();
  const coachPlatformActive =
    isAdmin ||
    (!isBanned &&
      profile?.coachSubscriptionStatus !== 'suspended' &&
      profile?.coachSubscriptionStatus !== 'expired' &&
      (!profile?.coachSubscriptionEndsAt || profile.coachSubscriptionEndsAt >= todayLocalKey));

  const homeSection: AppSection = isCoach ? 'coach' : 'dashboard';
  const coachPermissions = useMemo(
    () => resolveCoachPermissions(profile, isAdmin),
    [profile, isAdmin]
  );
  const needsRoleOnboarding = Boolean(
    firebaseUser?.emailVerified &&
      profile &&
      !isAdmin &&
      profile.roleSelected !== true &&
      safeGetLocal(`apex_role_selected_${profile.uid}`) !== '1'
  );

  const canGoBack =
    navStackLength > 1 ||
    activeSection !== homeSection ||
    selectedExerciseId !== null ||
    selectedHistorySessionId !== null ||
    previewExerciseId !== null;

  const popNavSnapshot = useCallback((fromPopState: boolean): boolean => {
    if (navStackRef.current.length <= 1) return false;
    const nextStack = navStackRef.current.slice(0, -1);
    const prevSnapshot = nextStack[nextStack.length - 1];
    navStackRef.current = nextStack;
    setNavStackLength(nextStack.length);
    setActiveSectionState(prevSnapshot.section);
    setSelectedExerciseId(prevSnapshot.exerciseId);
    setSelectedHistorySessionId(prevSnapshot.historySessionId);
    setSelectedChatAthleteUid(prevSnapshot.chatAthleteUid);

    if (fromPopState) {
      pushedHistoryCountRef.current = Math.max(0, pushedHistoryCountRef.current - 1);
      try {
        window.history.replaceState({ formNav: true, ...prevSnapshot }, '');
      } catch {
        // Ignore restricted history contexts
      }
    } else if (pushedHistoryCountRef.current > 0) {
      pushedHistoryCountRef.current -= 1;
      ignoreNextPopStateRef.current += 1;
      try {
        window.history.back();
      } catch {
        ignoreNextPopStateRef.current = Math.max(0, ignoreNextPopStateRef.current - 1);
      }
    }

    if (!fromPopState && typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
    return true;
  }, []);

  const goBack = useCallback((): boolean => {
    if (backHandlersRef.current.length > 0) {
      const topHandler = backHandlersRef.current[backHandlersRef.current.length - 1];
      topHandler.handler();
      return true;
    }

    if (previewExerciseId !== null) {
      setPreviewExerciseId(null);
      return true;
    }

    if (popNavSnapshot(false)) {
      return true;
    }

    if (selectedExerciseId !== null) {
      setSelectedExerciseId(null);
      return true;
    }

    if (selectedHistorySessionId !== null) {
      setSelectedHistorySessionId(null);
      return true;
    }

    if (activeSection !== homeSection) {
      commitNavigation(
        {
          section: homeSection,
          exerciseId: null,
          historySessionId: null,
          chatAthleteUid: null,
        },
        { replace: true }
      );
      return true;
    }

    return false;
  }, [
    activeSection,
    homeSection,
    previewExerciseId,
    selectedExerciseId,
    selectedHistorySessionId,
    popNavSnapshot,
    commitNavigation,
  ]);

  // Seed initial history entry & wire browser/PWA popstate + Android WebView back hook
  useEffect(() => {
    try {
      const current = navStackRef.current[navStackRef.current.length - 1];
      if (!window.history.state?.formNav) {
        window.history.replaceState({ formNav: true, ...current }, '');
      }
    } catch {
      // Ignore restricted history contexts
    }

    const handlePopState = () => {
      if (ignoreNextPopStateRef.current > 0) {
        ignoreNextPopStateRef.current -= 1;
        return;
      }

      if (backHandlersRef.current.length > 0 || previewExerciseId !== null) {
        if (backHandlersRef.current.length > 0) {
          const topHandler = backHandlersRef.current[backHandlersRef.current.length - 1];
          topHandler.handler();
        } else {
          setPreviewExerciseId(null);
        }
        try {
          const topSnap = navStackRef.current[navStackRef.current.length - 1];
          window.history.pushState({ formNav: true, ...topSnap }, '');
        } catch {
          // Ignore restricted history contexts
        }
        return;
      }

      if (popNavSnapshot(true)) {
        return;
      }

      if (activeSection !== homeSection) {
        commitNavigation(
          {
            section: homeSection,
            exerciseId: null,
            historySessionId: null,
            chatAthleteUid: null,
          },
          { replace: true, skipScroll: true }
        );
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [activeSection, homeSection, previewExerciseId, popNavSnapshot, commitNavigation]);

  useEffect(() => {
    const win = window as unknown as { __FORM_HANDLE_BACK__?: () => 'handled' | 'exit' };
    win.__FORM_HANDLE_BACK__ = () => (goBack() ? 'handled' : 'exit');
    return () => {
      delete win.__FORM_HANDLE_BACK__;
    };
  }, [goBack]);

  const showToast = useCallback((text: string, type: 'success' | 'error' | 'info' = 'success') => {
    const id = generateSafeId('toast');
    setToasts((prev) => [...prev.slice(-3), { id, type, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 3600);
  }, []);

  // Apply HTML theme & dir attributes
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    root.dir = language === 'ar' ? 'rtl' : 'ltr';
    root.lang = language;
    try {
      localStorage.setItem('ironlog_lang', language);
      localStorage.setItem('ironlog_theme', theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme, language]);

  // Listen to Firebase Auth & ID token refreshes
  useEffect(() => {
    const unsub = onIdTokenChanged(auth, (user) => {
      setRawFirebaseUser(user);
      if (user) {
        setLocalDeviceModeEnabled(false);
        setLocalDeviceMode(false);
      }
      setAuthReady(true);
      if (!user && !isLocalDeviceModeEnabled()) {
        initialRoleRoutedUidRef.current = null;
        autoActivatingAssignmentIdsRef.current.clear();
        setLatestCoachCourseNotice(null);
        setProfile(null);
        setCustomExercises([]);
        setExerciseNotesList([]);
        setWorkouts([]);
        setWorkoutsLoaded(false);
        setPrograms([]);
        setActiveSession(null);
        setSessions([]);
        setPrList([]);
        setGoals([]);
        setMeasurements([]);
        setMacros([]);
        setReminders([]);
        setRemindersLoaded(false);
        setRequestedCoachTab(null);
        setCoachGroups([]);
        setCoachRoster([]);
        setCoachTeamMembers([]);
        setAthleteCoachLinks([]);
        setCoachAssignments([]);
        setCoachMessages([]);
        setCoachProfileCode(null);
        setGymStore(null);
        setGymSubscriptions([]);
        setAthleteGymSubscriptions([]);
        setSupportedGymContacts([]);
        setAthleteJoinRequests([]);
        setCoachJoinRequests([]);
        setOrgs([]);
        autoLinkedReqIdsRef.current.clear();
      }
    });
    return () => unsub();
  }, []);

  // Bootstrap profile and subscribe to user collections when verified
  useEffect(() => {
    const activeUser = firebaseUserRef.current;
    if (!activeUid || !activeEmailVerified || !activeUser) {
      setDataLoading(false);
      setRemindersLoaded(false);
      setWorkoutsLoaded(false);
      return;
    }

    let cancelled = false;
    const uid = activeUid;
    const cachedProfile = loadCachedProfile(uid);
    if (cachedProfile) {
      setProfile(cachedProfile);
      setDataLoading(false);
    } else {
      setDataLoading(true);
    }
    setRemindersLoaded(false);
    setWorkoutsLoaded(false);
    const legacyIdMap: Record<string, string> = {
      'chest-supported-row-machine': 'galileo-seated-row-machine',
    };
    const resolveExerciseId = (id: string) => legacyIdMap[id] || id;
    const builtinById = new Map(BUILTIN_EXERCISES.map((ex) => [ex.id, ex]));
    const normalizeActiveSession = (session: ActiveWorkoutSession): ActiveWorkoutSession => ({
      ...session,
      exercises: session.exercises.map((ex) => {
        const resolvedId = resolveExerciseId(ex.exerciseId);
        const builtin = builtinById.get(resolvedId);
        return {
          ...ex,
          exerciseId: resolvedId,
          exerciseNameEn: builtin?.nameEn || ex.exerciseNameEn,
          exerciseNameAr: builtin?.nameAr || ex.exerciseNameAr,
        };
      }),
    });

    const localRecovered = loadLocalActiveSession(uid);
    if (localRecovered) {
      setActiveSession(normalizeActiveSession(localRecovered));
    }

    const unsubs: (() => void)[] = [];

    ensureUserProfile(
      uid,
      activeUser.displayName || '',
      activeUser.email || '',
      { language: guestLang, theme: guestTheme, unit: 'kg' }
    )
      .then((initialProfile) => {
        if (cancelled) return;
        setProfile((prev) => prev ?? initialProfile);
        unsubs.push(
          subscribeUserProfile(uid, (p) => {
            if (p) {
              saveCachedProfile(uid, p);
              setProfile(p);
            }
            setDataLoading(false);
          })
        );
        unsubs.push(
          subscribeUserSubcollection<Exercise>(
            uid,
            'customExercises',
            (items) => setCustomExercises(items.map((e) => ({ ...e, isCustom: true }))),
            'updatedAt',
            'desc'
          )
        );
        unsubs.push(
          subscribeUserSubcollection<ExerciseNote>(uid, 'exerciseNotes', setExerciseNotesList, 'updatedAt', 'desc')
        );
        unsubs.push(
          subscribeUserSubcollection<WorkoutTemplate>(
            uid,
            'workouts',
            (items) => {
              setWorkouts(
                items.map((w) => ({
                  ...w,
                  exercises: w.exercises.map((ex) => {
                    const resolvedId = resolveExerciseId(ex.exerciseId);
                    const builtin = builtinById.get(resolvedId);
                    return {
                      ...ex,
                      exerciseId: resolvedId,
                      exerciseNameEn: builtin?.nameEn || ex.exerciseNameEn,
                      exerciseNameAr: builtin?.nameAr || ex.exerciseNameAr,
                    };
                  }),
                }))
              );
              setWorkoutsLoaded(true);
            },
            'updatedAt',
            'desc'
          )
        );
        unsubs.push(
          subscribeUserSubcollection<TrainingProgram>(uid, 'programs', setPrograms, 'updatedAt', 'desc')
        );
        unsubs.push(
          subscribeActiveSession(uid, (remoteSession) => {
            if (remoteSession) {
              setActiveSession(normalizeActiveSession(remoteSession));
            } else {
              const cached = loadLocalActiveSession(uid);
              if (cached) {
                const normalizedCached = normalizeActiveSession(cached);
                setActiveSession(normalizedCached);
                if (navigator.onLine) {
                  createActiveSession(uid, normalizedCached).catch(() => {
                    // Keep local recovery intact
                  });
                }
              } else {
                setActiveSession(null);
              }
            }
          })
        );
        unsubs.push(
          subscribeUserSubcollection<WorkoutSessionHistory>(
            uid,
            'sessions',
            (items) =>
              setSessions(
                items.map((s) => ({
                  ...s,
                  exercises: s.exercises.map((ex) => {
                    const resolvedId = resolveExerciseId(ex.exerciseId);
                    const builtin = builtinById.get(resolvedId);
                    return {
                      ...ex,
                      exerciseId: resolvedId,
                      exerciseNameEn: builtin?.nameEn || ex.exerciseNameEn,
                      exerciseNameAr: builtin?.nameAr || ex.exerciseNameAr,
                    };
                  }),
                }))
              ),
            'completedAt',
            'desc'
          )
        );
        unsubs.push(
          subscribeUserSubcollection<PersonalRecord>(
            uid,
            'personalRecords',
            (items) =>
              setPrList(
                items.map((pr) => {
                  const resolvedId = resolveExerciseId(pr.exerciseId);
                  const builtin = builtinById.get(resolvedId);
                  return {
                    ...pr,
                    exerciseId: resolvedId,
                    exerciseNameEn: builtin?.nameEn || pr.exerciseNameEn,
                    exerciseNameAr: builtin?.nameAr || pr.exerciseNameAr,
                  };
                })
              ),
            'updatedAt',
            'desc'
          )
        );
        unsubs.push(
          subscribeUserSubcollection<PerformanceGoal>(
            uid,
            'goals',
            (items) =>
              setGoals(
                items.map((g) => {
                  const resolvedId = g.exerciseId ? resolveExerciseId(g.exerciseId) : undefined;
                  const builtin = resolvedId ? builtinById.get(resolvedId) : undefined;
                  return {
                    ...g,
                    exerciseId: resolvedId,
                    exerciseNameEn: builtin?.nameEn || g.exerciseNameEn,
                    exerciseNameAr: builtin?.nameAr || g.exerciseNameAr,
                  };
                })
              ),
            'updatedAt',
            'desc'
          )
        );
        unsubs.push(
          subscribeUserSubcollection<BodyMeasurement>(uid, 'measurements', setMeasurements, 'date', 'desc')
        );
        unsubs.push(
          subscribeUserSubcollection<ManualMacroLog>(uid, 'macros', setMacros, 'dateKey', 'desc')
        );
        unsubs.push(
          subscribeUserSubcollection<UserReminder>(
            uid,
            'reminders',
            (items) => {
              setReminders(items);
              setRemindersLoaded(true);
            },
            'createdAt',
            'desc'
          )
        );
      })
      .catch((err) => {
        console.error(err);
        setDataLoading(false);
      });

    return () => {
      cancelled = true;
      unsubs.forEach((u) => u());
    };
  }, [activeUid, activeEmailVerified, authRefreshTick]);

  // Role-specific Coaching, Gym Organization & Messaging Subscriptions
  useEffect(() => {
    if (!firebaseUser || !firebaseUser.emailVerified || !profile) return;
    const uid = firebaseUser.uid;
    const unsubs: (() => void)[] = [];

    if (userRole === 'coach' || userRole === 'gym_admin') {
      setAthleteCoachLinks([]);
      setAthleteGymSubscriptions([]);
      unsubs.push(subscribeCoachGroups(uid, setCoachGroups));
      unsubs.push(subscribeCoachRoster(uid, setCoachRoster));
      unsubs.push(subscribeCoachTeamMembers(uid, setCoachTeamMembers));
      unsubs.push(subscribeCoachAssignmentsForCoach(uid, setCoachAssignments));
      unsubs.push(subscribeCoachMessages(uid, 'coach', setCoachMessages));
      unsubs.push(subscribeCoachCode(uid, setCoachProfileCode));
      unsubs.push(subscribeGymSubscriptions(uid, setGymSubscriptions));
      unsubs.push(subscribeCoachJoinRequests(uid, setCoachJoinRequests));
      unsubs.push(subscribeAthleteJoinRequests(uid, setAthleteJoinRequests));
      void ensureOrGetCoachCode(uid, profile.displayName, profile.language).then(setCoachProfileCode).catch(() => {});
    } else {
      setCoachGroups([]);
      setCoachRoster([]);
      setCoachTeamMembers([]);
      setCoachProfileCode(null);
      setGymSubscriptions([]);
      setCoachJoinRequests([]);
      unsubs.push(subscribeAthleteCoachLinks(uid, setAthleteCoachLinks));
      unsubs.push(subscribeCoachAssignmentsForAthlete(uid, setCoachAssignments));
      unsubs.push(subscribeCoachMessages(uid, 'athlete', setCoachMessages));
      unsubs.push(subscribeAthleteGymSubscriptions(uid, setAthleteGymSubscriptions));
      unsubs.push(subscribeAthleteJoinRequests(uid, setAthleteJoinRequests));
    }

    if (isAdmin) {
      unsubs.push(subscribeGymOrganizations(uid, setOrgs));
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [firebaseUser, firebaseUser?.emailVerified, authRefreshTick, profile?.uid, userRole, isAdmin]);

  // Live user presence heartbeat so Developer Console can track currently active users without assignment
  useEffect(() => {
    if (!firebaseUser?.emailVerified || !firebaseUser.uid || isLocalDeviceMode) return;
    const uid = firebaseUser.uid;
    const email = firebaseUser.email;
    let lastPingMs = 0;

    const ping = (force = false) => {
      const now = Date.now();
      if (!force && now - lastPingMs < 60_000) return;
      lastPingMs = now;
      void touchUserPresence(uid, email);
    };

    ping(true);
    const intervalId = window.setInterval(() => ping(true), 180_000);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        ping(false);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [firebaseUser?.uid, firebaseUser?.email, firebaseUser?.emailVerified, isLocalDeviceMode]);

  // Enforce strict role separation on activeSection
  useEffect(() => {
    if (!authReady || dataLoading || !profile) return;
    if (activeSection === 'admin' && !isAdmin) {
      commitNavigation(
        { section: homeSection, exerciseId: null, historySessionId: null, chatAthleteUid: null },
        { replace: true, skipScroll: true }
      );
    } else if (activeSection === 'coach' && !isCoach) {
      commitNavigation(
        { section: 'dashboard', exerciseId: null, historySessionId: null, chatAthleteUid: null },
        { replace: true, skipScroll: true }
      );
    }
  }, [authReady, dataLoading, profile, activeSection, isAdmin, isCoach, homeSection, commitNavigation]);

  // Public active supported gyms & coach username directory (works pre-login & during onboarding)
  useEffect(() => {
    const unsubGyms = subscribeSupportedGyms(isAdmin, setSupportedGyms);
    const unsubCoaches = subscribeCoachDirectory(setCoachDirectory);
    return () => {
      unsubGyms();
      unsubCoaches();
    };
  }, [isAdmin, authRefreshTick]);

  // Verified signed-in gym contact details subscription
  useEffect(() => {
    if (!firebaseUser?.emailVerified) {
      setSupportedGymContacts([]);
      return;
    }
    const unsub = subscribeSupportedGymContacts(isAdmin, setSupportedGymContacts);
    return () => unsub();
  }, [firebaseUser?.emailVerified, isAdmin, authRefreshTick]);

  // Auto-complete athlete coachId profile link when a Coach accepts a consent-based Join Request
  useEffect(() => {
    if (!firebaseUser?.emailVerified || !profile || isCoach) return;
    const uid = firebaseUser.uid;
    const acceptedReqs = athleteJoinRequests.filter((r) => r.status === 'accepted' && r.athleteUid === uid);
    if (acceptedReqs.length === 0) return;

    const candidate = acceptedReqs.find((req) => {
      if (autoLinkedReqIdsRef.current.has(req.id)) return false;
      const activeLink = athleteCoachLinks.find(
        (l) => l.coachId === req.coachId && l.status === 'active'
      );
      if (!activeLink) return false;
      return profile.coachId !== req.coachId;
    });

    if (!candidate) return;
    autoLinkedReqIdsRef.current.add(candidate.id);
    void linkAthleteToAcceptedCoach(uid, candidate.coachId, candidate.coachName)
      .then(() => {
        showToast(
          language === 'ar'
            ? `وافق الكابتن ${candidate.coachName} على انضمامك — تم ربط الكورس والمتابعة الشخصية في ${candidate.gymName}`
            : `Coach ${candidate.coachName} accepted your request — linked for course & personal training at ${candidate.gymName}`,
          'success'
        );
      })
      .catch((err) => {
        console.error('Auto-complete accepted join request failed:', err);
        autoLinkedReqIdsRef.current.delete(candidate.id);
      });
  }, [
    firebaseUser?.emailVerified,
    firebaseUser?.uid,
    profile,
    isCoach,
    athleteJoinRequests,
    athleteCoachLinks,
    language,
    showToast,
  ]);

  // Restore any unread coach course notice when user loads
  useEffect(() => {
    if (!firebaseUser?.emailVerified || !profile?.uid) return;
    const raw = safeGetLocal(`apex_course_notice_${profile.uid}`);
    if (raw) {
      try {
        setLatestCoachCourseNotice(JSON.parse(raw) as CoachCourseNotice);
      } catch {
        // ignore invalid stored notice
      }
    }
  }, [firebaseUser?.emailVerified, profile?.uid]);

  // Route coaches once to Coach Hub on initial sign-in after onboarding
  useEffect(() => {
    if (!firebaseUser?.emailVerified || !profile || needsRoleOnboarding) return;
    if (initialRoleRoutedUidRef.current === profile.uid) return;
    initialRoleRoutedUidRef.current = profile.uid;
    if ((profile.role === 'coach' || isAdmin) && activeSection === 'dashboard' && !pendingJoinCode) {
      commitNavigation(
        { section: 'coach', exerciseId: null, historySessionId: null, chatAthleteUid: null },
        { replace: true, skipScroll: true }
      );
    }
  }, [firebaseUser?.emailVerified, profile, needsRoleOnboarding, isAdmin, activeSection, pendingJoinCode, commitNavigation]);

  // Auto-activate incoming Coach Assignments & raise immediate notification banner + toast
  useEffect(() => {
    if (!firebaseUser?.emailVerified || !profile || isCoach) return;
    const uid = firebaseUser.uid;
    const pendingForMe = coachAssignments.filter(
      (a) =>
        a.status === 'assigned' &&
        a.athleteUid === uid &&
        a.coachId !== uid &&
        !autoActivatingAssignmentIdsRef.current.has(a.id) &&
        !failedAssignmentIdsRef.current.has(a.id)
    );
    if (pendingForMe.length === 0) return;

    const processIncoming = async () => {
      for (const assignment of pendingForMe) {
        autoActivatingAssignmentIdsRef.current.add(assignment.id);
        try {
          const newProgId = await acceptCoachAssignment(uid, assignment, programs);
          const notice: CoachCourseNotice = {
            assignmentId: assignment.id,
            coachName: assignment.coachName,
            programName: assignment.programName,
            notes: assignment.notes,
            programId: newProgId,
            receivedAtIso: new Date().toISOString(),
          };
          setLatestCoachCourseNotice(notice);
          safeSetLocal(`apex_course_notice_${uid}`, JSON.stringify(notice));

          const alertText =
            language === 'ar'
              ? `الكابتن ${assignment.coachName} أعطاك هذا الكورس: «${assignment.programName}» — تم تفعيله تلقائياً`
              : `Coach ${assignment.coachName} gave you this course: "${assignment.programName}" — activated automatically`;
          showToast(alertText, 'success');

          if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
            try {
              new Notification(language === 'ar' ? 'كورس تدريبي جديد من الكابتن' : 'New Coach Course', {
                body: alertText,
              });
            } catch {
              // Ignore unsupported notification context
            }
          }
        } catch (err) {
          console.error('Auto-activate coach assignment failed:', err);
          failedAssignmentIdsRef.current.add(assignment.id);
          autoActivatingAssignmentIdsRef.current.delete(assignment.id);
          showToast(
            language === 'ar'
              ? `تعذّر تفعيل كورس «${assignment.programName}» تلقائياً — يمكنك تفعيله من صفحة البرامج.`
              : `Could not auto-activate "${assignment.programName}" — you can accept it in Programs.`,
            'error'
          );
        }
      }
    };

    void processIncoming();
  }, [firebaseUser?.uid, firebaseUser?.emailVerified, profile, isCoach, coachAssignments, programs, language, showToast]);

  const activeOrg = useMemo(() => orgs[0] ?? null, [orgs]);

  const athleteCoachLink = useMemo(() => {
    if (profile && profile.coachId === '') return null;
    return (
      athleteCoachLinks.find(
        (l) => l.status === 'active' && (!profile?.coachId || l.coachId === profile.coachId)
      ) ?? null
    );
  }, [athleteCoachLinks, profile]);

  // Per-Gym Supplement Store subscription: Coach sees own gym store; Athlete sees store ONLY after scanning Coach QR
  const activeStoreCoachId = useMemo(() => {
    if (!firebaseUser?.emailVerified || !profile) return null;
    if (isCoach) return firebaseUser.uid;
    if (profile.coachId && athleteCoachLink?.coachId === profile.coachId) {
      return athleteCoachLink.coachId;
    }
    return null;
  }, [firebaseUser?.emailVerified, firebaseUser?.uid, profile, isCoach, athleteCoachLink]);

  useEffect(() => {
    if (!activeStoreCoachId) {
      setGymStore(null);
      return;
    }
    const unsub = subscribeGymStore(activeStoreCoachId, setGymStore);
    return () => unsub();
  }, [activeStoreCoachId, authRefreshTick]);

  // Guard: If an athlete unlinks or hasn't scanned coach QR, leave the store view
  useEffect(() => {
    if (!dataLoading && profile && !isCoach && !athleteCoachLink && activeSection === 'supplements') {
      commitNavigation(
        { section: 'dashboard', exerciseId: null, historySessionId: null, chatAthleteUid: null },
        { replace: true }
      );
    }
  }, [dataLoading, profile, isCoach, athleteCoachLink, activeSection, commitNavigation]);

  const allExercises = useMemo(() => [...customExercises, ...BUILTIN_EXERCISES], [customExercises]);

  const exerciseNotes = useMemo(() => {
    const map: Record<string, ExerciseNote> = {};
    for (const note of exerciseNotesList) {
      map[note.exerciseId] = note;
    }
    return map;
  }, [exerciseNotesList]);

  const personalRecords = useMemo(() => {
    const map: Record<string, PersonalRecord> = {};
    for (const pr of prList) {
      map[pr.exerciseId] = pr;
    }
    return map;
  }, [prList]);

  const activeProgram = useMemo(() => {
    if (!programs.length) return null;
    if (profile?.activeProgramId) {
      const matched = programs.find((p) => p.id === profile.activeProgramId && p.status !== 'archived');
      if (matched) return matched;
    }
    return programs.find((p) => p.status === 'active') ?? null;
  }, [programs, profile?.activeProgramId]);

  // Trigger daily schedule & target-muscles workout reminder once per session
  useEffect(() => {
    if (!firebaseUser?.emailVerified || !profile || !activeProgram || activeProgram.status !== 'active') return;
    if (!remindersLoaded || !workoutsLoaded) return;
    if (profile.notificationSettings?.programSchedule === false) return;

    const jsDay = new Date().getDay();
    const mondayIdx = jsDay === 0 ? 6 : jsDay - 1;
    const todaySchedule =
      activeProgram.scheduledDays.find((d) => d.dayIndex === mondayIdx) ??
      activeProgram.scheduledDays[mondayIdx];
    if (!todaySchedule) return;

    const todayKey = getLocalDateKey();
    const alreadyLoggedToday = sessions.some((s) => getLocalDateKey(new Date(s.completedAt)) === todayKey);
    if (alreadyLoggedToday) return;

    const isRestDay = Boolean(todaySchedule.isRestDay);
    if (!isRestDay && !todaySchedule.workoutName && !todaySchedule.workoutId) return;
    const matchedWorkout = !isRestDay
      ? workouts.find((w) => w.id === todaySchedule.workoutId) ||
        (todaySchedule.workoutName ? workouts.find((w) => w.name === todaySchedule.workoutName) : undefined)
      : undefined;

    const workoutLabel =
      matchedWorkout?.name ||
      todaySchedule.workoutName ||
      (language === 'ar' ? 'تمرين اليوم' : "Today's Workout");

    const muscleSummary = matchedWorkout
      ? describeWorkoutMuscles(matchedWorkout.exercises, allExercises)
      : { muscles: [], exerciseCount: 0, labelAr: '', labelEn: '' };

    const guardKey = `ironlog_rem_${firebaseUser.uid}_${todayKey}_${activeProgram.id}_${isRestDay ? 'rest' : workoutLabel}`;
    let alreadyNotifiedSession = false;
    try {
      alreadyNotifiedSession = sessionStorage.getItem(guardKey) === '1';
      if (!alreadyNotifiedSession) {
        sessionStorage.setItem(guardKey, '1');
      }
    } catch {
      // ignore
    }

    const remId = `sched-${todayKey}-${activeProgram.id}`
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .slice(0, 120);

    const titleAr = isRestDay
      ? `جدول اليوم: يوم راحة واستشفاء`
      : `تمرين اليوم: ${workoutLabel}`.slice(0, 120);
    const titleEn = isRestDay
      ? `Today's Schedule: Rest & Recovery`
      : `Today's Workout: ${workoutLabel}`.slice(0, 120);

    const messageAr = isRestDay
      ? `اليوم مخصص للراحة والاستشفاء العضلي حسب تقسيم «${activeProgram.name}».`
      : muscleSummary.labelAr
        ? `في تقسيم «${activeProgram.name}» اليوم عندك: ${muscleSummary.labelAr} (${muscleSummary.exerciseCount} تمارين).`
        : `حصتك المجدولة اليوم ضمن برنامج «${activeProgram.name}».`;

    const messageEn = isRestDay
      ? `Today is a scheduled rest and recovery day in "${activeProgram.name}".`
      : muscleSummary.labelEn
        ? `In "${activeProgram.name}", today targets: ${muscleSummary.labelEn} (${muscleSummary.exerciseCount} exercises).`
        : `Scheduled today in your active program "${activeProgram.name}".`;

    const exists = reminders.some((r) => r.id === remId);
    if (!exists) {
      createReminder(firebaseUser.uid, {
        id: remId,
        type: 'program_schedule',
        titleEn: titleEn.slice(0, 120),
        titleAr: titleAr.slice(0, 120),
        messageEn: messageEn.slice(0, 300),
        messageAr: messageAr.slice(0, 300),
        read: false,
      }).catch(() => {
        // non-blocking
      });
    }

    if (!alreadyNotifiedSession && !isRestDay && !isCoach) {
      showToast(language === 'ar' ? `${titleAr} — ${messageAr}` : `${titleEn} — ${messageEn}`, 'info');
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        try {
          new Notification(language === 'ar' ? titleAr : titleEn, {
            body: language === 'ar' ? messageAr : messageEn,
          });
        } catch {
          // ignore
        }
      }
    }
  }, [
    firebaseUser?.uid,
    firebaseUser?.emailVerified,
    profile,
    isCoach,
    activeProgram,
    workouts,
    workoutsLoaded,
    allExercises,
    sessions,
    reminders,
    remindersLoaded,
    language,
    showToast,
  ]);

  // Automatic Athlete Subscription Expiry Alert (approaching <= 5 days or expired)
  useEffect(() => {
    if (!firebaseUser?.emailVerified || !profile || isCoach || !remindersLoaded) return;
    if (athleteGymSubscriptions.length === 0) return;

    const nonCancelled = athleteGymSubscriptions.filter((s) => s.status !== 'cancelled');
    if (nonCancelled.length === 0) return;

    const preferred =
      profile.coachId && nonCancelled.some((s) => s.coachId === profile.coachId)
        ? nonCancelled.filter((s) => s.coachId === profile.coachId)
        : nonCancelled;

    const todayKey = getLocalDateKey();
    const urgentList = preferred
      .map((sub) => ({ sub, info: evaluateSubscriptionExpiry(sub, todayKey) }))
      .filter((x) => x.info.state === 'expiring_soon' || x.info.state === 'expired')
      .sort((a, b) => a.info.daysLeft - b.info.daysLeft);

    if (urgentList.length === 0) return;
    const { sub, info } = urgentList[0];

    const bucket =
      info.state === 'expired'
        ? 'expired'
        : info.daysLeft === 0
          ? '0d'
          : info.daysLeft === 1
            ? '1d'
            : info.daysLeft <= 2
              ? '2d'
              : '5d';

    const safeSubId = (sub.id || 'sub').replace(/[^a-zA-Z0-9_-]/g, '') || 'sub';
    const safeEnd = (sub.endDate || todayKey).replace(/[^a-zA-Z0-9_-]/g, '');
    const remId = `subexp-${safeSubId}-${safeEnd}-${bucket}`.slice(0, 120);
    const guardKey = `form_subalert_${firebaseUser.uid}_${remId}`;

    let alreadyNotifiedSession = false;
    try {
      alreadyNotifiedSession = sessionStorage.getItem(guardKey) === '1';
      if (!alreadyNotifiedSession) {
        sessionStorage.setItem(guardKey, '1');
      }
    } catch {
      // ignore storage failure
    }

    const tierLabel = sub.tierName || (language === 'ar' ? 'اشتراك القاعة' : 'Gym Membership');
    const titleAr =
      info.state === 'expired'
        ? 'انتهى اشتراكك في القاعة'
        : info.daysLeft === 0
          ? 'اشتراكك في القاعة ينتهي اليوم'
          : 'تنبيه: اقترب انتهاء اشتراكك';
    const titleEn =
      info.state === 'expired'
        ? 'Your Gym Membership Expired'
        : info.daysLeft === 0
          ? 'Gym Membership Expires Today'
          : 'Gym Membership Expiring Soon';

    const messageAr =
      info.state === 'expired'
        ? `انتهى اشتراك «${tierLabel}» بتاريخ ${sub.endDate}. تواصل مع الكابتن لتجديد الاشتراك.`
        : info.daysLeft === 0
          ? `ينتهي اشتراك «${tierLabel}» اليوم (${sub.endDate}). يرجى التجديد مع الكابتن.`
          : `متبقي ${info.daysLeft} ${info.daysLeft === 1 ? 'يوم واحد' : 'أيام'} على انتهاء اشتراك «${tierLabel}» (${sub.endDate}).`;
    const messageEn =
      info.state === 'expired'
        ? `Your "${tierLabel}" membership expired on ${sub.endDate}. Please contact your coach to renew.`
        : info.daysLeft === 0
          ? `Your "${tierLabel}" membership expires today (${sub.endDate}). Please renew with your coach.`
          : `${info.daysLeft} day${info.daysLeft === 1 ? '' : 's'} left on your "${tierLabel}" membership (ends ${sub.endDate}).`;

    const existsInReminders = reminders.some((r) => r.id === remId);
    if (!existsInReminders) {
      createReminder(firebaseUser.uid, {
        id: remId,
        type: 'subscription_alert',
        titleEn: titleEn.slice(0, 120),
        titleAr: titleAr.slice(0, 120),
        messageEn: messageEn.slice(0, 300),
        messageAr: messageAr.slice(0, 300),
        read: false,
      }).catch(() => {
        // non-blocking
      });
    }

    if (!alreadyNotifiedSession) {
      showToast(language === 'ar' ? messageAr : messageEn, info.state === 'expired' ? 'error' : 'info');
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        try {
          new Notification(language === 'ar' ? titleAr : titleEn, {
            body: language === 'ar' ? messageAr : messageEn,
          });
        } catch {
          // ignore
        }
      }
    }
  }, [
    firebaseUser?.uid,
    firebaseUser?.emailVerified,
    profile,
    isCoach,
    athleteGymSubscriptions,
    reminders,
    remindersLoaded,
    language,
    showToast,
  ]);

  // Auto-sync athleteUid onto Gym Subscriptions & pre-assigned Coach Courses when a linked roster member has claimed their account
  useEffect(() => {
    if (!firebaseUser?.emailVerified || !isCoach) return;
    if (coachRoster.length === 0) return;

    const uidByLinkId = new Map<string, string>();
    for (const link of coachRoster) {
      if (link.id && link.athleteUid) {
        uidByLinkId.set(link.id, link.athleteUid);
      }
    }
    if (uidByLinkId.size === 0) return;

    for (const sub of gymSubscriptions) {
      if (!sub.athleteUid && sub.linkId) {
        const resolvedUid = uidByLinkId.get(sub.linkId);
        if (resolvedUid) {
          void syncSubscriptionAthleteUid(firebaseUser.uid, sub.id, resolvedUid);
        }
      }
    }

    for (const assignment of coachAssignments) {
      if (!assignment.athleteUid && assignment.linkId && assignment.status !== 'archived') {
        const resolvedUid = uidByLinkId.get(assignment.linkId);
        if (resolvedUid) {
          void syncAssignmentAthleteUid(firebaseUser.uid, assignment.id, resolvedUid);
        }
      }
    }
  }, [firebaseUser?.uid, firebaseUser?.emailVerified, isCoach, coachRoster, gymSubscriptions, coachAssignments]);

  const setLanguage = useCallback(
    async (lang: Language) => {
      setGuestLang(lang);
      setProfile((prev) => {
        if (!prev) return prev;
        const next = { ...prev, language: lang };
        saveCachedProfile(prev.uid, next);
        return next;
      });
      if (firebaseUser?.emailVerified) {
        updateUserProfileSettings(firebaseUser.uid, { language: lang }).catch(() => {});
      }
    },
    [firebaseUser]
  );

  const setTheme = useCallback(
    async (nextTheme: ThemeMode) => {
      setGuestTheme(nextTheme);
      setProfile((prev) => {
        if (!prev) return prev;
        const next = { ...prev, theme: nextTheme };
        saveCachedProfile(prev.uid, next);
        return next;
      });
      if (firebaseUser?.emailVerified) {
        updateUserProfileSettings(firebaseUser.uid, { theme: nextTheme }).catch(() => {});
      }
    },
    [firebaseUser]
  );

  const setUnit = useCallback(
    async (nextUnit: WeightUnit) => {
      setProfile((prev) => {
        if (!prev) return prev;
        const next = { ...prev, unit: nextUnit };
        saveCachedProfile(prev.uid, next);
        return next;
      });
      if (firebaseUser?.emailVerified) {
        updateUserProfileSettings(firebaseUser.uid, { unit: nextUnit }).catch(() => {});
      }
    },
    [firebaseUser]
  );

  const toggleFavoriteExercise = useCallback(
    async (exerciseId: string) => {
      if (!firebaseUser?.emailVerified || !profile) return;
      const current = profile.favoriteExerciseIds ?? [];
      const exists = current.includes(exerciseId);
      const next = exists ? current.filter((id) => id !== exerciseId) : [...current, exerciseId];
      await updateUserFavorites(firebaseUser.uid, next);
    },
    [firebaseUser, profile]
  );

  const openExerciseDetail = useCallback(
    (exerciseId: string) => {
      const resolvedId =
        exerciseId === 'chest-supported-row-machine' ? 'galileo-seated-row-machine' : exerciseId;
      commitNavigation({
        section: 'exercises',
        exerciseId: resolvedId,
        historySessionId: null,
        chatAthleteUid: null,
      });
    },
    [commitNavigation]
  );

  const clearSelectedExercise = useCallback(() => {
    setSelectedExerciseId(null);
    const top = navStackRef.current[navStackRef.current.length - 1];
    if (top && top.section === 'exercises' && top.exerciseId !== null) {
      navStackRef.current = [...navStackRef.current.slice(0, -1), { ...top, exerciseId: null }];
    }
  }, []);

  const openExercisePreview = useCallback((exerciseId: string) => {
    setPreviewExerciseId(exerciseId === 'chest-supported-row-machine' ? 'galileo-seated-row-machine' : exerciseId);
  }, []);

  const closeExercisePreview = useCallback(() => {
    setPreviewExerciseId(null);
  }, []);

  const openHistorySession = useCallback(
    (sessionId: string) => {
      commitNavigation({
        section: 'history',
        exerciseId: null,
        historySessionId: sessionId,
        chatAthleteUid: null,
      });
    },
    [commitNavigation]
  );

  const clearSelectedHistorySession = useCallback(() => {
    setSelectedHistorySessionId(null);
  }, []);

  const openCoachChat = useCallback(
    (athleteUid: string) => {
      commitNavigation({
        section: 'messaging',
        exerciseId: null,
        historySessionId: null,
        chatAthleteUid: athleteUid,
      });
    },
    [commitNavigation]
  );

  const clearSelectedChatAthlete = useCallback(() => {
    setSelectedChatAthleteUid(null);
  }, []);

  const clearRequestedCoachTab = useCallback(() => {
    setRequestedCoachTab(null);
  }, []);

  const clearPendingJoinCode = useCallback(() => {
    setPendingJoinCode(null);
    try {
      sessionStorage.removeItem('apex_pending_join_code');
    } catch {
      // ignore
    }
  }, []);

  const startWorkoutFromTemplate = useCallback(
    async (workout: WorkoutTemplate, program?: TrainingProgram | null) => {
      if (!firebaseUser?.emailVerified) return;
      const catalogMap = new Map(allExercises.map((e) => [e.id, e]));

      const liveExercises: LiveExerciseEntry[] = workout.exercises.map((item) => {
        const refEx = catalogMap.get(item.exerciseId);
        const bio = refEx ? getExerciseBiomechanics(refEx) : null;
        const prev = getPreviousExercisePerformance(item.exerciseId, sessions);
        const warmupCount = Math.max(0, item.warmupSets || 0);
        const workingCount = Math.max(1, item.sets || 3);
        const prevWorking = prev?.sets.filter((s) => s.setType !== 'warmup') ?? [];

        const sets: LiveSetEntry[] = [];
        for (let i = 0; i < warmupCount; i++) {
          const baseW = item.targetWeightKg ?? prevWorking[0]?.weightKg ?? 0;
          sets.push({
            setNumber: i + 1,
            setType: 'warmup',
            targetWeightKg: baseW > 0 ? Math.round(baseW * 0.5 * 2) / 2 : 0,
            targetRepsMin: 8,
            targetRepsMax: 12,
            targetRpe: 5,
            targetRir: 5,
            weightKg: baseW > 0 ? Math.round(baseW * 0.5 * 2) / 2 : 0,
            reps: 10,
            rpe: null,
            rir: null,
            completed: false,
          });
        }
        for (let i = 0; i < workingCount; i++) {
          const prevSet = prevWorking[i] ?? prevWorking[prevWorking.length - 1];
          const isLastDrop = item.technique === 'drop_set' && i === workingCount - 1 && workingCount > 1;
          const targetW = item.targetWeightKg ?? (prevSet ? prevSet.weightKg : 0);
          sets.push({
            setNumber: warmupCount + i + 1,
            setType: isLastDrop ? 'drop' : 'working',
            targetWeightKg: targetW,
            targetRepsMin: item.targetRepsMin || 8,
            targetRepsMax: item.targetRepsMax || 12,
            targetRpe: item.targetRpe ?? null,
            targetRir: item.targetRir ?? null,
            weightKg: targetW,
            reps: prevSet ? prevSet.reps : item.targetRepsMin || 10,
            rpe: null,
            rir: null,
            completed: false,
          });
        }

        return {
          itemId: item.itemId || generateSafeId('item'),
          exerciseId: item.exerciseId,
          exerciseNameEn: item.exerciseNameEn,
          exerciseNameAr: item.exerciseNameAr,
          primaryMuscles: refEx?.primaryMuscles ?? ['chest'],
          secondaryMuscles: refEx?.secondaryMuscles ?? [],
          stabilizerMuscles: bio?.stabilizerMuscles ?? [],
          technique: item.technique ?? 'standard',
          supersetGroup: item.supersetGroup ?? '',
          restSeconds: item.restSeconds ?? 90,
          notes: item.notes ?? '',
          skipped: false,
          sets,
        };
      });

      const newSession: ActiveWorkoutSession = {
        sessionId: generateSafeId('sess'),
        userId: firebaseUser.uid,
        workoutId: workout.id,
        workoutName: workout.name,
        programId: program?.id ?? activeProgram?.id ?? '',
        programName: program?.name ?? activeProgram?.name ?? '',
        startedAtMs: Date.now(),
        pausedAtMs: null,
        accumulatedPauseMs: 0,
        isPaused: false,
        currentExerciseIndex: 0,
        notes: '',
        exercises: liveExercises,
      };

      setActiveSession(newSession);
      setActiveSection('live');
      await createActiveSession(firebaseUser.uid, newSession);
    },
    [firebaseUser, allExercises, sessions, activeProgram]
  );

  const startBlankWorkout = useCallback(async () => {
    if (!firebaseUser?.emailVerified) return;
    const newSession: ActiveWorkoutSession = {
      sessionId: generateSafeId('sess'),
      userId: firebaseUser.uid,
      workoutId: '',
      workoutName: language === 'ar' ? 'تمرين حر' : 'Free Workout',
      programId: activeProgram?.id ?? '',
      programName: activeProgram?.name ?? '',
      startedAtMs: Date.now(),
      pausedAtMs: null,
      accumulatedPauseMs: 0,
      isPaused: false,
      currentExerciseIndex: 0,
      notes: '',
      exercises: [],
    };
    setActiveSession(newSession);
    setActiveSection('live');
    await createActiveSession(firebaseUser.uid, newSession);
  }, [firebaseUser, language, activeProgram]);

  const setActiveSessionLocal = useCallback(
    (next: ActiveWorkoutSession | null) => {
      setActiveSession(next);
      if (firebaseUser) {
        saveLocalActiveSession(firebaseUser.uid, next);
      }
    },
    [firebaseUser]
  );

  const refreshAuthUser = useCallback(async (): Promise<boolean> => {
    if (auth.currentUser) {
      await auth.currentUser.reload();
      await auth.currentUser.getIdToken(true);
      setRawFirebaseUser(auth.currentUser);
      setAuthRefreshTick((n) => n + 1);
      return Boolean(auth.currentUser.emailVerified);
    }
    return false;
  }, []);

  const enterLocalDeviceMode = useCallback(
    (displayName?: string) => {
      localEnsureUserProfile(displayName || '', {
        language: guestLang,
        theme: guestTheme,
        unit: 'kg',
      });
      setLocalDeviceModeEnabled(true);
      setLocalDeviceMode(true);
      setAuthReady(true);
    },
    [guestLang, guestTheme]
  );

  const signOutUser = useCallback(async () => {
    if (auth.currentUser) {
      await signOut(auth);
    }
    initialRoleRoutedUidRef.current = null;
    autoActivatingAssignmentIdsRef.current.clear();
    failedAssignmentIdsRef.current.clear();
    setLatestCoachCourseNotice(null);
    setLocalDeviceModeEnabled(false);
    setLocalDeviceMode(false);
    setProfile(null);
    setCustomExercises([]);
    setExerciseNotesList([]);
    setWorkouts([]);
    setPrograms([]);
    setActiveSession(null);
    setSessions([]);
    setPrList([]);
    setGoals([]);
    setMeasurements([]);
    setMacros([]);
    setReminders([]);
    setRemindersLoaded(false);
    setRequestedCoachTab(null);
    setCoachGroups([]);
    setCoachRoster([]);
    setCoachTeamMembers([]);
    setAthleteCoachLinks([]);
    setCoachAssignments([]);
    setCoachMessages([]);
    setCoachProfileCode(null);
    setGymStore(null);
    setGymSubscriptions([]);
    setAthleteGymSubscriptions([]);
    setOrgs([]);
  }, []);

  const deleteCurrentAccount = useCallback(
    async (currentPassword?: string) => {
      if (localDeviceMode) {
        await deleteUserAccountData(LOCAL_DEVICE_UID);
        await signOutUser();
        return;
      }

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        throw new Error('OFFLINE_DELETE_UNAVAILABLE');
      }

      const currentUser = auth.currentUser;
      if (!currentUser) {
        throw new Error('Not authenticated');
      }

      const hasPasswordProvider = currentUser.providerData.some((p) => p.providerId === 'password');
      const hasGoogleProvider = currentUser.providerData.some((p) => p.providerId === 'google.com');

      if (hasPasswordProvider && currentUser.email) {
        if (!currentPassword || !currentPassword.trim()) {
          throw new Error('PASSWORD_REQUIRED');
        }
        await reauthenticateWithCredential(
          currentUser,
          EmailAuthProvider.credential(currentUser.email, currentPassword)
        );
      } else if (hasGoogleProvider) {
        if (!Capacitor.isNativePlatform()) {
          await reauthenticateWithPopup(currentUser, googleProvider);
        } else {
          const lastSignInMs = currentUser.metadata?.lastSignInTime
            ? new Date(currentUser.metadata.lastSignInTime).getTime()
            : 0;
          if (!lastSignInMs || Date.now() - lastSignInMs > 4 * 60 * 1000) {
            throw new Error('auth/requires-recent-login');
          }
        }
      }

      if (currentUser.emailVerified) {
        await deleteUserAccountData(currentUser.uid, {
          athleteCoachLinkId: athleteCoachLink?.id,
        });
      }

      await deleteUser(currentUser);
      await signOutUser();
    },
    [localDeviceMode, athleteCoachLink?.id, signOutUser]
  );

  const updateCoachPermissions = useCallback(
    async (perms: CoachPermissions) => {
      if (!firebaseUser?.emailVerified) return;
      const uid = firebaseUser.uid;
      await updateUserProfileSettings(uid, { coachPermissions: perms });
      setProfile((prev) => {
        if (!prev) return prev;
        const next: UserProfile = { ...prev, coachPermissions: perms };
        saveCachedProfile(uid, next);
        return next;
      });
    },
    [firebaseUser]
  );

  const claimMyCoachUsername = useCallback(
    async (
      username: string,
      extras?: {
        coachName?: string;
        gymName?: string;
        governorateId?: string;
        governorateAr?: string;
        governorateEn?: string;
        coachSpecialty?: string;
        coachExperience?: string;
        coachBio?: string;
      }
    ): Promise<string> => {
      if (!firebaseUser?.emailVerified) {
        throw new Error('Not authenticated');
      }
      const uid = firebaseUser.uid;
      const cleanCoachName =
        (extras?.coachName ?? profile?.displayName ?? firebaseUser.displayName ?? '').trim() || 'Coach';
      const claimed = await claimCoachUsername({
        uid,
        role: isAdmin ? 'gym_admin' : 'coach',
        username,
        coachName: cleanCoachName,
        previousUsername: profile?.coachUsername,
        coachCode: coachProfileCode?.coachCode,
        gymName: extras?.gymName ?? coachProfileCode?.gymName,
        governorateId: extras?.governorateId,
        governorateAr: extras?.governorateAr,
        governorateEn: extras?.governorateEn,
        coachSpecialty: extras?.coachSpecialty,
        coachExperience: extras?.coachExperience,
        coachBio: extras?.coachBio,
      });
      setProfile((prev) => {
        if (!prev) return prev;
        const next: UserProfile = {
          ...prev,
          role: isAdmin ? 'gym_admin' : 'coach',
          roleSelected: true,
          coachUsername: claimed,
          displayName: cleanCoachName,
        };
        saveCachedProfile(uid, next);
        return next;
      });
      return claimed;
    },
    [firebaseUser, profile?.displayName, profile?.coachUsername, isAdmin, coachProfileCode]
  );

  const completeRoleOnboarding = useCallback(
    async (
      role: 'athlete' | 'coach',
      displayName?: string,
      nextPerms?: CoachPermissions,
      coachUsername?: string
    ) => {
      if (!firebaseUser?.emailVerified) return;
      const uid = firebaseUser.uid;
      const cleanName = (displayName ?? '').trim();

      let claimedUsername: string | undefined;
      if (role === 'coach') {
        const cleanUname = normalizeCoachUsername(coachUsername || profile?.coachUsername || '');
        if (!isValidCoachUsernameFormat(cleanUname)) {
          throw new Error('INVALID_COACH_USERNAME');
        }
        claimedUsername = await claimCoachUsername({
          uid,
          role: 'coach',
          username: cleanUname,
          coachName: cleanName || profile?.displayName || firebaseUser.displayName || 'Coach',
          previousUsername: profile?.coachUsername,
          coachCode: coachProfileCode?.coachCode,
          gymName: coachProfileCode?.gymName,
          coachPermissions: nextPerms,
        });
      } else {
        await updateUserProfileSettings(uid, {
          role: 'athlete',
          roleSelected: true,
          coachUsername: '',
          ...(cleanName ? { displayName: cleanName } : {}),
        });
      }

      safeSetLocal(`apex_role_selected_${uid}`, '1');
      initialRoleRoutedUidRef.current = uid;
      setProfile((prev) => {
        if (!prev) return prev;
        const next: UserProfile = {
          ...prev,
          role,
          roleSelected: true,
          ...(cleanName ? { displayName: cleanName } : {}),
          ...(role === 'coach'
            ? {
                ...(claimedUsername ? { coachUsername: claimedUsername } : {}),
                ...(nextPerms ? { coachPermissions: nextPerms } : {}),
              }
            : { coachUsername: '' }),
        };
        saveCachedProfile(uid, next);
        return next;
      });
      commitNavigation(
        {
          section: role === 'coach' ? 'coach' : 'dashboard',
          exerciseId: null,
          historySessionId: null,
          chatAthleteUid: null,
        },
        { replace: true }
      );
    },
    [firebaseUser, profile?.displayName, profile?.coachUsername, coachProfileCode, commitNavigation]
  );

  const switchRole = useCallback(
    async (role: 'athlete' | 'coach', coachUsername?: string) => {
      if (!firebaseUser?.emailVerified) return;
      const uid = firebaseUser.uid;
      let claimedUsername: string | undefined = profile?.coachUsername;

      if (role === 'coach') {
        const candidate = normalizeCoachUsername(coachUsername || profile?.coachUsername || '');
        if (!isAdmin && !isValidCoachUsernameFormat(candidate)) {
          throw new Error('INVALID_COACH_USERNAME');
        }
        if (candidate && (coachUsername || (!isAdmin && candidate) || isAdmin)) {
          if (isValidCoachUsernameFormat(candidate)) {
            claimedUsername = await claimCoachUsername({
              uid,
              role: isAdmin ? 'gym_admin' : 'coach',
              username: candidate,
              coachName: profile?.displayName || firebaseUser.displayName || 'Coach',
              previousUsername: profile?.coachUsername,
              coachCode: coachProfileCode?.coachCode,
              gymName: coachProfileCode?.gymName,
              coachPermissions: profile?.coachPermissions,
            });
          } else {
            await updateUserProfileSettings(uid, { role: isAdmin ? 'gym_admin' : 'coach', roleSelected: true });
          }
        } else {
          await updateUserProfileSettings(uid, { role: isAdmin ? 'gym_admin' : 'coach', roleSelected: true });
        }
      } else {
        if (profile?.coachUsername && !isAdmin) {
          await deactivateCoachUsername(uid, profile.coachUsername);
        }
        await updateUserProfileSettings(uid, {
          role: 'athlete',
          roleSelected: true,
          ...(!isAdmin ? { coachUsername: '' } : {}),
        });
      }

      safeSetLocal(`apex_role_selected_${uid}`, '1');
      initialRoleRoutedUidRef.current = uid;
      setProfile((prev) => {
        if (!prev) return prev;
        const next: UserProfile = {
          ...prev,
          role: role === 'coach' ? (isAdmin ? 'gym_admin' : 'coach') : 'athlete',
          roleSelected: true,
          ...(role === 'coach'
            ? claimedUsername
              ? { coachUsername: claimedUsername }
              : {}
            : !isAdmin
              ? { coachUsername: '' }
              : {}),
        };
        saveCachedProfile(uid, next);
        return next;
      });
      commitNavigation(
        {
          section: role === 'coach' ? 'coach' : 'dashboard',
          exerciseId: null,
          historySessionId: null,
          chatAthleteUid: null,
        },
        { replace: true }
      );
    },
    [
      firebaseUser,
      profile?.displayName,
      profile?.coachUsername,
      profile?.coachPermissions,
      isAdmin,
      coachProfileCode,
      commitNavigation,
    ]
  );

  const dismissCoachCourseNotice = useCallback(() => {
    setLatestCoachCourseNotice(null);
    if (firebaseUser?.uid) {
      safeRemoveLocal(`apex_course_notice_${firebaseUser.uid}`);
    }
  }, [firebaseUser?.uid]);

  const value: AppContextValue = {
    firebaseUser,
    isLocalDeviceMode,
    authReady,
    dataLoading,
    profile,
    userRole,
    isCoach,
    isAdmin,
    isBanned,
    coachPlatformActive,
    coachPermissions,
    updateCoachPermissions,
    needsRoleOnboarding,
    completeRoleOnboarding,
    switchRole,
    claimMyCoachUsername,
    latestCoachCourseNotice,
    dismissCoachCourseNotice,
    language,
    theme,
    unit,
    t,
    activeSection,
    homeSection,
    canGoBack,
    setActiveSection,
    goBack,
    registerBackHandler,
    selectedExerciseId,
    openExerciseDetail,
    clearSelectedExercise,
    previewExerciseId,
    openExercisePreview,
    closeExercisePreview,
    selectedHistorySessionId,
    openHistorySession,
    clearSelectedHistorySession,
    selectedChatAthleteUid,
    openCoachChat,
    clearSelectedChatAthlete,
    requestedCoachTab,
    clearRequestedCoachTab,
    pendingJoinCode,
    clearPendingJoinCode,
    activeOrg,
    allExercises,
    customExercises,
    exerciseNotes,
    workouts,
    programs,
    activeProgram,
    activeSession,
    setActiveSessionLocal,
    sessions,
    personalRecords,
    goals,
    measurements,
    macros,
    reminders,
    coachGroups,
    coachRoster,
    coachTeamMembers,
    athleteCoachLink,
    coachAssignments,
    coachMessages,
    coachProfileCode,
    gymStore,
    gymSubscriptions,
    athleteGymSubscriptions,
    supportedGyms,
    supportedGymContacts,
    coachDirectory,
    athleteJoinRequests,
    coachJoinRequests,
    toasts,
    showToast,
    setLanguage,
    setTheme,
    setUnit,
    toggleFavoriteExercise,
    startWorkoutFromTemplate,
    startBlankWorkout,
    refreshAuthUser,
    enterLocalDeviceMode,
    signOutUser,
    deleteCurrentAccount,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
