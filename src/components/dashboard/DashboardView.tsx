import React, { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Award,
  Briefcase,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  CreditCard,
  Dumbbell,
  Link2,
  Mail,
  MapPin,
  MessageSquare,
  Package,
  Phone,
  Play,
  Plus,
  QrCode,
  Sparkles,
  Target,
  Trophy,
  TrendingUp,
  UserCheck,
  X,
} from 'lucide-react';
import { QrScannerModal } from '../common/QrScannerModal';
import { ExerciseThumbnail } from '../exercises/ExerciseThumbnail';
import { NearbyGymsDiscoveryCard } from '../gym/NearbyGymsDiscoveryCard';
import { useApp } from '../../context/AppContext';
import {
  GOAL_LABELS,
  MUSCLE_LABELS,
  SPLIT_LABELS,
  tLabel,
  WEEKDAYS,
} from '../../i18n/translations';
import {
  acceptCoachAssignment,
  claimCoachInviteCode,
  dismissCoachAssignment,
} from '../../services/firestoreService';
import { formatAppError } from '../../utils/errorMessages';
import {
  computeMuscleGroupStats,
  describeWorkoutMuscles,
  detectFatigueAndSpikes,
  evaluateGoalProgress,
  evaluateSubscriptionExpiry,
  formatDuration,
  formatWeight,
  getLocalDateKey,
  getStartOfWeekIso,
} from '../../utils/calculations';

interface ChampagneRingProps {
  pct: number;
  label: string;
  size?: number;
}

const ChampagneProgressRing: React.FC<ChampagneRingProps> = ({
  pct,
  label,
  size = 56,
}) => {
  const clamped = Math.max(0, Math.min(100, Math.round(pct)));
  const strokeWidth = 5;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (clamped / 100) * circumference;

  return (
    <div
      className="relative inline-flex items-center justify-center shrink-0"
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <defs>
          <linearGradient id="form-gold-ring-grad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#EAD7A4" />
            <stop offset="55%" stopColor="#CFAF69" />
            <stop offset="100%" stopColor="#8C6B27" />
          </linearGradient>
        </defs>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          className="text-neutral-200/85 dark:text-white/[0.08]"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="url(#form-gold-ring-grad)"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          className="transition-all duration-500 ease-out"
        />
      </svg>
      <span className="absolute text-[11px] font-mono font-bold tabular-nums text-neutral-800 dark:text-[#EAD7A4]">
        {label}
      </span>
    </div>
  );
};

