import React, { useEffect, useState } from 'react';
import { sendPasswordResetEmail } from 'firebase/auth';
import {
  AlertTriangle,
  AtSign,
  BellPlus,
  Check,
  Copy,
  Dumbbell,
  Globe,
  KeyRound,
  Link2,
  LogOut,
  Moon,
  QrCode,
  ShieldCheck,
  Sun,
  Trash2,
  Unlink,
  Users,
  X,
} from 'lucide-react';
import { QrScannerModal } from '../common/QrScannerModal';
import { useApp } from '../../context/AppContext';
import { DIFFICULTY_LABELS, GOAL_LABELS, SPLIT_LABELS, tLabel } from '../../i18n/translations';
import { auth } from '../../lib/firebase';
import {
  checkCoachUsernameAvailability,
  claimCoachInviteCode,
  createReminder,
  generateSafeId,
  isValidCoachUsernameFormat,
  normalizeCoachUsername,
  unlinkCoachAccount,
  updateUserProfileSettings,
} from '../../services/firestoreService';
import {
  AgeGroup,
  CoachPermissions,
  DifficultyLevel,
  NotificationSettings,
  SplitType,
  TrainingGoal,
} from '../../types/ironlog';
import { getLocalDateKey, toDisplayWeight, toStorageKg } from '../../utils/calculations';
import { formatAppError } from '../../utils/errorMessages';
import { parseNormalizedNumber, sanitizeNumericText } from '../../utils/numbers';
import { CoachPermissionsPanel } from '../coach/CoachPermissionsPanel';
import { OfflineAppCard } from '../common/PWAStatusControls';
import { LegalModal, LegalTab } from '../common/LegalModal';

const DEFAULT_NOTIFICATIONS: NotificationSettings = {
  scheduledWorkout: true,
  programSchedule: true,
  personalRecord: true,
  workoutCompletion: true,
  coachFeedback: true,
  programChange: true,
  goalMilestone: true,
  missedWorkout: true,
  teamAnnouncement: true,
  checkinReminder: true,
};