export const DashboardView: React.FC = () => {
  const {
    firebaseUser,
    isLocalDeviceMode,
    profile,
    isCoach,
    language,
    unit,
    t,
    allExercises,
    workouts,
    activeProgram,
    activeSession,
    sessions,
    personalRecords,
    goals,
    coachAssignments,
    athleteCoachLink,
    athleteGymSubscriptions,
    supportedGyms,
    supportedGymContacts,
    coachDirectory,
    athleteJoinRequests,
    latestCoachCourseNotice,
    dismissCoachCourseNotice,
    pendingJoinCode,
    clearPendingJoinCode,
    setActiveSection,
    registerBackHandler,
    openHistorySession,
    openExerciseDetail,
    openExercisePreview,
    startWorkoutFromTemplate,
    startBlankWorkout,
    showToast,
    dataLoading,
  } = useApp();

  const [quickJoinCode, setQuickJoinCode] = React.useState(() => pendingJoinCode || '');
  const [joiningCoach, setJoiningCoach] = React.useState(false);
  const [scannerOpen, setScannerOpen] = React.useState(false);

  React.useEffect(() => {
    if (pendingJoinCode && !quickJoinCode) {
      setQuickJoinCode(pendingJoinCode);
    }
  }, [pendingJoinCode]);

  React.useEffect(() => {
    if (!scannerOpen) return;
    const unreg = registerBackHandler(() => setScannerOpen(false));
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setScannerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      unreg();
      window.removeEventListener('keydown', onKey);
    };
  }, [scannerOpen, registerBackHandler]);

  const jsDay = new Date().getDay();
  const mondayIdx = jsDay === 0 ? 6 : jsDay - 1;
  const orderedWeekdayIndices = useMemo(
    () => (language === 'ar' ? [5, 6, 0, 1, 2, 3, 4] : [0, 1, 2, 3, 4, 5, 6]),
    [language]
  );
  const todaySchedule =
    activeProgram?.scheduledDays.find((d) => d.dayIndex === mondayIdx) ??
    activeProgram?.scheduledDays[mondayIdx];
  const todayWorkoutTemplate = todaySchedule && !todaySchedule.isRestDay
    ? (todaySchedule.workoutId
        ? workouts.find((w) => w.id === todaySchedule.workoutId)
        : undefined) ??
      (todaySchedule.workoutName
        ? workouts.find((w) => w.name === todaySchedule.workoutName)
        : undefined)
    : undefined;

  const todayMuscles = useMemo(() => {
    const items = activeSession?.exercises ?? todayWorkoutTemplate?.exercises ?? [];
    return describeWorkoutMuscles(items, allExercises);
  }, [activeSession?.exercises, todayWorkoutTemplate?.exercises, allExercises]);

  const fatigueAlert = useMemo(() => detectFatigueAndSpikes(sessions), [sessions]);
  const pendingAssignments = useMemo(
    () => coachAssignments.filter((a) => a.status === 'assigned'),
    [coachAssignments]
  );
  const activeGoals = useMemo(() => goals.filter((g) => g.status === 'active'), [goals]);

  const athleteSubStatus = useMemo(() => {
    const nonCancelled = athleteGymSubscriptions.filter((s) => s.status !== 'cancelled');
    if (nonCancelled.length === 0) return null;
    const preferred =
      profile?.coachId && nonCancelled.some((s) => s.coachId === profile.coachId)
        ? nonCancelled.filter((s) => s.coachId === profile.coachId)
        : nonCancelled;
    const todayStr = getLocalDateKey();
    const evaluated = preferred
      .map((sub) => ({ sub, info: evaluateSubscriptionExpiry(sub, todayStr) }))
      .sort((a, b) => a.info.daysLeft - b.info.daysLeft);
    const urgent =
      evaluated.find((x) => x.info.state === 'expired' || x.info.state === 'expiring_soon') ?? null;
    const primary = urgent ?? evaluated[evaluated.length - 1];
    return { primary, urgent };
  }, [athleteGymSubscriptions, profile?.coachId]);

  const linkedGymInfo = useMemo(() => {
    if (!athleteCoachLink) return { gym: undefined, contact: undefined, acceptedReq: undefined };
    const gym =
      (athleteCoachLink.gymId
        ? supportedGyms.find((g) => g.id === athleteCoachLink.gymId)
        : undefined) ?? supportedGyms.find((g) => g.coachId === athleteCoachLink.coachId);
    const contact = gym ? supportedGymContacts.find((c) => c.gymId === gym.id) : undefined;
    const acceptedReq = athleteJoinRequests.find(
      (r) => r.coachId === athleteCoachLink.coachId && r.status === 'accepted'
    );
    return { gym, contact, acceptedReq };
  }, [athleteCoachLink, supportedGyms, supportedGymContacts, athleteJoinRequests]);

  const handleAcceptAssignment = async (assignmentId: string) => {
    if (!firebaseUser) return;
    const target = pendingAssignments.find((a) => a.id === assignmentId);
    if (!target) return;
    try {
      await acceptCoachAssignment(firebaseUser.uid, target);
      showToast(t.common.savedSuccess);
    } catch (err) {
      showToast(formatAppError(err, language, t.common.errorGeneric), 'error');
    }
  };

  const handleDismissAssignment = async (assignmentId: string) => {
    try {
      await dismissCoachAssignment(assignmentId);
      showToast(t.common.savedSuccess);
    } catch (err) {
      showToast(formatAppError(err, language, t.common.errorGeneric), 'error');
    }
  };

  const handleQuickJoinCoach = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !quickJoinCode.trim()) return;
    setJoiningCoach(true);
    try {
      await claimCoachInviteCode(
        firebaseUser.uid,
        profile?.displayName || (language === 'ar' ? 'رياضي' : 'Athlete'),
        quickJoinCode.trim()
      );
      setQuickJoinCode('');
      clearPendingJoinCode();
      showToast(t.common.savedSuccess);
    } catch (err) {
      showToast(formatAppError(err, language, t.common.errorGeneric), 'error');
    } finally {
      setJoiningCoach(false);
    }
  };

  const stats = useMemo(() => {
    const weekStart = getStartOfWeekIso().getTime();
    const sessionsThisWeek = sessions.filter(
      (s) => new Date(s.completedAt).getTime() >= weekStart
    );
    const weeklyTarget = activeProgram?.weeklyFrequency || profile?.weeklyFrequency || 4;

    const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
    const last30Sessions = sessions.filter(
      (s) => new Date(s.completedAt).getTime() >= thirtyDaysAgo
    );
    const uniqueTrainingDays30 = new Set(
      last30Sessions.map((s) => getLocalDateKey(new Date(s.completedAt)))
    ).size;
    const expected30Days = Math.max(1, Math.round((weeklyTarget / 7) * 30));
    const consistencyPct = Math.min(100, Math.round((uniqueTrainingDays30 / expected30Days) * 100));

    const muscleStats = computeMuscleGroupStats(last30Sessions, allExercises).filter(
      (m) => m.primarySets > 0
    );

    // Real recent strength improvements (latest max weight vs previous session max weight for same exercise)
    const improvements: {
      exerciseId: string;
      name: string;
      prevKg: number;
      currKg: number;
      deltaKg: number;
    }[] = [];

    const byExercise = new Map<string, { name: string; maxKg: number }[]>();
    const chronological = [...sessions].sort(
      (a, b) => new Date(a.completedAt).getTime() - new Date(b.completedAt).getTime()
    );
    for (const s of chronological) {
      for (const ex of s.exercises) {
        if (ex.skipped) continue;
        const completed = ex.sets.filter((st) => st.completed && st.weightKg > 0);
        if (!completed.length) continue;
        const maxKg = Math.max(...completed.map((st) => st.weightKg));
        const list = byExercise.get(ex.exerciseId) || [];
        list.push({
          name: language === 'ar' ? ex.exerciseNameAr : ex.exerciseNameEn,
          maxKg,
        });
        byExercise.set(ex.exerciseId, list);
      }
    }

    for (const [exId, entries] of byExercise.entries()) {
      if (entries.length >= 2) {
        const latest = entries[entries.length - 1];
        const prev = entries[entries.length - 2];
        if (latest.maxKg > prev.maxKg) {
          improvements.push({
            exerciseId: exId,
            name: latest.name,
            prevKg: prev.maxKg,
            currKg: latest.maxKg,
            deltaKg: Math.round((latest.maxKg - prev.maxKg) * 10) / 10,
          });
        }
      }
    }

    const prRecords = Object.values(personalRecords)
      .filter((pr) => pr.bestWeightKg > 0 || pr.bestReps > 0)
      .sort((a, b) => (b.bestWeightDate || '').localeCompare(a.bestWeightDate || ''));

    return {
      sessionsThisWeekCount: sessionsThisWeek.length,
      weeklyTarget,
      consistencyPct,
      uniqueTrainingDays30,
      totalSessions: sessions.length,
      muscleStats,
      improvements: improvements.slice(0, 4),
      prRecords: prRecords.slice(0, 5),
    };
  }, [sessions, activeProgram, profile, allExercises, personalRecords, language]);

  if (dataLoading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-36 rounded-2xl bg-neutral-200 dark:bg-[#17171A]" />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-24 rounded-2xl bg-neutral-200 dark:bg-[#17171A]" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Athlete Automatic Subscription Expiry Alert Banner */}
      {!isCoach && athleteSubStatus?.urgent && (() => {
        const { sub, info } = athleteSubStatus.urgent;
        const isExpired = info.state === 'expired';
        return (
          <section
            role="alert"
            className={`rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
              isExpired
                ? 'border-rose-500/45 bg-rose-500/10'
                : 'border-amber-500/45 bg-amber-500/10'
            }`}
          >
            <div className="flex items-start gap-3 min-w-0">
              <div
                className={`w-10 h-10 rounded-xl text-white flex items-center justify-center shrink-0 ${
                  isExpired ? 'bg-rose-600' : 'bg-amber-600'
                }`}
              >
                <CreditCard className="w-5 h-5" />
              </div>
              <div className="space-y-0.5 min-w-0">
                <p
                  className={`text-sm font-bold ${
                    isExpired
                      ? 'text-rose-800 dark:text-rose-200'
                      : 'text-amber-900 dark:text-amber-200'
                  }`}
                >
                  {isExpired
                    ? language === 'ar'
                      ? `انتهى اشتراكك في القاعة (${sub.tierName})`
                      : `Your Gym Membership Expired (${sub.tierName})`
                    : info.daysLeft === 0
                      ? language === 'ar'
                        ? `اشتراكك في القاعة ينتهي اليوم (${sub.tierName})`
                        : `Your Gym Membership Expires Today (${sub.tierName})`
                      : language === 'ar'
                        ? `اقترب انتهاء اشتراكك — متبقي ${info.daysLeft} ${info.daysLeft === 1 ? 'يوم واحد' : 'أيام'}`
                        : `Membership Expiring Soon — ${info.daysLeft} day${info.daysLeft === 1 ? '' : 's'} left`}
                </p>
                <p
                  className={`text-xs leading-relaxed ${
                    isExpired
                      ? 'text-rose-700/90 dark:text-rose-200/80'
                      : 'text-amber-800/90 dark:text-amber-200/80'
                  }`}
                >
                  {isExpired
                    ? language === 'ar'
                      ? `انتهى الاشتراك بتاريخ ${sub.endDate}. يُرجى التواصل مع الكابتن لتجديد عضويتك.`
                      : `Expired on ${sub.endDate}. Please contact your coach to renew your membership.`
                    : language === 'ar'
                      ? `تاريخ الانتهاء: ${sub.endDate}. يمكنك تجديد الاشتراك لدى الكابتن قبل التوقف.`
                      : `Ends on ${sub.endDate}. Contact your coach to renew before access lapses.`}
                </p>
              </div>
            </div>
            {athleteCoachLink && (
              <button
                type="button"
                onClick={() => setActiveSection('messaging')}
                className={`min-h-[40px] px-4 rounded-xl text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer ${
                  isExpired ? 'bg-rose-600 hover:bg-rose-500' : 'bg-amber-600 hover:bg-amber-500'
                }`}
              >
                <MessageSquare className="w-3.5 h-3.5" />
                {language === 'ar' ? 'تواصل مع الكابتن' : 'Message Coach'}
              </button>
            )}
          </section>
        );
      })()}

      {/* Immediate Coach Course Notification Card */}
      {latestCoachCourseNotice && (
        <section className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div className="space-y-1 min-w-0">
              <p className="text-sm sm:text-base font-bold text-emerald-900 dark:text-emerald-200">
                {language === 'ar'
                  ? `الكابتن ${latestCoachCourseNotice.coachName} أعطاك هذا الكورس: «${latestCoachCourseNotice.programName}»`
                  : `Coach ${latestCoachCourseNotice.coachName} gave you this course: "${latestCoachCourseNotice.programName}"`}
              </p>
              {latestCoachCourseNotice.notes && (
                <p className="text-xs text-neutral-700 dark:text-neutral-300 leading-relaxed">
                  {latestCoachCourseNotice.notes}
                </p>
              )}
              <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                {t.apex.courseAutoActivatedHint}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                dismissCoachCourseNotice();
                if (todayWorkoutTemplate) {
                  void startWorkoutFromTemplate(todayWorkoutTemplate, activeProgram);
                } else {
                  setActiveSection('live');
                }
              }}
              className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              {t.apex.startCourseTodayBtn}
            </button>
            <button
              type="button"
              onClick={() => {
                dismissCoachCourseNotice();
                setActiveSection('programs');
              }}
              className="min-h-[42px] px-3.5 rounded-xl bg-white dark:bg-[#17171A] border border-neutral-200 dark:border-neutral-700 text-xs font-medium cursor-pointer"
            >
              {t.apex.viewCourseBtn}
            </button>
            <button
              type="button"
              onClick={dismissCoachCourseNotice}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl hover:bg-emerald-500/15 text-neutral-600 dark:text-neutral-300 cursor-pointer"
              aria-label={t.common.close}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </section>
      )}

      {/* Top Focal Hero: Today's Planned Workout or Active Session */}
      <section className="relative overflow-hidden bg-gradient-to-br from-white via-[#FAF8F3] to-emerald-50/45 dark:from-[#17171A] dark:via-[#17171A] dark:to-[#1E1A13] border border-neutral-200/85 dark:border-[#CFAF6B]/20 rounded-3xl shadow-[0_4px_20px_rgba(0,0,0,0.03)] dark:shadow-none p-5 sm:p-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -end-24 w-64 h-64 rounded-full bg-[#CFAF69]/12 dark:bg-[#CFAF69]/10 blur-3xl"
        />
        <div className="relative flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <p className="text-xs font-semibold tracking-wide text-emerald-600 dark:text-emerald-400">
              {activeSession ? t.dashboard.resumeSession : t.dashboard.todaysWorkout}
            </p>
            {activeSession ? (
              <>
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
                  {activeSession.workoutName}
                </h1>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
                  {activeSession.exercises.length} {t.workouts.exercisesInWorkout}
                  {activeSession.programName ? ` · ${activeSession.programName}` : ''}
                </p>
                {todayMuscles.labelEn && (
                  <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300">
                    {language === 'ar'
                      ? `العضلات المستهدفة: ${todayMuscles.labelAr}`
                      : `Target muscles: ${todayMuscles.labelEn}`}
                  </p>
                )}
              </>
            ) : activeProgram ? (
              todaySchedule && !todaySchedule.isRestDay ? (
                todayWorkoutTemplate ? (
                  <>
                    <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
                      {todayWorkoutTemplate.name || todaySchedule.workoutName}
                    </h1>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">
                      {activeProgram.name} · {tLabel(SPLIT_LABELS[activeProgram.splitType], language)}
                      {` · ${todayWorkoutTemplate.exercises.length} ${t.workouts.exercisesInWorkout}`}
                    </p>
                    {todayMuscles.labelEn && (
                      <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300">
                        {language === 'ar'
                          ? `عضلات اليوم: ${todayMuscles.labelAr}`
                          : `Today's muscles: ${todayMuscles.labelEn}`}
                      </p>
                    )}
                  </>
                ) : (
                  <>
                    <h1 className="text-xl font-bold tracking-tight">
                      {todaySchedule.workoutName ||
                        (language === 'ar'
                          ? 'يوم تمرين بانتظار إضافة تمارين'
                          : 'Training Day Without Linked Exercises')}
                    </h1>
                    <p className="text-sm text-neutral-600 dark:text-neutral-400 max-w-2xl">
                      {language === 'ar'
                        ? 'هذا اليوم محدد كيوم تمرين في برنامجك، لكن لم تُضف له تمارين بعد. أضف تمارينه من البرامج أو ابدأ تمريناً حراً الآن.'
                        : 'Today is set as a training day in your program, but no exercises are linked yet. Add exercises in Programs or start a quick workout now.'}
                    </p>
                  </>
                )
              ) : (
                <>
                  <h1 className="text-xl font-bold tracking-tight">{t.dashboard.restDayTitle}</h1>
                  <p className="text-sm text-neutral-600 dark:text-neutral-400 max-w-2xl">
                    {t.dashboard.restDayDesc}
                  </p>
                </>
              )
            ) : (
              <>
                <h1 className="text-xl font-bold tracking-tight">{t.dashboard.noProgramTitle}</h1>
                <p className="text-sm text-neutral-600 dark:text-neutral-400 max-w-2xl">
                  {t.dashboard.noProgramDesc}
                </p>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {activeSession ? (
              <button
                onClick={() => setActiveSection('live')}
                className="min-h-[44px] px-6 py-2.5 rounded-full bg-[#141416] hover:bg-neutral-800 text-[#FAF7F0] dark:bg-[#F5F0E6] dark:hover:bg-white dark:text-[#111113] text-sm font-semibold inline-flex items-center gap-2 shadow-sm transition-colors cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                {t.dashboard.resumeSession}
              </button>
            ) : todayWorkoutTemplate ? (
              <button
                onClick={() => startWorkoutFromTemplate(todayWorkoutTemplate, activeProgram)}
                className="min-h-[44px] px-6 py-2.5 rounded-full bg-[#141416] hover:bg-neutral-800 text-[#FAF7F0] dark:bg-[#F5F0E6] dark:hover:bg-white dark:text-[#111113] text-sm font-semibold inline-flex items-center gap-2 shadow-sm transition-colors cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                {t.dashboard.startTodayWorkout}
              </button>
            ) : (
              <>
                {!activeProgram ? (
                  <button
                    onClick={() => setActiveSection('programs')}
                    className="min-h-[44px] px-5 py-2.5 rounded-full bg-[#141416] hover:bg-neutral-800 text-[#FAF7F0] dark:bg-[#F5F0E6] dark:hover:bg-white dark:text-[#111113] text-sm font-semibold inline-flex items-center gap-2 shadow-sm transition-colors cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    {t.dashboard.createProgramBtn}
                  </button>
                ) : todaySchedule && !todaySchedule.isRestDay ? (
                  <button
                    onClick={() => setActiveSection('programs')}
                    className="min-h-[44px] px-5 py-2.5 rounded-full bg-[#141416] hover:bg-neutral-800 text-[#FAF7F0] dark:bg-[#F5F0E6] dark:hover:bg-white dark:text-[#111113] text-sm font-semibold inline-flex items-center gap-2 shadow-sm transition-colors cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    {language === 'ar' ? 'إضافة تمارين لليوم' : 'Add Exercises to Day'}
                  </button>
                ) : null}
                <button
                  onClick={startBlankWorkout}
                  className="min-h-[44px] px-5 py-2.5 rounded-full border border-neutral-300 dark:border-white/15 hover:bg-neutral-100 dark:hover:bg-white/[0.06] text-sm font-medium inline-flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <Play className="w-4 h-4 text-emerald-500" />
                  {t.dashboard.quickStartEmpty}
                </button>
              </>
            )}
            <button
              onClick={() => setActiveSection('ai')}
              className="min-h-[44px] px-5 py-2.5 rounded-full border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-sm font-medium inline-flex items-center gap-2 transition-colors cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              {t.nav.ai}
            </button>
          </div>
        </div>

        {(activeSession?.exercises.length || todayWorkoutTemplate?.exercises.length) ? (
          <div className="relative mt-4 pt-4 border-t border-neutral-200/80 dark:border-white/[0.08]">
            <div className="flex items-center gap-2.5 overflow-x-auto pb-1">
              {(activeSession?.exercises ?? todayWorkoutTemplate?.exercises ?? []).map((ex) => (
                <button
                  key={ex.itemId}
                  type="button"
                  onClick={() => openExercisePreview(ex.exerciseId)}
                  className="group shrink-0 flex items-center gap-2.5 pe-3.5 ps-1.5 py-1.5 rounded-xl bg-white/85 dark:bg-[#0F0F11]/90 border border-neutral-200/80 dark:border-white/[0.08] hover:border-emerald-500/50 transition-colors cursor-pointer"
                >
                  <ExerciseThumbnail exerciseId={ex.exerciseId} size="sm" />
                  <div className="text-start max-w-[140px]">
                    <p className="text-xs font-semibold truncate group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors">
                      {language === 'ar' ? ex.exerciseNameAr : ex.exerciseNameEn}
                    </p>
                    <p className="text-[10px] text-neutral-500 font-mono tabular-nums">
                      {'targetRepsMin' in ex
                        ? `${ex.sets} × ${ex.targetRepsMin}-${ex.targetRepsMax}`
                        : `${ex.sets.length} × ${ex.sets[0]?.targetRepsMin ?? ex.sets[0]?.reps ?? 8}-${ex.sets[0]?.targetRepsMax ?? ex.sets[0]?.reps ?? 12}`}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </section>

      {/* Coach Connection Strip (Athletes or Deep-Link Invite Pending) */}
      {(!isCoach || Boolean(pendingJoinCode)) && (
        athleteCoachLink ? (
          <section className="bg-white dark:bg-[#17171A] border border-neutral-200/80 dark:border-white/[0.07] rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.03)] dark:shadow-none p-4 sm:p-5 space-y-3.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <UserCheck className="w-5 h-5" />
                </div>
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                    <span>{t.apex.linkedCoachLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                      {language === 'ar'
                        ? 'اشتراك الكورس والمتابعة الشخصية فقط'
                        : 'Course & Personal Coaching Only'}
                    </span>
                  </div>
                  <p className="text-base font-bold truncate">
                    {athleteCoachLink.coachName}
                    {(athleteCoachLink.coachUsername ||
                      coachDirectory.find((c) => c.coachId === athleteCoachLink.coachId)?.username) && (
                      <span className="font-mono text-xs font-semibold text-emerald-600 dark:text-emerald-400 ms-1.5">
                        @{athleteCoachLink.coachUsername || coachDirectory.find((c) => c.coachId === athleteCoachLink.coachId)?.username}
                      </span>
                    )}
                    {athleteCoachLink.assignedProgramName
                      ? ` · ${athleteCoachLink.assignedProgramName}`
                      : ''}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setActiveSection('supplements')}
                  className="min-h-[40px] px-3.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Package className="w-3.5 h-3.5" />
                  {t.nav.supplements}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveSection('messaging')}
                  className="min-h-[40px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  {t.nav.messaging}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveSection('programs')}
                  className="min-h-[40px] px-3 rounded-xl border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-xs font-medium cursor-pointer"
                >
                  {t.nav.programs}
                </button>
              </div>
            </div>

            {(() => {
              const { gym, contact, acceptedReq } = linkedGymInfo;
              const gymName = athleteCoachLink.gymName || gym?.name || acceptedReq?.gymName;
              const govName =
                athleteCoachLink.governorate ||
                (language === 'ar' ? gym?.governorateAr || acceptedReq?.governorateAr : gym?.governorateEn || acceptedReq?.governorateEn);
              const specialty = gym?.coachSpecialty || acceptedReq?.coachSpecialty;
              const experience = gym?.coachExperience || acceptedReq?.coachExperience;
              const bio = gym?.coachBio || acceptedReq?.coachBio;
              const phone = contact?.coachPhone || acceptedReq?.coachPhone;
              const email = contact?.coachEmail || acceptedReq?.coachEmail;
              const workingHours = gym?.workingHours;
              const locationLine = [govName, gym?.district, gym?.address].filter(Boolean).join(' · ');

              if (!gymName && !specialty && !experience && !bio && !phone && !email && !locationLine) {
                return null;
              }
              return (
                <div className="p-3.5 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200/80 dark:border-white/[0.06] space-y-2 text-xs">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-neutral-700 dark:text-neutral-200">
                    {gymName && (
                      <span className="inline-flex items-center gap-1.5 font-semibold">
                        <Building2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        {gymName}
                      </span>
                    )}
                    {locationLine && (
                      <span className="inline-flex items-center gap-1 text-neutral-500 dark:text-neutral-400">
                        <MapPin className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        {locationLine}
                      </span>
                    )}
                    {workingHours && (
                      <span className="inline-flex items-center gap-1 text-neutral-500 dark:text-neutral-400">
                        <Clock className="w-3.5 h-3.5 shrink-0" />
                        {workingHours}
                      </span>
                    )}
                  </div>

                  {(specialty || experience) && (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-neutral-600 dark:text-neutral-300">
                      {specialty && (
                        <span className="inline-flex items-center gap-1.5">
                          <Briefcase className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                          {specialty}
                        </span>
                      )}
                      {experience && (
                        <span className="inline-flex items-center gap-1.5">
                          <Award className="w-3.5 h-3.5 text-[#CFAF69] shrink-0" />
                          {experience}
                        </span>
                      )}
                    </div>
                  )}

                  {bio && (
                    <p className="text-neutral-600 dark:text-neutral-400 leading-relaxed">{bio}</p>
                  )}

                  {(phone || email || athleteCoachLink.joinedAtIso) && (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1.5 border-t border-neutral-200/70 dark:border-white/[0.06] text-[11px] text-neutral-500 dark:text-neutral-400">
                      {phone && (
                        <span className="inline-flex items-center gap-1 font-mono" dir="ltr">
                          <Phone className="w-3 h-3 text-emerald-500 shrink-0" />
                          {phone}
                        </span>
                      )}
                      {email && (
                        <span className="inline-flex items-center gap-1 font-mono" dir="ltr">
                          <Mail className="w-3 h-3 text-emerald-500 shrink-0" />
                          {email}
                        </span>
                      )}
                      {athleteCoachLink.joinedAtIso && (
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3 h-3 shrink-0" />
                          {language === 'ar' ? 'تاريخ الانضمام: ' : 'Joined: '}
                          {new Date(athleteCoachLink.joinedAtIso).toLocaleDateString(
                            language === 'ar' ? 'ar-IQ' : 'en-US',
                            { dateStyle: 'medium' }
                          )}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}

            {athleteSubStatus && (() => {
              const { sub: latestSub, info } = athleteSubStatus.primary;
              const isExpired = info.state === 'expired';
              const isExpiringSoon = info.state === 'expiring_soon';
              return (
                <div
                  className={`px-3.5 py-2.5 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-2 ${
                    isExpired
                      ? 'bg-red-500/8 border-red-500/30 text-red-700 dark:text-red-300'
                      : isExpiringSoon
                        ? 'bg-amber-500/10 border-amber-500/35 text-amber-800 dark:text-amber-300'
                        : 'bg-neutral-50 dark:bg-[#0F0F11] border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300'
                  }`}
                >
                  <span className="inline-flex items-center gap-2 font-medium">
                    <CreditCard className="w-3.5 h-3.5 shrink-0" />
                    {language === 'ar'
                      ? `اشتراك القاعة (${latestSub.tierName})`
                      : `Gym Subscription (${latestSub.tierName})`}
                  </span>
                  <span className="font-mono tabular-nums font-semibold">
                    {isExpired
                      ? language === 'ar'
                        ? `منتهي (${latestSub.endDate})`
                        : `Expired (${latestSub.endDate})`
                      : info.daysLeft === 0
                        ? language === 'ar'
                          ? `ينتهي اليوم (${latestSub.endDate})`
                          : `Expires today (${latestSub.endDate})`
                        : language === 'ar'
                          ? `ينتهي ${latestSub.endDate} (متبقي ${info.daysLeft} يوم)`
                          : `Expires ${latestSub.endDate} (${info.daysLeft}d left)`}
                  </span>
                </div>
              );
            })()}
          </section>
        ) : (
          <div className="space-y-4">
            <NearbyGymsDiscoveryCard mode="select" />

            <section className="bg-white dark:bg-[#17171A] border border-neutral-200/80 dark:border-white/[0.07] rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.03)] dark:shadow-none p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-neutral-100 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-emerald-500 flex items-center justify-center shrink-0">
                  <Link2 className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold">{t.apex.coachInviteTitle}</p>
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                    {language === 'ar'
                      ? 'أو امسح باركود الكابتن المعلّق في القاعة / أدخل رمز الدعوة المباشر'
                      : 'Or scan the coach’s QR poster at the gym / enter a direct invite code'}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setScannerOpen(true)}
                  className="min-h-[40px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <QrCode className="w-4 h-4" />
                  {language === 'ar' ? 'امسح باركود الكابتن' : 'Scan Coach QR'}
                </button>
                <form onSubmit={handleQuickJoinCoach} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={quickJoinCode}
                    onChange={(e) => setQuickJoinCode(e.target.value)}
                    placeholder="CAP-... / FORM-..."
                    className="w-36 sm:w-44 min-h-[40px] px-3 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 font-mono text-xs uppercase"
                  />
                  <button
                    type="submit"
                    disabled={joiningCoach || !quickJoinCode.trim()}
                    className="min-h-[40px] px-3.5 rounded-xl border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 disabled:opacity-40 text-xs font-semibold cursor-pointer whitespace-nowrap"
                  >
                    {joiningCoach ? t.common.loading : t.apex.joinCoachBtn}
                  </button>
                </form>
              </div>
            </section>
          </div>
        )
      )}

      {/* Contextual Fatigue / Volume Spike Warning */}
      {fatigueAlert && (
        <section className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-amber-800 dark:text-amber-300">
                {language === 'ar' ? fatigueAlert.titleAr : fatigueAlert.titleEn}
              </p>
              <p className="text-xs text-amber-700/90 dark:text-amber-200/80 leading-relaxed">
                {language === 'ar' ? fatigueAlert.messageAr : fatigueAlert.messageEn}
              </p>
            </div>
          </div>
          <button
            onClick={() => setActiveSection('ai')}
            className="min-h-[40px] px-3.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-800 dark:text-amber-200 text-xs font-semibold shrink-0 cursor-pointer"
          >
            {t.apex.aiAnalysisTab}
          </button>
        </section>
      )}

      {/* Pending Coach Assigned Programs */}
      {pendingAssignments.length > 0 && (
        <section className="rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-semibold text-emerald-700 dark:text-emerald-300">
              {t.apex.pendingAssignments} ({pendingAssignments.length})
            </p>
            {athleteCoachLink && (
              <span className="text-xs text-emerald-600 dark:text-emerald-400">
                {t.apex.linkedCoachLabel}: {athleteCoachLink.coachName}
              </span>
            )}
          </div>
          <div className="space-y-2">
            {pendingAssignments.map((assign) => (
              <div
                key={assign.id}
                className="p-3 rounded-xl bg-white dark:bg-[#17171A] border border-emerald-500/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold truncate">{assign.programName}</p>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
                    {assign.coachName}
                    {assign.notes ? ` · ${assign.notes}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => handleAcceptAssignment(assign.id)}
                    className="min-h-[40px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {t.apex.acceptAssignment}
                  </button>
                  <button
                    onClick={() => handleDismissAssignment(assign.id)}
                    className="min-h-[40px] px-3 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    {t.apex.dismissAssignment}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 3-Column Bento KPI Ring Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        {(() => {
          const weeklyPct = Math.min(
            100,
            Math.round((stats.sessionsThisWeekCount / Math.max(1, stats.weeklyTarget)) * 100)
          );
          const progTotal = activeProgram
            ? Math.max(1, activeProgram.durationWeeks * activeProgram.weeklyFrequency)
            : 10;
          const progDone = activeProgram ? activeProgram.completedSessions : stats.totalSessions % 10;
          const progPct = activeProgram
            ? Math.min(100, Math.round((progDone / progTotal) * 100))
            : stats.totalSessions > 0
              ? Math.max(15, Math.min(100, (stats.totalSessions % 10 || 10) * 10))
              : 0;

          return (
            <>
              <div className="bg-white dark:bg-[#17171A] border border-neutral-200/80 dark:border-white/[0.08] hover:border-[#CFAF69]/40 transition-colors rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.03)] dark:shadow-none p-4 sm:p-5 flex items-center justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    {t.dashboard.weeklyCompletion}
                  </p>
                  <p className="text-2xl font-bold font-mono tabular-nums">
                    {stats.sessionsThisWeekCount}
                    <span className="text-sm font-normal text-neutral-500"> / {stats.weeklyTarget}</span>
                  </p>
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                    {language === 'ar' ? 'هدف الأسبوع الحالي' : 'This week’s target'}
                  </p>
                </div>
                <ChampagneProgressRing pct={weeklyPct} label={`${weeklyPct}%`} />
              </div>

              <div className="bg-white dark:bg-[#17171A] border border-neutral-200/80 dark:border-white/[0.08] hover:border-[#CFAF69]/40 transition-colors rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.03)] dark:shadow-none p-4 sm:p-5 flex items-center justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    {t.dashboard.consistency}
                  </p>
                  <p className="text-2xl font-bold font-mono tabular-nums">{stats.consistencyPct}%</p>
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400 tabular-nums">
                    {stats.uniqueTrainingDays30} {t.dashboard.sessionsUnit}
                  </p>
                </div>
                <ChampagneProgressRing pct={stats.consistencyPct} label={`${stats.consistencyPct}%`} />
              </div>

              <div className="bg-white dark:bg-[#17171A] border border-neutral-200/80 dark:border-white/[0.08] hover:border-[#CFAF69]/40 transition-colors rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.03)] dark:shadow-none p-4 sm:p-5 flex items-center justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    {t.dashboard.totalSessions}
                  </p>
                  <p className="text-2xl font-bold font-mono tabular-nums">{stats.totalSessions}</p>
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                    {activeProgram
                      ? `${activeProgram.completedSessions} / ${progTotal} ${t.dashboard.sessionsUnit}`
                      : t.dashboard.sessionsUnit}
                  </p>
                </div>
                <ChampagneProgressRing
                  pct={progPct}
                  label={activeProgram ? `${progPct}%` : `${stats.totalSessions}`}
                />
              </div>
            </>
          );
        })()}
      </section>

      {/* Main 2-Column Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Columns */}
        <div className="lg:col-span-2 space-y-6">
          {/* Recent Workout Activity */}
          <section className="bg-white dark:bg-[#17171A] border border-neutral-200/80 dark:border-white/[0.07] rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.03)] dark:shadow-none p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">{t.dashboard.recentActivity}</h2>
              {sessions.length > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveSection('history')}
                  className="min-h-[36px] px-2 text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  {t.nav.history}
                  <ArrowUpRight className="w-3.5 h-3.5 rtl:-scale-x-100" />
                </button>
              )}
            </div>

            {sessions.length === 0 ? (
              <div className="py-8 text-center space-y-3 border border-dashed border-neutral-200 dark:border-neutral-800 rounded-xl px-4">
                <Dumbbell className="w-7 h-7 text-neutral-400 mx-auto" />
                <p className="text-sm text-neutral-600 dark:text-neutral-400 max-w-md mx-auto">
                  {t.dashboard.noHistoryYet}
                </p>
                <button
                  type="button"
                  onClick={() => setActiveSection('workouts')}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900 text-xs font-medium cursor-pointer"
                >
                  {t.workouts.newWorkout}
                </button>
              </div>
            ) : (
              <div className="divide-y divide-neutral-200 dark:divide-neutral-800/80">
                {sessions.slice(0, 5).map((s) => (
                  <div
                    key={s.id}
                    onClick={() => openHistorySession(s.id)}
                    className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-4 cursor-pointer hover:opacity-85 transition-opacity"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">{s.workoutName}</p>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
                        {new Date(s.completedAt).toLocaleDateString(language === 'ar' ? 'ar-EG' : 'en-US', {
                          month: 'short',
                          day: 'numeric',
                        })}{' '}
                        · {formatDuration(s.durationSeconds)}
                      </p>
                    </div>
                    <div className="text-end font-mono tabular-nums text-sm font-semibold shrink-0">
                      {s.totalSets}{' '}
                      <span className="text-xs font-normal text-neutral-500">
                        {t.dashboard.setsUnit}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Muscle Group Volume Distribution (Last 30 Days) */}
          <section className="bg-white dark:bg-[#17171A] border border-neutral-200/80 dark:border-white/[0.07] rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.03)] dark:shadow-none p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">{t.dashboard.muscleDistribution}</h2>
              <button
                type="button"
                onClick={() => setActiveSection('analytics')}
                className="min-h-[36px] px-2 text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                {t.nav.analytics}
                <ArrowUpRight className="w-3.5 h-3.5 rtl:-scale-x-100" />
              </button>
            </div>

            {stats.muscleStats.length === 0 ? (
              <p className="text-sm text-neutral-500 dark:text-neutral-400 py-6 text-center">
                {t.dashboard.noHistoryYet}
              </p>
            ) : (
              <div className="space-y-3">
                {stats.muscleStats.slice(0, 7).map((item) => {
                  const maxSets = stats.muscleStats[0]?.primarySets || 1;
                  const pct = Math.round((item.primarySets / maxSets) * 100);
                  return (
                    <div key={item.muscle} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium">{tLabel(MUSCLE_LABELS[item.muscle], language)}</span>
                        <span className="font-mono tabular-nums text-neutral-500 dark:text-neutral-400">
                          {item.primarySets} {t.dashboard.setsUnit}
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-neutral-100 dark:bg-neutral-800 overflow-hidden">
                        <div
                          className="h-full bg-emerald-500 rounded-full"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Right Column */}
        <div className="space-y-6">
          {/* Active Program & Upcoming 7-Day Schedule */}
          <section className="bg-white dark:bg-[#17171A] border border-neutral-200/80 dark:border-white/[0.07] rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.03)] dark:shadow-none p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold flex items-center gap-2">
                <Calendar className="w-4 h-4 text-emerald-500" />
                {t.dashboard.upcomingSchedule}
              </h2>
              <button
                type="button"
                onClick={() => setActiveSection('programs')}
                className="min-h-[36px] px-2 text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
              >
                {t.nav.programs}
              </button>
            </div>

            {!activeProgram ? (
              <p className="text-xs text-neutral-500 dark:text-neutral-400 py-4">
                {t.dashboard.noProgramDesc}
              </p>
            ) : (
              <div className="space-y-3">
                <div className="pb-2 border-b border-neutral-200 dark:border-neutral-800">
                  <p className="text-sm font-semibold">{activeProgram.name}</p>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
                    {tLabel(GOAL_LABELS[activeProgram.goal], language)} · {activeProgram.completedSessions}{' '}
                    {t.dashboard.of} {activeProgram.durationWeeks * activeProgram.weeklyFrequency}{' '}
                    {t.dashboard.sessionsUnit}
                  </p>
                </div>
                <div className="space-y-1.5">
                  {orderedWeekdayIndices.map((idx) => {
                    const day =
                      activeProgram.scheduledDays.find((d) => d.dayIndex === idx) ??
                      activeProgram.scheduledDays[idx];
                    if (!day) return null;
                    const wd = WEEKDAYS[idx];
                    const isToday = idx === mondayIdx;
                    const matchedWorkout =
                      !day.isRestDay && day.workoutId
                        ? workouts.find((w) => w.id === day.workoutId)
                        : undefined;
                    const displayLabel = day.isRestDay
                      ? t.programs.restDay
                      : matchedWorkout?.name ||
                        day.workoutName ||
                        (language === 'ar' ? 'يوم تمرين (بدون تمارين)' : 'Unlinked training day');
                    return (
                      <div
                        key={idx}
                        className={`px-3 py-2 rounded-xl flex items-center justify-between text-xs ${
                          isToday
                            ? 'bg-emerald-500/10 border border-emerald-500/30 font-medium'
                            : 'bg-neutral-50 dark:bg-[#0F0F11]'
                        }`}
                      >
                        <span className={isToday ? 'text-emerald-600 dark:text-emerald-400' : 'text-neutral-500'}>
                          {language === 'ar' ? wd.ar : wd.shortEn}
                        </span>
                        <span
                          className={`truncate max-w-[160px] ${
                            !day.isRestDay && !matchedWorkout && !day.workoutName
                              ? 'text-amber-600 dark:text-amber-400'
                              : ''
                          }`}
                        >
                          {displayLabel}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>

          {/* Recent Strength Improvements */}
          <section className="bg-white dark:bg-[#17171A] border border-neutral-200/80 dark:border-white/[0.07] rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.03)] dark:shadow-none p-5 space-y-3">
            <h2 className="text-base font-semibold flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-emerald-500" />
              {t.dashboard.recentImprovements}
            </h2>
            {stats.improvements.length === 0 ? (
              <p className="text-xs text-neutral-500 dark:text-neutral-400 py-2">
                {t.dashboard.noHistoryYet}
              </p>
            ) : (
              <div className="space-y-2.5">
                {stats.improvements.map((imp) => (
                  <button
                    type="button"
                    key={imp.exerciseId}
                    onClick={() => openExerciseDetail(imp.exerciseId)}
                    className="w-full flex items-center justify-between gap-2 text-xs py-1.5 border-b last:border-none border-neutral-100 dark:border-neutral-800/70 hover:text-emerald-500 transition-colors cursor-pointer text-start"
                  >
                    <span className="font-medium truncate">{imp.name}</span>
                    <span className="font-mono tabular-nums text-emerald-600 dark:text-emerald-400 shrink-0">
                      +{formatWeight(imp.deltaKg, unit)} {unit === 'lb' ? t.common.lb : t.common.kg} (
                      {formatWeight(imp.currKg, unit)})
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Active Performance Goals */}
          <section className="bg-white dark:bg-[#17171A] border border-neutral-200/80 dark:border-white/[0.07] rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.03)] dark:shadow-none p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold flex items-center gap-2">
                <Target className="w-4 h-4 text-emerald-500" />
                {t.apex.goalsTitle}
              </h2>
              <button
                type="button"
                onClick={() => setActiveSection('analytics')}
                className="min-h-[36px] px-2 text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
              >
                {t.nav.analytics}
              </button>
            </div>
            {activeGoals.length === 0 ? (
              <p className="text-xs text-neutral-500 dark:text-neutral-400 py-2">
                {language === 'ar'
                  ? 'لا توجد أهداف نشطة حالياً. أضف هدفاً من صفحة التحليلات.'
                  : 'No active goals yet. Set strength or rep targets in Analytics.'}
              </p>
            ) : (
              <div className="space-y-3">
                {activeGoals.slice(0, 4).map((g) => {
                  const prog = evaluateGoalProgress(g, personalRecords);
                  const unitStr =
                    g.targetType === 'reps'
                      ? t.common.reps
                      : unit === 'lb'
                        ? t.common.lb
                        : t.common.kg;
                  return (
                    <div key={g.id} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium truncate">{g.title}</span>
                        <span className="font-mono tabular-nums text-emerald-600 dark:text-emerald-400 shrink-0">
                          {g.targetType === 'reps'
                            ? `${prog.currentVal} / ${prog.targetVal} ${unitStr}`
                            : `${formatWeight(prog.currentVal, unit)} / ${formatWeight(prog.targetVal, unit)} ${unitStr}`}
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-neutral-100 dark:bg-neutral-800 overflow-hidden">
                        <div
                          className="h-full bg-emerald-500 rounded-full transition-all"
                          style={{ width: `${prog.pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Personal Records */}
          <section className="bg-white dark:bg-[#17171A] border border-neutral-200/80 dark:border-white/[0.07] rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.03)] dark:shadow-none p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold flex items-center gap-2">
                <Trophy className="w-4 h-4 text-emerald-500" />
                {t.dashboard.recentPRs}
              </h2>
              {stats.prRecords.length > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveSection('analytics')}
                  className="min-h-[36px] px-2 text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                >
                  {t.common.all}
                </button>
              )}
            </div>
            {stats.prRecords.length === 0 ? (
              <p className="text-xs text-neutral-500 dark:text-neutral-400 py-2">
                {t.dashboard.noPRsYet}
              </p>
            ) : (
              <div className="space-y-2.5">
                {stats.prRecords.map((pr) => (
                  <button
                    type="button"
                    key={pr.exerciseId}
                    onClick={() => openExerciseDetail(pr.exerciseId)}
                    className="w-full flex items-center justify-between gap-2 text-xs py-1.5 border-b last:border-none border-neutral-100 dark:border-neutral-800/70 hover:text-emerald-500 transition-colors cursor-pointer text-start"
                  >
                    <span className="font-medium truncate">
                      {language === 'ar' ? pr.exerciseNameAr : pr.exerciseNameEn}
                    </span>
                    <span className="font-mono tabular-nums font-semibold shrink-0">
                      {formatWeight(pr.bestWeightKg, unit)} {unit === 'lb' ? t.common.lb : t.common.kg} ×{' '}
                      {pr.bestWeightReps}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {scannerOpen && (
        <QrScannerModal
          onClose={() => setScannerOpen(false)}
          onSuccess={() => setQuickJoinCode('')}
        />
      )}
    </div>
  );
};