export const ProfileSettingsView: React.FC = () => {
  const {
    firebaseUser,
    isLocalDeviceMode,
    profile,
    userRole,
    isCoach,
    isAdmin,
    coachPlatformActive,
    coachPermissions,
    updateCoachPermissions,
    switchRole,
    claimMyCoachUsername,
    athleteCoachLink,
    pendingJoinCode,
    clearPendingJoinCode,
    language,
    theme,
    unit,
    t,
    workouts,
    setLanguage,
    setTheme,
    setUnit,
    signOutUser,
    deleteCurrentAccount,
    registerBackHandler,
    showToast,
  } = useApp();

  const [displayName, setDisplayName] = useState(profile?.displayName || '');
  const [coachUsernameDraft, setCoachUsernameDraft] = useState(profile?.coachUsername || '');
  const [savingCoachUsername, setSavingCoachUsername] = useState(false);
  const [editingCoachUsername, setEditingCoachUsername] = useState(false);
  const [roleSwitchTarget, setRoleSwitchTarget] = useState<'athlete' | 'coach' | null>(null);
  const [switchCoachUsername, setSwitchCoachUsername] = useState(profile?.coachUsername || '');
  const [switchUsernameStatus, setSwitchUsernameStatus] = useState<
    'idle' | 'invalid' | 'checking' | 'available' | 'taken'
  >(profile?.coachUsername ? 'available' : 'idle');
  const [switchingRole, setSwitchingRole] = useState(false);
  const [legalTab, setLegalTab] = useState<LegalTab | null>(null);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [heightCm, setHeightCm] = useState(profile?.heightCm ? String(profile.heightCm) : '');
  const [weightInput, setWeightInput] = useState(
    profile?.weightKg ? String(toDisplayWeight(profile.weightKg, unit)) : ''
  );
  const [experienceLevel, setExperienceLevel] = useState<DifficultyLevel>(
    profile?.experienceLevel || 'intermediate'
  );
  const [trainingAgeMonths, setTrainingAgeMonths] = useState(
    profile?.trainingAgeMonths !== undefined ? String(profile.trainingAgeMonths) : ''
  );
  const [weeklyFrequency, setWeeklyFrequency] = useState(
    profile?.weeklyFrequency ? String(profile.weeklyFrequency) : '4'
  );
  const [trainingGoal, setTrainingGoal] = useState<TrainingGoal>(
    profile?.trainingGoal || 'hypertrophy'
  );
  const [preferredSplit, setPreferredSplit] = useState<SplitType>(
    profile?.preferredSplit || 'push_pull_legs'
  );
  const [ageGroup, setAgeGroup] = useState<AgeGroup>(profile?.ageGroup || 'adult');
  const [personalNotes, setPersonalNotes] = useState(profile?.personalNotes || '');
  const [notifSettings, setNotifSettings] = useState<NotificationSettings>({
    ...DEFAULT_NOTIFICATIONS,
    ...(profile?.notificationSettings || {}),
  });
  const [saving, setSaving] = useState(false);
  const [savingPerms, setSavingPerms] = useState(false);

  // Coach Invite Code Claiming & Disconnect
  const [inviteCode, setInviteCode] = useState(() => pendingJoinCode || '');
  const [claimingCode, setClaimingCode] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [confirmUnlink, setConfirmUnlink] = useState(false);
  const [unlinking, setUnlinking] = useState(false);

  useEffect(() => {
    if (pendingJoinCode && !inviteCode) {
      setInviteCode(pendingJoinCode);
    }
  }, [pendingJoinCode]);

  useEffect(() => {
    if (roleSwitchTarget !== 'coach') return;
    const clean = normalizeCoachUsername(switchCoachUsername);
    if (!clean) {
      setSwitchUsernameStatus('idle');
      return;
    }
    if (!isValidCoachUsernameFormat(clean)) {
      setSwitchUsernameStatus('invalid');
      return;
    }
    let cancelled = false;
    setSwitchUsernameStatus('checking');
    const timer = window.setTimeout(() => {
      void checkCoachUsernameAvailability(clean, firebaseUser?.uid).then((ok) => {
        if (!cancelled) {
          setSwitchUsernameStatus(ok ? 'available' : 'taken');
        }
      });
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [switchCoachUsername, roleSwitchTarget, firebaseUser?.uid]);

  const cleanSwitchCoachUsername = normalizeCoachUsername(switchCoachUsername);
  const canConfirmSwitchToCoach =
    isValidCoachUsernameFormat(cleanSwitchCoachUsername) && switchUsernameStatus === 'available';

  const handleSwitchToAthlete = async () => {
    if (switchingRole || userRole === 'athlete' || isAdmin) return;
    setRoleSwitchTarget(null);
    setSwitchingRole(true);
    try {
      await switchRole('athlete');
      showToast(
        language === 'ar'
          ? 'تم التبديل إلى واجهة المتدرّب بنجاح.'
          : 'Switched to Trainee workspace.',
        'success'
      );
    } catch (err) {
      showToast(formatAppError(err, language, t.common.errorGeneric), 'error');
    } finally {
      setSwitchingRole(false);
    }
  };

  const handleConfirmSwitchToCoach = async (e: React.FormEvent) => {
    e.preventDefault();
    if (switchingRole || isAdmin) return;
    const clean = normalizeCoachUsername(switchCoachUsername);
    if (!isValidCoachUsernameFormat(clean)) {
      showToast(
        language === 'ar'
          ? 'اختر اسم مستخدم صحيح للكابتن (حروف إنجليزية صغيرة وأرقام و _ من 3 إلى 30 حرفاً).'
          : 'Enter a valid coach @username (3-30 lowercase letters, numbers, or _).',
        'error'
      );
      return;
    }
    setSwitchingRole(true);
    try {
      const available = await checkCoachUsernameAvailability(clean, firebaseUser?.uid);
      if (!available) {
        setSwitchUsernameStatus('taken');
        showToast(
          language === 'ar' ? 'اسم المستخدم هذا محجوز لمدرب آخر.' : 'Username is already taken.',
          'error'
        );
        return;
      }
      await switchRole('coach', clean);
      setRoleSwitchTarget(null);
      showToast(
        language === 'ar'
          ? 'تم التبديل إلى بوابة الكابتن بنجاح.'
          : 'Switched to Coach Portal.',
        'success'
      );
    } catch (err) {
      const msg = (err as Error)?.message || '';
      if (msg === 'USERNAME_TAKEN') {
        setSwitchUsernameStatus('taken');
        showToast(
          language === 'ar' ? 'اسم المستخدم هذا محجوز لمدرب آخر.' : 'Username is already taken.',
          'error'
        );
      } else if (msg === 'INVALID_COACH_USERNAME') {
        showToast(
          language === 'ar' ? 'صيغة اسم المستخدم غير صالحة.' : 'Invalid username format.',
          'error'
        );
      } else {
        showToast(formatAppError(err, language, t.common.errorGeneric), 'error');
      }
    } finally {
      setSwitchingRole(false);
    }
  };

  useEffect(() => {
    if (!deleteModalOpen) return;
    const unreg = registerBackHandler(() => {
      if (!deletingAccount) setDeleteModalOpen(false);
    });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !deletingAccount) setDeleteModalOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      unreg();
      window.removeEventListener('keydown', onKey);
    };
  }, [deleteModalOpen, deletingAccount, registerBackHandler]);

  const hasPasswordProvider =
    !isLocalDeviceMode &&
    Boolean(firebaseUser?.providerData?.some((p) => p.providerId === 'password'));

  const canConfirmDelete = hasPasswordProvider
    ? deletePassword.trim().length > 0
    : deleteConfirmText.trim().toUpperCase() === 'DELETE' || deleteConfirmText.trim() === 'حذف';

  const openDeleteModal = () => {
    setDeletePassword('');
    setDeleteConfirmText('');
    setDeleteError(null);
    setDeleteModalOpen(true);
  };

  const handleConfirmDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canConfirmDelete || deletingAccount) return;
    setDeleteError(null);
    setDeletingAccount(true);
    try {
      await deleteCurrentAccount(hasPasswordProvider ? deletePassword : undefined);
      setDeleteModalOpen(false);
      showToast(
        language === 'ar' ? 'تم حذف الحساب وجميع بياناته نهائياً.' : 'Account and all data permanently deleted.',
        'success'
      );
    } catch (err) {
      setDeleteError(
        formatAppError(
          err,
          language,
          language === 'ar'
            ? 'تعذّر حذف الحساب. تحقّق من بياناتك وأعد المحاولة.'
            : 'Failed to delete account. Please verify your details and try again.'
        )
      );
    } finally {
      setDeletingAccount(false);
    }
  };

  // Scheduled workout reminder state
  const [remWorkoutTitle, setRemWorkoutTitle] = useState('');
  const [remDateTime, setRemDateTime] = useState(() => {
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const hh = String(tomorrow.getHours()).padStart(2, '0');
    return `${getLocalDateKey(tomorrow)}T${hh}:00`;
  });
  const [addingReminder, setAddingReminder] = useState(false);

  useEffect(() => {
    if (!profile) return;
    setDisplayName(profile.displayName || '');
    setHeightCm(profile.heightCm ? String(profile.heightCm) : '');
    setWeightInput(profile.weightKg ? String(toDisplayWeight(profile.weightKg, profile.unit)) : '');
    setExperienceLevel(profile.experienceLevel || 'intermediate');
    setTrainingAgeMonths(
      profile.trainingAgeMonths !== undefined ? String(profile.trainingAgeMonths) : ''
    );
    setWeeklyFrequency(profile.weeklyFrequency ? String(profile.weeklyFrequency) : '4');
    setTrainingGoal(profile.trainingGoal || 'hypertrophy');
    setPreferredSplit(profile.preferredSplit || 'push_pull_legs');
    setAgeGroup(profile.ageGroup || 'adult');
    setPersonalNotes(profile.personalNotes || '');
    setNotifSettings({
      ...DEFAULT_NOTIFICATIONS,
      ...(profile.notificationSettings || {}),
    });
  }, [profile]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    setSaving(true);
    try {
      const parsedHeight = parseNormalizedNumber(heightCm);
      const parsedWeight = parseNormalizedNumber(weightInput);
      const parsedTrainingAge = parseNormalizedNumber(trainingAgeMonths);
      const parsedWeeklyFreq = parseNormalizedNumber(weeklyFrequency);
      await updateUserProfileSettings(firebaseUser.uid, {
        displayName: displayName.trim() || (language === 'ar' ? 'رياضي' : 'Athlete'),
        ageGroup,
        heightCm: parsedHeight !== null ? parsedHeight : undefined,
        weightKg: parsedWeight !== null ? toStorageKg(parsedWeight, unit) : undefined,
        experienceLevel,
        trainingAgeMonths: parsedTrainingAge !== null ? parsedTrainingAge : undefined,
        weeklyFrequency: parsedWeeklyFreq !== null ? parsedWeeklyFreq : 4,
        trainingGoal,
        preferredSplit,
        personalNotes,
        notificationSettings: notifSettings,
      });
      showToast(t.common.savedSuccess);
    } catch {
      showToast(t.common.errorGeneric, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handlePermissionChange = async (next: CoachPermissions) => {
    setSavingPerms(true);
    try {
      await updateCoachPermissions(next);
      showToast(t.common.savedSuccess);
    } catch {
      showToast(t.common.errorGeneric, 'error');
    } finally {
      setSavingPerms(false);
    }
  };

  const handleClaimCoachCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !inviteCode.trim()) return;
    setClaimingCode(true);
    try {
      await claimCoachInviteCode(
        firebaseUser.uid,
        profile?.displayName || firebaseUser.displayName || (language === 'ar' ? 'رياضي' : 'Athlete'),
        inviteCode
      );
      setInviteCode('');
      clearPendingJoinCode();
      showToast(t.common.savedSuccess);
    } catch (err) {
      showToast(formatAppError(err, language, t.common.errorGeneric), 'error');
    } finally {
      setClaimingCode(false);
    }
  };

  const handleUnlinkCoach = async () => {
    if (!firebaseUser) return;
    setUnlinking(true);
    try {
      await unlinkCoachAccount(firebaseUser.uid, athleteCoachLink?.id);
      setConfirmUnlink(false);
      showToast(t.common.savedSuccess);
    } catch (err) {
      showToast(formatAppError(err, language, t.common.errorGeneric), 'error');
    } finally {
      setUnlinking(false);
    }
  };

  const handleCopyUid = () => {
    if (!firebaseUser?.uid) return;
    try {
      navigator.clipboard?.writeText(firebaseUser.uid);
      showToast(t.common.savedSuccess);
    } catch {
      // ignore
    }
  };

  const handlePasswordReset = async () => {
    if (!firebaseUser?.email) return;
    try {
      await sendPasswordResetEmail(auth, firebaseUser.email);
      showToast(t.auth.resetSent);
    } catch {
      showToast(t.common.errorGeneric, 'error');
    }
  };

  const handleAddScheduledReminder = async () => {
    if (!firebaseUser) return;
    const focus = remWorkoutTitle.trim() || (language === 'ar' ? 'جلسة مقاومة' : 'Training Session');
    const formattedDate = remDateTime ? remDateTime.replace('T', ' ') : getLocalDateKey();
    setAddingReminder(true);
    try {
      await createReminder(firebaseUser.uid, {
        id: generateSafeId('schedrem'),
        type: 'scheduled_workout',
        titleEn: `Scheduled: ${focus}`.slice(0, 120),
        titleAr: `تذكير تمرين: ${focus}`.slice(0, 120),
        messageEn: `Planned for ${formattedDate}`.slice(0, 300),
        messageAr: `موعد التمرين المجدول: ${formattedDate}`.slice(0, 300),
        read: false,
      });
      setRemWorkoutTitle('');
      showToast(t.profile.reminderCreated);
    } catch {
      showToast(t.common.errorGeneric, 'error');
    } finally {
      setAddingReminder(false);
    }
  };

  const [notifPermission, setNotifPermission] = useState<string>(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );

  const handleRequestBrowserNotifications = async () => {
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
            ? 'الإشعارات محظورة من المتصفح، يمكنك السماح بها من إعدادات الموقع.'
            : 'Notifications are blocked in your browser site settings.',
          'info'
        );
      }
    } catch {
      // Ignore unsupported browser environment
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{t.profile.title}</h1>
        <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-1">{t.profile.subtitle}</p>
      </div>

      {/* Quick App Preferences */}
      <section className="bg-white dark:bg-[#17171A] border border-neutral-200/80 dark:border-white/[0.07] rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.03)] dark:shadow-none p-5 space-y-4">
        <h2 className="text-base font-semibold">{t.profile.preferences}</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {/* Language */}
          <div className="space-y-1.5">
            <label className="text-xs text-neutral-500 flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5" />
              {t.profile.language}
            </label>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-neutral-100 dark:bg-[#0F0F11]">
              <button
                type="button"
                onClick={() => setLanguage('en')}
                className={`py-2 rounded-lg text-xs font-medium cursor-pointer ${
                  language === 'en'
                    ? 'bg-white dark:bg-[#202024] shadow-sm'
                    : 'text-neutral-500'
                }`}
              >
                English
              </button>
              <button
                type="button"
                onClick={() => setLanguage('ar')}
                className={`py-2 rounded-lg text-xs font-medium cursor-pointer ${
                  language === 'ar'
                    ? 'bg-white dark:bg-[#202024] shadow-sm'
                    : 'text-neutral-500'
                }`}
              >
                العربية
              </button>
            </div>
          </div>

          {/* Theme */}
          <div className="space-y-1.5">
            <label className="text-xs text-neutral-500">{t.profile.theme}</label>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-neutral-100 dark:bg-[#0F0F11]">
              <button
                type="button"
                onClick={() => setTheme('dark')}
                className={`py-2 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                  theme === 'dark'
                    ? 'bg-white dark:bg-[#202024] shadow-sm'
                    : 'text-neutral-500'
                }`}
              >
                <Moon className="w-3.5 h-3.5" />
                {t.profile.darkMode}
              </button>
              <button
                type="button"
                onClick={() => setTheme('light')}
                className={`py-2 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                  theme === 'light'
                    ? 'bg-white dark:bg-[#202024] shadow-sm'
                    : 'text-neutral-500'
                }`}
              >
                <Sun className="w-3.5 h-3.5" />
                {t.profile.lightMode}
              </button>
            </div>
          </div>

          {/* Unit */}
          <div className="space-y-1.5">
            <label className="text-xs text-neutral-500">{t.profile.unit}</label>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-neutral-100 dark:bg-[#0F0F11]">
              <button
                type="button"
                onClick={() => setUnit('kg')}
                className={`py-2 rounded-lg text-xs font-mono font-medium cursor-pointer ${
                  unit === 'kg'
                    ? 'bg-white dark:bg-[#202024] shadow-sm'
                    : 'text-neutral-500'
                }`}
              >
                {language === 'ar' ? 'كجم (KG)' : 'KG'}
              </button>
              <button
                type="button"
                onClick={() => setUnit('lb')}
                className={`py-2 rounded-lg text-xs font-mono font-medium cursor-pointer ${
                  unit === 'lb'
                    ? 'bg-white dark:bg-[#202024] shadow-sm'
                    : 'text-neutral-500'
                }`}
              >
                {language === 'ar' ? 'رطل (LB)' : 'LB'}
              </button>
            </div>
          </div>
        </div>

        {/* Account Mode Switcher (Trainee / Coach) */}
        {!isAdmin && (
          <div className="pt-3 border-t border-neutral-200 dark:border-neutral-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold">
                  {language === 'ar' ? 'نوع الحساب والواجهة' : 'Account Workspace Mode'}
                </h3>
                <p className="text-xs text-neutral-500 mt-0.5">
                  {language === 'ar'
                    ? 'بدّل بين واجهة المتدرّب وبوابة الكابتن في أي وقت — لكل دور واجهته المنفصلة بالكامل.'
                    : 'Switch between Trainee and Coach workspaces anytime — each role keeps a dedicated interface.'}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                disabled={switchingRole}
                aria-pressed={userRole === 'athlete'}
                onClick={() => void handleSwitchToAthlete()}
                className={`p-3.5 rounded-xl border text-start transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                  userRole === 'athlete' && roleSwitchTarget !== 'coach'
                    ? 'border-2 border-emerald-500 bg-emerald-500/10'
                    : 'border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0F0F11] hover:border-neutral-300 dark:hover:border-neutral-700'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                      userRole === 'athlete' && roleSwitchTarget !== 'coach'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-white dark:bg-[#17171A] border border-neutral-200 dark:border-neutral-800 text-emerald-500'
                    }`}
                  >
                    <Dumbbell className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold truncate">
                      {language === 'ar' ? 'لاعب / متدرّب' : 'Athlete / Trainee'}
                    </p>
                    <p className="text-[11px] text-neutral-500 truncate">
                      {language === 'ar' ? 'التمارين والكورسات والقياسات' : 'Workouts, courses & tracking'}
                    </p>
                  </div>
                </div>
                {userRole === 'athlete' && (
                  <span className="w-5 h-5 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0">
                    <Check className="w-3 h-3" />
                  </span>
                )}
              </button>

              <button
                type="button"
                disabled={switchingRole}
                aria-pressed={userRole === 'coach' || roleSwitchTarget === 'coach'}
                onClick={() => {
                  if (userRole === 'coach') {
                    setRoleSwitchTarget(null);
                    return;
                  }
                  setSwitchCoachUsername(profile?.coachUsername || '');
                  setRoleSwitchTarget((prev) => (prev === 'coach' ? null : 'coach'));
                }}
                className={`p-3.5 rounded-xl border text-start transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                  userRole === 'coach' || roleSwitchTarget === 'coach'
                    ? 'border-2 border-amber-500 bg-amber-500/10'
                    : 'border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0F0F11] hover:border-neutral-300 dark:hover:border-neutral-700'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                      userRole === 'coach' || roleSwitchTarget === 'coach'
                        ? 'bg-amber-600 text-white'
                        : 'bg-white dark:bg-[#17171A] border border-neutral-200 dark:border-neutral-800 text-amber-500'
                    }`}
                  >
                    <Users className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold truncate">
                      {language === 'ar' ? 'مدرب / كابتن' : 'Coach / Trainer'}
                    </p>
                    <p className="text-[11px] text-neutral-500 truncate">
                      {language === 'ar' ? 'إدارة اللاعبين والكورسات والقاعة' : 'Athletes, courses & gym portal'}
                    </p>
                  </div>
                </div>
                {userRole === 'coach' && (
                  <span className="w-5 h-5 rounded-full bg-amber-600 text-white flex items-center justify-center shrink-0">
                    <Check className="w-3 h-3" />
                  </span>
                )}
              </button>
            </div>

            {roleSwitchTarget === 'coach' && userRole !== 'coach' && (
              <form
                onSubmit={handleConfirmSwitchToCoach}
                className="p-4 rounded-xl bg-amber-500/8 border border-amber-500/35 space-y-3"
              >
                <div className="space-y-1">
                  <label className="block text-xs font-bold text-amber-700 dark:text-amber-300">
                    {language === 'ar'
                      ? 'اسم المستخدم الخاص بالكابتن (@username) — إجباري *'
                      : 'Coach @username — Required *'}
                  </label>
                  <p className="text-[11px] text-neutral-600 dark:text-neutral-400">
                    {language === 'ar'
                      ? 'سيظهر هذا اليوزر للمتدربين للبحث عنك وإرسال طلبات الانضمام.'
                      : 'Athletes can search this @username to find you and send join requests.'}
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="relative flex-1">
                    <AtSign className="w-3.5 h-3.5 text-amber-500 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
                    <input
                      type="text"
                      required
                      dir="ltr"
                      disabled={switchingRole}
                      value={switchCoachUsername}
                      onChange={(e) => setSwitchCoachUsername(e.target.value)}
                      placeholder="coach_ali"
                      className="w-full min-h-[42px] ps-8 pe-3 rounded-xl bg-white dark:bg-[#17171A] border border-neutral-200 dark:border-neutral-800 font-mono text-xs focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      disabled={switchingRole || !canConfirmSwitchToCoach}
                      className="min-h-[42px] px-4 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      {switchingRole
                        ? t.common.loading
                        : language === 'ar'
                          ? 'تفعيل واجهة المدرب'
                          : 'Switch to Coach Portal'}
                    </button>
                    <button
                      type="button"
                      disabled={switchingRole}
                      onClick={() => setRoleSwitchTarget(null)}
                      className="min-h-[42px] px-3 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs font-medium cursor-pointer"
                    >
                      {t.common.cancel}
                    </button>
                  </div>
                </div>
                <p className="text-[11px] font-medium">
                  {switchUsernameStatus === 'idle' && (
                    <span className="text-neutral-500">
                      {language === 'ar'
                        ? 'حروف إنجليزية صغيرة وأرقام و _ فقط (3 إلى 30 حرفاً).'
                        : 'Lowercase letters, numbers, or _ only (3-30 chars).'}
                    </span>
                  )}
                  {switchUsernameStatus === 'invalid' && (
                    <span className="text-rose-500">
                      {language === 'ar'
                        ? 'استخدم 3 إلى 30 حرفاً (a-z, 0-9, _) بدون مسافات.'
                        : 'Use 3–30 chars (a-z, 0-9, _) with no spaces.'}
                    </span>
                  )}
                  {switchUsernameStatus === 'checking' && (
                    <span className="text-neutral-500">
                      {language === 'ar' ? 'جاري التحقق من التوفر...' : 'Checking availability...'}
                    </span>
                  )}
                  {switchUsernameStatus === 'available' && (
                    <span className="text-emerald-600 dark:text-emerald-400">
                      {language === 'ar'
                        ? `متاح: @${cleanSwitchCoachUsername}`
                        : `Available: @${cleanSwitchCoachUsername}`}
                    </span>
                  )}
                  {switchUsernameStatus === 'taken' && (
                    <span className="text-rose-500">
                      {language === 'ar' ? 'محجوز لمدرب آخر — جرّب يوزر غيره.' : 'Already taken — try another.'}
                    </span>
                  )}
                </p>
              </form>
            )}
          </div>
        )}

        {/* Coach-Only @username, Permissions & Read-Only Platform Subscription Status */}
        {isCoach && (
          <div className="pt-3 border-t border-neutral-200 dark:border-neutral-800 space-y-3">
            <div className="p-3 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <AtSign className="w-3.5 h-3.5 text-amber-500" />
                  <span className="text-neutral-500">
                    {language === 'ar' ? 'يوزر الكابتن:' : 'Coach @username:'}
                  </span>
                  <span className="font-mono font-bold text-amber-600 dark:text-amber-400">
                    {profile?.coachUsername ? `@${profile.coachUsername}` : language === 'ar' ? 'غير محدد' : 'Not set'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setCoachUsernameDraft(profile?.coachUsername || '');
                    setEditingCoachUsername((v) => !v);
                  }}
                  className="text-xs font-semibold text-amber-600 dark:text-amber-400 cursor-pointer"
                >
                  {editingCoachUsername
                    ? t.common.cancel
                    : profile?.coachUsername
                      ? language === 'ar'
                        ? 'تعديل'
                        : 'Edit'
                      : language === 'ar'
                        ? 'تعيين الآن'
                        : 'Set Now'}
                </button>
              </div>
              {editingCoachUsername && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const clean = normalizeCoachUsername(coachUsernameDraft);
                    if (!isValidCoachUsernameFormat(clean)) {
                      showToast(
                        language === 'ar'
                          ? 'استخدم 3-30 حرفاً إنجليزياً صغيراً أو أرقاماً أو _.'
                          : 'Use 3-30 chars (a-z, 0-9, _).',
                        'error'
                      );
                      return;
                    }
                    setSavingCoachUsername(true);
                    try {
                      await claimMyCoachUsername(clean);
                      setEditingCoachUsername(false);
                      showToast(t.common.savedSuccess);
                    } catch (err) {
                      const msg = (err as Error)?.message || '';
                      showToast(
                        msg === 'USERNAME_TAKEN'
                          ? language === 'ar'
                            ? 'اليوزر محجوز لمدرب آخر.'
                            : 'Username already taken.'
                          : formatAppError(err, language, t.common.errorGeneric),
                        'error'
                      );
                    } finally {
                      setSavingCoachUsername(false);
                    }
                  }}
                  className="flex flex-col sm:flex-row gap-2"
                >
                  <input
                    type="text"
                    required
                    dir="ltr"
                    value={coachUsernameDraft}
                    onChange={(e) => setCoachUsernameDraft(e.target.value)}
                    placeholder="coach_username"
                    className="flex-1 min-h-[40px] px-3 rounded-xl bg-white dark:bg-[#17171A] border border-neutral-200 dark:border-neutral-800 font-mono text-xs"
                  />
                  <button
                    type="submit"
                    disabled={savingCoachUsername}
                    className="min-h-[40px] px-4 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold cursor-pointer"
                  >
                    {savingCoachUsername ? t.common.loading : t.common.save}
                  </button>
                </form>
              )}
            </div>

            {!isAdmin && (
              <div
                className={`p-3.5 rounded-xl border text-xs space-y-1 ${
                  coachPlatformActive
                    ? 'bg-emerald-500/8 border-emerald-500/30 text-emerald-800 dark:text-emerald-200'
                    : 'bg-rose-500/10 border-rose-500/35 text-rose-800 dark:text-rose-200'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
                  <span>
                    {language === 'ar' ? 'حالة اشتراك المدرب في المنصة' : 'Coach Platform Subscription'}
                  </span>
                  <span>
                    {coachPlatformActive
                      ? language === 'ar'
                        ? 'فعّال'
                        : 'Active'
                      : language === 'ar'
                        ? 'منتهي / موقوف'
                        : 'Expired / Suspended'}
                  </span>
                </div>
                {(profile?.coachSubscriptionPlan || profile?.coachSubscriptionEndsAt) && (
                  <p className="text-[11px] font-mono opacity-85">
                    {profile?.coachSubscriptionPlan ? `${profile.coachSubscriptionPlan} · ` : ''}
                    {profile?.coachSubscriptionEndsAt
                      ? `${language === 'ar' ? 'ينتهي:' : 'Ends:'} ${profile.coachSubscriptionEndsAt}`
                      : ''}
                  </p>
                )}
                <p className="text-[11px] opacity-80">
                  {language === 'ar'
                    ? 'تجديد اشتراك المدرب يتم يدوياً عبر إدارة التطبيق فقط.'
                    : 'Coach subscription renewals are handled manually by platform management only.'}
                </p>
              </div>
            )}

            <CoachPermissionsPanel
              value={coachPermissions}
              onChange={(next) => void handlePermissionChange(next)}
              saving={savingPerms}
            />
          </div>
        )}
      </section>

      {/* Install & Offline Mode Card */}
      <OfflineAppCard />

      {/* Coach Connection Card (Athletes only) */}
      {(!isCoach || isAdmin) && (
      <section className="bg-white dark:bg-[#17171A] border border-neutral-200/80 dark:border-white/[0.07] rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.03)] dark:shadow-none p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold flex items-center gap-2">
            <Link2 className="w-4 h-4 text-emerald-500" />
            {t.apex.coachInviteTitle}
          </h2>
          {firebaseUser?.uid && (
            <button
              type="button"
              onClick={handleCopyUid}
              className="min-h-[34px] px-3 rounded-lg bg-neutral-100 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-[11px] font-mono inline-flex items-center gap-1.5 cursor-pointer"
              title={t.apex.athleteIdLabel}
            >
              <span className="text-neutral-500 font-sans">{t.apex.athleteIdLabel}:</span>
              <span className="truncate max-w-[110px]">{firebaseUser.uid}</span>
              <Copy className="w-3 h-3 text-emerald-500 shrink-0" />
            </button>
          )}
        </div>

        {athleteCoachLink ? (
          <div className="space-y-3">
            <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  {t.apex.linkedCoachLabel}
                </p>
                <p className="text-sm font-semibold text-emerald-700 dark:text-emerald-300">
                  {athleteCoachLink.coachName}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-mono text-emerald-600 dark:text-emerald-400">
                  {athleteCoachLink.inviteCode}
                </span>
                {!confirmUnlink && (
                  <button
                    type="button"
                    onClick={() => setConfirmUnlink(true)}
                    className="min-h-[36px] px-3 rounded-lg border border-red-500/30 text-red-500 hover:bg-red-500/10 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Unlink className="w-3.5 h-3.5" />
                    {t.apex.unlinkCoachBtn}
                  </button>
                )}
              </div>
            </div>

            {confirmUnlink && (
              <div className="p-3.5 rounded-xl bg-red-500/8 border border-red-500/30 space-y-2.5">
                <p className="text-xs text-red-700 dark:text-red-300 leading-relaxed">
                  {t.apex.unlinkConfirmPrompt}
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={unlinking}
                    onClick={handleUnlinkCoach}
                    className="min-h-[36px] px-3.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold cursor-pointer"
                  >
                    {unlinking ? t.common.loading : t.apex.confirmDisconnect}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmUnlink(false)}
                    className="min-h-[36px] px-3 rounded-lg border border-neutral-200 dark:border-neutral-700 text-xs cursor-pointer"
                  >
                    {t.common.cancel}
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {isLocalDeviceMode && (
              <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/35 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
                <p className="text-amber-700 dark:text-amber-300">
                  {language === 'ar'
                    ? 'أنت غير متصل بالإنترنت، سجل الدخول للاتصال بمدربك.'
                    : 'You are offline. Sign in to connect.'}
                </p>
                <button
                  type="button"
                  onClick={signOutUser}
                  className="min-h-[36px] px-3.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-semibold shrink-0 cursor-pointer"
                >
                  {language === 'ar' ? 'تسجيل الدخول' : 'Sign In'}
                </button>
              </div>
            )}
            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
              >
                <QrCode className="w-4 h-4" />
                {language === 'ar' ? 'امسح باركود الكابتن' : 'Scan Coach QR'}
              </button>
              <form onSubmit={handleClaimCoachCode} className="flex flex-1 flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value)}
                  placeholder={t.apex.coachInvitePlaceholder}
                  className="flex-1 min-h-[42px] px-3.5 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 font-mono text-sm uppercase"
                />
                <button
                  type="submit"
                  disabled={claimingCode || !inviteCode.trim()}
                  className="min-h-[42px] px-5 rounded-xl border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 disabled:opacity-50 text-xs font-semibold cursor-pointer shrink-0"
                >
                  {claimingCode ? t.common.loading : t.apex.joinCoachBtn}
                </button>
              </form>
            </div>
          </div>
        )}
      </section>
      )}

      {/* Profile & Notifications Form */}
      <form onSubmit={handleSave} className="space-y-6">
        <section className="bg-white dark:bg-[#17171A] border border-neutral-200/80 dark:border-white/[0.07] rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.03)] dark:shadow-none p-5 space-y-4">
          <h2 className="text-base font-semibold">{t.profile.personalInfo}</h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs text-neutral-500 mb-1">{t.profile.displayName}</label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs text-neutral-500 mb-1">{t.profile.height}</label>
              <input
                type="text"
                inputMode="decimal"
                dir="ltr"
                value={heightCm}
                onChange={(e) => setHeightCm(sanitizeNumericText(e.target.value, true))}
                className="w-full min-h-[42px] px-3 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 font-mono text-sm tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs text-neutral-500 mb-1">
                {t.profile.weight} ({unit === 'lb' ? t.common.lb : t.common.kg})
              </label>
              <input
                type="text"
                inputMode="decimal"
                dir="ltr"
                value={weightInput}
                onChange={(e) => setWeightInput(sanitizeNumericText(e.target.value, true))}
                className="w-full min-h-[42px] px-3 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 font-mono text-sm tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs text-neutral-500 mb-1">{t.profile.experience}</label>
              <select
                value={experienceLevel}
                onChange={(e) => setExperienceLevel(e.target.value as DifficultyLevel)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-sm"
              >
                {(Object.keys(DIFFICULTY_LABELS) as DifficultyLevel[]).map((l) => (
                  <option key={l} value={l}>
                    {tLabel(DIFFICULTY_LABELS[l], language)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs text-neutral-500 mb-1">{t.profile.trainingAge}</label>
              <input
                type="text"
                inputMode="numeric"
                dir="ltr"
                value={trainingAgeMonths}
                onChange={(e) => setTrainingAgeMonths(sanitizeNumericText(e.target.value, false))}
                className="w-full min-h-[42px] px-3 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 font-mono text-sm tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs text-neutral-500 mb-1">{t.profile.weeklyFreq}</label>
              <select
                value={weeklyFrequency}
                onChange={(e) => setWeeklyFrequency(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 font-mono text-sm tabular-nums"
              >
                {[1, 2, 3, 4, 5, 6, 7].map((d) => (
                  <option key={d} value={String(d)}>
                    {d}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs text-neutral-500 mb-1">{t.profile.goal}</label>
              <select
                value={trainingGoal}
                onChange={(e) => setTrainingGoal(e.target.value as TrainingGoal)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-sm"
              >
                {(Object.keys(GOAL_LABELS) as TrainingGoal[]).map((g) => (
                  <option key={g} value={g}>
                    {tLabel(GOAL_LABELS[g], language)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs text-neutral-500 mb-1">{t.profile.preferredSplit}</label>
              <select
                value={preferredSplit}
                onChange={(e) => setPreferredSplit(e.target.value as SplitType)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-sm"
              >
                {(Object.keys(SPLIT_LABELS) as SplitType[]).map((s) => (
                  <option key={s} value={s}>
                    {tLabel(SPLIT_LABELS[s], language)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs text-neutral-500 mb-1 flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                {t.apex.ageGroupLabel}
              </label>
              <select
                value={ageGroup}
                onChange={(e) => setAgeGroup(e.target.value as AgeGroup)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-sm"
              >
                <option value="adult">{t.apex.ageAdult}</option>
                <option value="youth">{t.apex.ageYouth}</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs text-neutral-500 mb-1">{t.profile.personalNotes}</label>
            <textarea
              rows={3}
              value={personalNotes}
              onChange={(e) => setPersonalNotes(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-sm"
            />
          </div>
        </section>

        {/* Notifications & Reminders */}
        <section className="bg-white dark:bg-[#17171A] border border-neutral-200/80 dark:border-white/[0.07] rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.03)] dark:shadow-none p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold">{t.profile.notificationsTitle}</h2>
            {notifPermission === 'granted' ? (
              <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                {language === 'ar' ? 'إشعارات الجهاز مفعّلة ✓' : 'Device notifications active ✓'}
              </span>
            ) : notifPermission === 'denied' ? (
              <span className="text-xs text-amber-600 dark:text-amber-400">
                {language === 'ar'
                  ? 'محظورة من المتصفح (اسمح بها من إعدادات الموقع)'
                  : 'Blocked in browser settings'}
              </span>
            ) : (
              notifPermission === 'default' && (
                <button
                  type="button"
                  onClick={() => void handleRequestBrowserNotifications()}
                  className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                >
                  {t.profile.enableBrowserNotifs}
                </button>
              )
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {(
              [
                ['scheduledWorkout', t.profile.notifScheduled],
                ['programSchedule', t.profile.notifProgram],
                ['personalRecord', t.profile.notifPR],
                ['workoutCompletion', t.profile.notifCompletion],
                ['coachFeedback', language === 'ar' ? 'تقييم وملاحظات المدرب' : 'Coach Feedback Alerts'],
                ['programChange', language === 'ar' ? 'تعيين أو تحديث البرامج' : 'Program Assignment Updates'],
                ['goalMilestone', language === 'ar' ? 'تحقيق الأهداف والمحطات' : 'Goal Milestone Alerts'],
                ['missedWorkout', language === 'ar' ? 'تنبيه التمارين الفائتة' : 'Missed Workout Alerts'],
                ['teamAnnouncement', language === 'ar' ? 'إعلانات الفريق والمدرب' : 'Team & Coach Announcements'],
                ['checkinReminder', language === 'ar' ? 'تذكيرات المتابعة الدورية' : 'Check-in Reminders'],
              ] as const
            ).map(([key, label]) => (
              <label
                key={key}
                className="p-3 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-3 cursor-pointer"
              >
                <span className="text-xs font-medium">{label}</span>
                <input
                  type="checkbox"
                  checked={notifSettings[key] ?? true}
                  onChange={(e) =>
                    setNotifSettings((prev) => ({ ...prev, [key]: e.target.checked }))
                  }
                  className="w-4 h-4 accent-emerald-500"
                />
              </label>
            ))}
          </div>

          {notifSettings.scheduledWorkout && (
            <div className="pt-3 border-t border-neutral-200 dark:border-neutral-800 space-y-3">
              <p className="text-xs font-semibold text-neutral-700 dark:text-neutral-300 flex items-center gap-1.5">
                <BellPlus className="w-3.5 h-3.5 text-emerald-500" />
                {t.profile.createScheduledReminder}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
                <div>
                  <label className="block text-[11px] text-neutral-500 mb-1">
                    {t.profile.reminderWorkoutLabel}
                  </label>
                  <input
                    type="text"
                    list="ironlog-workout-titles"
                    value={remWorkoutTitle}
                    onChange={(e) => setRemWorkoutTitle(e.target.value)}
                    placeholder={workouts[0]?.name || (language === 'ar' ? 'يوم الدفع' : 'Push Day')}
                    className="w-full min-h-[40px] px-3 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-xs"
                  />
                  <datalist id="ironlog-workout-titles">
                    {workouts.map((w) => (
                      <option key={w.id} value={w.name} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="block text-[11px] text-neutral-500 mb-1">
                    {t.profile.reminderDateLabel}
                  </label>
                  <input
                    type="datetime-local"
                    value={remDateTime}
                    onChange={(e) => setRemDateTime(e.target.value)}
                    className="w-full min-h-[40px] px-3 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 font-mono text-xs"
                  />
                </div>
                <button
                  type="button"
                  disabled={addingReminder}
                  onClick={handleAddScheduledReminder}
                  className="min-h-[40px] px-4 rounded-xl border border-emerald-500/40 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 text-xs font-semibold cursor-pointer"
                >
                  {addingReminder ? t.common.loading : t.profile.addReminderBtn}
                </button>
              </div>
            </div>
          )}
        </section>

        <button
          type="submit"
          disabled={saving}
          className="min-h-[44px] px-6 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold cursor-pointer"
        >
          {t.profile.saveProfile}
        </button>
      </form>

      {/* Account & Security */}
      <section className="bg-white dark:bg-[#17171A] border border-neutral-200/80 dark:border-white/[0.07] rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.03)] dark:shadow-none p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">{t.profile.accountSecurity}</h2>
            <p className="text-xs font-mono text-neutral-500 mt-0.5">
              {isLocalDeviceMode
                ? language === 'ar'
                  ? 'حساب محلي على هذا الجهاز (دون اتصال بالإنترنت)'
                  : 'On-Device Offline Profile'
                : firebaseUser?.email}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setLegalTab('privacy')}
              className="min-h-[40px] px-3.5 rounded-xl border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-xs font-medium cursor-pointer"
            >
              {language === 'ar' ? 'سياسة الخصوصية' : 'Privacy Policy'}
            </button>
            <button
              type="button"
              onClick={() => setLegalTab('terms')}
              className="min-h-[40px] px-3.5 rounded-xl border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-xs font-medium cursor-pointer"
            >
              {language === 'ar' ? 'شروط الاستخدام' : 'Terms of Use'}
            </button>
            {!isLocalDeviceMode && firebaseUser?.email && (
              <button
                type="button"
                onClick={handlePasswordReset}
                className="min-h-[40px] px-4 rounded-xl border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5" />
                {t.profile.sendPasswordReset}
              </button>
            )}
            <button
              type="button"
              onClick={signOutUser}
              className="min-h-[40px] px-4 rounded-xl border border-red-500/30 text-red-500 hover:bg-red-500/10 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              {isLocalDeviceMode
                ? language === 'ar'
                  ? 'الخروج / تبديل إلى حساب سحابي'
                  : 'Exit / Switch to Cloud Account'
                : t.auth.signOut}
            </button>
          </div>
        </div>

        <div className="pt-4 border-t border-neutral-200 dark:border-neutral-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-red-600 dark:text-red-400">
              {language === 'ar' ? 'حذف الحساب والبيانات نهائياً' : 'Delete Account Permanently'}
            </p>
            <p className="text-xs text-neutral-500 mt-0.5">
              {isLocalDeviceMode
                ? language === 'ar'
                  ? 'يمسح جميع التمارين والكورسات والقياسات المحفوظة على هذا الجهاز نهائياً.'
                  : 'Permanently erases all workouts, programs, history, and measurements stored on this device.'
                : language === 'ar'
                  ? 'يحذف حسابك وجميع بياناتك وسجلاتك من الخادم والجهاز نهائياً ولا يمكن التراجع عنه.'
                  : 'Permanently deletes your account and all synced workouts, history, and records. This cannot be undone.'}
            </p>
          </div>
          <button
            type="button"
            onClick={openDeleteModal}
            className="min-h-[44px] px-4 rounded-xl bg-red-600/10 hover:bg-red-600/20 border border-red-500/40 text-red-600 dark:text-red-400 text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
            {language === 'ar' ? 'حذف الحساب' : 'Delete Account'}
          </button>
        </div>
      </section>

      {scannerOpen && (
        <QrScannerModal
          onClose={() => setScannerOpen(false)}
          onSuccess={() => setInviteCode('')}
        />
      )}

      <LegalModal
        open={legalTab !== null}
        initialTab={legalTab || 'privacy'}
        onClose={() => setLegalTab(null)}
      />

      {deleteModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => {
            if (!deletingAccount) setDeleteModalOpen(false);
          }}
        >
          <form
            onSubmit={handleConfirmDeleteAccount}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white dark:bg-[#17171A] border border-red-500/30 rounded-2xl shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-red-500/15 text-red-500 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-red-600 dark:text-red-400">
                    {language === 'ar' ? 'تأكيد حذف الحساب' : 'Confirm Account Deletion'}
                  </h3>
                  <p className="text-[11px] text-neutral-500">
                    {language === 'ar' ? 'إجراء نهائي غير قابل للاسترجاع' : 'Permanent & irreversible action'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={deletingAccount}
                onClick={() => setDeleteModalOpen(false)}
                aria-label={t.common.close}
                className="w-9 h-9 rounded-xl flex items-center justify-center text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <p className="text-xs leading-relaxed text-neutral-600 dark:text-neutral-300">
                {isLocalDeviceMode
                  ? language === 'ar'
                    ? 'سيتم مسح ملفك الشخصي المحلي وجميع التمارين والكورسات والجلسات والأرقام القياسية وقياسات الجسم المخزنة على هذا الجهاز.'
                    : 'Your local profile and all workouts, programs, completed sessions, personal records, and body measurements on this device will be permanently erased.'
                  : language === 'ar'
                    ? 'سيتم حذف حسابك نهائياً مع جميع التمارين والكورسات والجلسات المسجلة والأرقام القياسية والقياسات والصور وبيانات التدريب.'
                    : 'Your account and all saved workouts, training programs, session logs, personal records, measurements, photos, and coaching data will be permanently deleted.'}
              </p>

              {hasPasswordProvider ? (
                <div>
                  <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">
                    {language === 'ar'
                      ? 'أدخل كلمة المرور الحالية لتأكيد الحذف'
                      : 'Enter your current password to confirm'}
                  </label>
                  <input
                    type="password"
                    autoComplete="current-password"
                    required
                    disabled={deletingAccount}
                    value={deletePassword}
                    onChange={(e) => setDeletePassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-sm"
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">
                    {language === 'ar'
                      ? 'اكتب كلمة «حذف» أو «DELETE» للتأكيد'
                      : 'Type DELETE to confirm'}
                  </label>
                  <input
                    type="text"
                    autoComplete="off"
                    disabled={deletingAccount}
                    value={deleteConfirmText}
                    onChange={(e) => setDeleteConfirmText(e.target.value)}
                    placeholder={language === 'ar' ? 'حذف' : 'DELETE'}
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-sm"
                  />
                </div>
              )}

              {deleteError && (
                <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-600 dark:text-red-400">
                  {deleteError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={deletingAccount}
                  onClick={() => setDeleteModalOpen(false)}
                  className="min-h-[44px] px-4 rounded-xl border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-xs font-medium cursor-pointer disabled:opacity-50"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={!canConfirmDelete || deletingAccount}
                  className="min-h-[44px] px-5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {deletingAccount
                    ? language === 'ar'
                      ? 'جاري الحذف...'
                      : 'Deleting...'
                    : language === 'ar'
                      ? 'حذف الحساب نهائياً'
                      : 'Permanently Delete'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
