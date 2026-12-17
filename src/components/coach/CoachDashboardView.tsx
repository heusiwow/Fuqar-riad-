import React, { useCallback, useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  Archive,
  ArrowRightLeft,
  AtSign,
  Bell,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  Dumbbell,
  Edit3,
  FileDown,
  FolderPlus,
  Lock,
  Mail,
  MapPin,
  Megaphone,
  MessageSquare,
  Package,
  Phone,
  Printer,
  QrCode,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Settings2,
  Share2,
  Shield,
  Trash2,
  UserPlus,
  Users,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { DIFFICULTY_LABELS, tLabel } from '../../i18n/translations';
import {
  checkCoachUsernameAvailability,
  deleteCoachGroup,
  deleteCoachingLink,
  ensureOrGetCoachCode,
  fetchLinkedAthleteData,
  generateSafeId,
  isValidCoachUsernameFormat,
  normalizeCoachUsername,
  respondToCoachJoinRequest,
  saveCoachGroup,
  sendAthleteCoachReminder,
  sendCoachMessage,
  updateCoachCodeConfig,
  updateCoachingLink,
} from '../../services/firestoreService';
import {
  CoachAssignment,
  CoachingLink,
  CoachJoinRequest,
  DifficultyLevel,
} from '../../types/ironlog';
import { describeWorkoutMuscles } from '../../utils/calculations';
import { formatAppError } from '../../utils/errorMessages';
import { exportCoachQrPosterPdf } from '../../utils/pdfExport';
import { NumericInput } from '../common/NumericInput';
import { AthleteProgressModal } from './AthleteProgressModal';
import { CoachTeamView } from './CoachTeamView';
import { CustomCourseModal } from './CustomCourseModal';
import { GymAccountsView } from './GymAccountsView';
import { PlayerOnboardingMigrationModal } from './PlayerOnboardingMigrationModal';
import { AthleteBundle, resolveAthleteTodayStatus } from './coachHelpers';

type RosterStatusFilter = 'all' | 'active' | 'pending' | 'attention' | 'archived';
type CoachConsoleTab = 'roster' | 'accounts' | 'team';

export const CoachDashboardView: React.FC = () => {
  const {
    firebaseUser,
    isLocalDeviceMode,
    profile,
    isCoach,
    isAdmin,
    coachPlatformActive,
    coachPermissions,
    claimMyCoachUsername,
    language,
    t,
    allExercises,
    coachGroups,
    coachRoster,
    coachJoinRequests,
    coachTeamMembers,
    coachAssignments,
    coachMessages,
    coachProfileCode,
    gymSubscriptions,
    requestedCoachTab,
    clearRequestedCoachTab,
    setActiveSection,
    registerBackHandler,
    openCoachChat,
    signOutUser,
    showToast,
  } = useApp();

  const isAr = language === 'ar';
  const [requiredUsernameDraft, setRequiredUsernameDraft] = useState(profile?.coachUsername || '');
  const [requiredUsernameStatus, setRequiredUsernameStatus] = useState<
    'idle' | 'invalid' | 'checking' | 'available' | 'taken'
  >('idle');
  const [claimingUsername, setClaimingUsername] = useState(false);

  const allowedTabs = useMemo<CoachConsoleTab[]>(() => {
    const tabs: CoachConsoleTab[] = [];
    if (coachPermissions.manageAthletes || coachPermissions.manageCourses) tabs.push('roster');
    if (coachPermissions.manageFinance) tabs.push('accounts');
    if (coachPermissions.manageTeam) tabs.push('team');
    return tabs;
  }, [coachPermissions]);

  const [coachTab, setCoachTab] = useState<CoachConsoleTab>('roster');

  useEffect(() => {
    if (requestedCoachTab && allowedTabs.includes(requestedCoachTab)) {
      setCoachTab(requestedCoachTab);
      clearRequestedCoachTab();
    }
  }, [requestedCoachTab, allowedTabs, clearRequestedCoachTab]);

  useEffect(() => {
    if (allowedTabs.length > 0 && !allowedTabs.includes(coachTab)) {
      setCoachTab(allowedTabs[0]);
    }
  }, [allowedTabs, coachTab]);

  useEffect(() => {
    if (profile?.coachUsername || isLocalDeviceMode || isAdmin) return;
    const clean = normalizeCoachUsername(requiredUsernameDraft);
    if (!clean) {
      setRequiredUsernameStatus('idle');
      return;
    }
    if (!isValidCoachUsernameFormat(clean)) {
      setRequiredUsernameStatus('invalid');
      return;
    }
    let cancelled = false;
    setRequiredUsernameStatus('checking');
    const timer = window.setTimeout(() => {
      void checkCoachUsernameAvailability(clean, firebaseUser?.uid).then((ok) => {
        if (!cancelled) setRequiredUsernameStatus(ok ? 'available' : 'taken');
      });
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [requiredUsernameDraft, profile?.coachUsername, isLocalDeviceMode, isAdmin, firebaseUser?.uid]);

  const [selectedGroupId, setSelectedGroupId] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<RosterStatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Modals
  const [migrationModalTab, setMigrationModalTab] = useState<'register' | 'migrate' | null>(null);
  const [groupOpen, setGroupOpen] = useState(false);
  const [announceOpen, setAnnounceOpen] = useState(false);
  const [masterQrOpen, setMasterQrOpen] = useState(false);
  const [masterQrDataUrl, setMasterQrDataUrl] = useState('');
  const [masterGymNameDraft, setMasterGymNameDraft] = useState('');
  const [savingMasterGym, setSavingMasterGym] = useState(false);
  const [exportingQrPdf, setExportingQrPdf] = useState(false);
  const [qrLink, setQrLink] = useState<CoachingLink | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [customCourseTarget, setCustomCourseTarget] = useState<CoachingLink | null>(null);

  // Live athlete data bundles (for Today's Workouts + Completed Today + Full Progress)
  const [athleteBundles, setAthleteBundles] = useState<Record<string, AthleteBundle>>({});
  const [refreshingBundles, setRefreshingBundles] = useState(false);

  // Progress Inspector modal state
  const [inspectLink, setInspectLink] = useState<CoachingLink | null>(null);
  const [inspectLoading, setInspectLoading] = useState(false);

  // Group inline editing
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [editingGroupName, setEditingGroupName] = useState('');

  // New Group form
  const [grpName, setGrpName] = useState('');
  const [grpDesc, setGrpDesc] = useState('');

  // Broadcast announcement
  const [annText, setAnnText] = useState('');
  const [annGroupId, setAnnGroupId] = useState('all');
  const [sendingAnn, setSendingAnn] = useState(false);

  // Per-card Delete & Bulk Pending Cleanup
  const [confirmDeleteCardId, setConfirmDeleteCardId] = useState<string | null>(null);
  const [deletingCardId, setDeletingCardId] = useState<string | null>(null);
  const [confirmClearPending, setConfirmClearPending] = useState(false);
  const [clearingPending, setClearingPending] = useState(false);
  const [respondingRequestId, setRespondingRequestId] = useState<string | null>(null);

  // Quick Edit Athlete Modal
  const [quickEditLink, setQuickEditLink] = useState<CoachingLink | null>(null);
  const [qeName, setQeName] = useState('');
  const [qePhone, setQePhone] = useState('');
  const [qeGroupId, setQeGroupId] = useState('');
  const [qeLevel, setQeLevel] = useState<DifficultyLevel>('intermediate');
  const [qeWeeklyTarget, setQeWeeklyTarget] = useState(4);
  const [qeGoalSummary, setQeGoalSummary] = useState('');
  const [qePrivateNotes, setQePrivateNotes] = useState('');
  const [qeNeedsAttention, setQeNeedsAttention] = useState(false);
  const [savingQuickEdit, setSavingQuickEdit] = useState(false);

  // Quick Reminder Modal (Today's Workout / Custom)
  const [reminderTarget, setReminderTarget] = useState<CoachingLink | null>(null);
  const [remMode, setRemMode] = useState<'workout' | 'custom'>('workout');
  const [remCustomText, setRemCustomText] = useState('');
  const [sendingRem, setSendingRem] = useState(false);

  const [nowMs] = useState(() => Date.now());
  const fiveDaysMs = 5 * 24 * 60 * 60 * 1000;

  // Register open Coach modals with Back & Escape
  const hasAnyModal =
    Boolean(migrationModalTab) ||
    groupOpen ||
    announceOpen ||
    masterQrOpen ||
    Boolean(qrLink) ||
    Boolean(inspectLink) ||
    Boolean(customCourseTarget) ||
    Boolean(quickEditLink) ||
    Boolean(reminderTarget);

  useEffect(() => {
    if (!hasAnyModal) return;
    const closeTopModal = () => {
      if (reminderTarget) setReminderTarget(null);
      else if (quickEditLink) setQuickEditLink(null);
      else if (customCourseTarget) setCustomCourseTarget(null);
      else if (inspectLink) setInspectLink(null);
      else if (qrLink) setQrLink(null);
      else if (masterQrOpen) setMasterQrOpen(false);
      else if (announceOpen) setAnnounceOpen(false);
      else if (groupOpen) setGroupOpen(false);
      else if (migrationModalTab) setMigrationModalTab(null);
    };
    const unreg = registerBackHandler(closeTopModal);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeTopModal();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      unreg();
      window.removeEventListener('keydown', onKey);
    };
  }, [
    hasAnyModal,
    reminderTarget,
    quickEditLink,
    customCourseTarget,
    inspectLink,
    qrLink,
    masterQrOpen,
    announceOpen,
    groupOpen,
    migrationModalTab,
    registerBackHandler,
  ]);

  const activeAthleteUidsKey = useMemo(
    () =>
      coachRoster
        .filter((l) => l.status === 'active' && Boolean(l.athleteUid))
        .map((l) => l.athleteUid)
        .sort()
        .join(','),
    [coachRoster]
  );

  const loadAllActiveBundles = useCallback(async () => {
    if (!firebaseUser || !isCoach) return;
    const targets = coachRoster.filter(
      (l) => l.status === 'active' && Boolean(l.athleteUid)
    );
    if (targets.length === 0) return;

    setRefreshingBundles(true);
    try {
      const results = await Promise.allSettled(
        targets.map(async (link) => {
          const bundle = await fetchLinkedAthleteData(link.athleteUid, firebaseUser.uid);
          return { uid: link.athleteUid, bundle };
        })
      );
      const nextMap: Record<string, AthleteBundle> = {};
      for (const r of results) {
        if (r.status === 'fulfilled') {
          nextMap[r.value.uid] = r.value.bundle;
        }
      }
      if (Object.keys(nextMap).length > 0) {
        setAthleteBundles((prev) => ({ ...prev, ...nextMap }));
      }
    } finally {
      setRefreshingBundles(false);
    }
  }, [firebaseUser, isCoach, coachRoster]);

  useEffect(() => {
    void loadAllActiveBundles();
  }, [activeAthleteUidsKey, firebaseUser?.uid, isCoach]);

  const latestAssignmentByAthlete = useMemo(() => {
    const map = new Map<string, CoachAssignment>();
    for (const a of coachAssignments) {
      if (!a.athleteUid || a.status === 'archived') continue;
      if (!map.has(a.athleteUid)) {
        map.set(a.athleteUid, a);
      }
    }
    return map;
  }, [coachAssignments]);

  const unreadByAthlete = useMemo(() => {
    const map = new Map<string, number>();
    for (const m of coachMessages) {
      if (!m.read && m.senderId !== firebaseUser?.uid && m.athleteUid) {
        map.set(m.athleteUid, (map.get(m.athleteUid) || 0) + 1);
      }
    }
    return map;
  }, [coachMessages, firebaseUser?.uid]);

  const getJoinUrl = (code: string) => {
    if (typeof window === 'undefined') return `?join=${code}`;
    const origin = window.location.origin;
    if (!origin || origin === 'null' || origin.startsWith('file:')) {
      return `https://form.fitness/?join=${code}`;
    }
    return `${origin}/?join=${code}`;
  };

  useEffect(() => {
    if (!qrLink) {
      setQrDataUrl('');
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(getJoinUrl(qrLink.inviteCode), {
      width: 240,
      margin: 2,
      color: { dark: '#0F0F11', light: '#FFFFFF' },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [qrLink]);

  useEffect(() => {
    if (!masterQrOpen || !coachProfileCode) {
      return;
    }
    setMasterGymNameDraft(coachProfileCode.gymName || '');
    let cancelled = false;
    QRCode.toDataURL(getJoinUrl(coachProfileCode.coachCode), {
      width: 340,
      margin: 2,
      color: { dark: '#0F0F11', light: '#FFFFFF' },
    })
      .then((url) => {
        if (!cancelled) setMasterQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setMasterQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [masterQrOpen, coachProfileCode]);

  const teamStats = useMemo(() => {
    const nonArchived = coachRoster.filter((l) => l.status !== 'archived');
    const active = nonArchived.filter((l) => l.status === 'active');

    let todayScheduledCount = 0;
    let completedTodayCount = 0;
    for (const l of active) {
      const bundle = l.athleteUid ? athleteBundles[l.athleteUid] : undefined;
      const latestAsgn = l.athleteUid ? latestAssignmentByAthlete.get(l.athleteUid) : undefined;
      const todayInfo = resolveAthleteTodayStatus(bundle, latestAsgn);
      if (todayInfo.hasScheduledToday) todayScheduledCount += 1;
      if (todayInfo.completedToday) completedTodayCount += 1;
    }

    const attentionList = active.filter((l) => {
      if (l.needsAttention) return true;
      if (!l.lastSessionAt) return false;
      return nowMs - new Date(l.lastSessionAt).getTime() > fiveDaysMs;
    });

    const adherenceVals = active
      .map((l) => l.recentAdherencePct)
      .filter((v): v is number => typeof v === 'number');
    const avgAdherence =
      adherenceVals.length > 0
        ? Math.round(adherenceVals.reduce((a, b) => a + b, 0) / adherenceVals.length)
        : null;

    return {
      total: nonArchived.length,
      activeCount: active.length,
      pendingCount: nonArchived.filter((l) => l.status === 'pending').length,
      archivedCount: coachRoster.filter((l) => l.status === 'archived').length,
      todayScheduledCount,
      completedTodayCount,
      attentionCount: attentionList.length,
      avgAdherence,
    };
  }, [coachRoster, athleteBundles, latestAssignmentByAthlete, nowMs, fiveDaysMs]);

  const filteredRoster = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return coachRoster.filter((l) => {
      if (statusFilter === 'archived') {
        if (l.status !== 'archived') return false;
      } else {
        if (l.status === 'archived') return false;
        if (statusFilter === 'active' && l.status !== 'active') return false;
        if (statusFilter === 'pending' && l.status !== 'pending') return false;
        if (statusFilter === 'attention') {
          const overdue =
            l.status === 'active' &&
            Boolean(l.lastSessionAt) &&
            nowMs - new Date(l.lastSessionAt!).getTime() > fiveDaysMs;
          if (!l.needsAttention && !overdue) return false;
        }
      }
      if (selectedGroupId !== 'all' && l.groupId !== selectedGroupId) return false;
      if (q) {
        const hay =
          `${l.athleteName} ${l.athleteEmail || ''} ${l.athletePhone || ''} ${l.gymName || ''} ${l.inviteCode} ${l.goalSummary || ''} ${l.assignedProgramName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [coachRoster, selectedGroupId, statusFilter, searchQuery, nowMs, fiveDaysMs]);

  const pendingJoinRequests = useMemo(
    () => coachJoinRequests.filter((r) => r.status === 'pending'),
    [coachJoinRequests]
  );

  const handledJoinRequests = useMemo(
    () =>
      coachJoinRequests
        .filter((r) => r.status === 'accepted' || r.status === 'rejected')
        .slice(0, 6),
    [coachJoinRequests]
  );

  const handleRespondJoinRequest = async (
    req: CoachJoinRequest,
    decision: 'accepted' | 'rejected'
  ) => {
    setRespondingRequestId(req.id);
    try {
      await respondToCoachJoinRequest(req, decision);
      showToast(
        decision === 'accepted'
          ? isAr
            ? `تم قبول انضمام ${req.athleteName} في الكورس والمتابعة الشخصية`
            : `Accepted ${req.athleteName} for course & personal coaching`
          : isAr
            ? `تم رفض طلب ${req.athleteName}`
            : `Declined join request from ${req.athleteName}`,
        decision === 'accepted' ? 'success' : 'info'
      );
    } catch (err) {
      showToast(formatAppError(err, language, t.common.errorGeneric), 'error');
    } finally {
      setRespondingRequestId(null);
    }
  };

  if (!isCoach) {
    return (
      <div className="py-16 text-center space-y-3 bg-white dark:bg-[#17171A] border border-neutral-200/80 dark:border-white/[0.07] rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.03)] dark:shadow-none p-6">
        <p className="text-sm text-neutral-500">
          {language === 'ar'
            ? 'هذه الواجهة مخصصة لحسابات المدربين فقط.'
            : 'This workspace is strictly reserved for Coach accounts.'}
        </p>
        <button
          type="button"
          onClick={() => setActiveSection('dashboard')}
          className="min-h-[44px] px-5 rounded-xl bg-emerald-600 text-white text-xs font-semibold cursor-pointer"
        >
          {t.nav.dashboard}
        </button>
      </div>
    );
  }

  if (!isAdmin && !coachPlatformActive) {
    return (
      <div className="py-14 px-6 text-center space-y-4 bg-white dark:bg-[#17171A] border border-rose-500/35 rounded-3xl max-w-xl mx-auto">
        <div className="w-12 h-12 rounded-2xl bg-rose-500/12 text-rose-500 flex items-center justify-center mx-auto">
          <Lock className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-bold text-rose-600 dark:text-rose-400">
          {isAr ? 'اشتراك حساب المدرب منتهي أو موقوف' : 'Coach Subscription Expired or Suspended'}
        </h2>
        <p className="text-xs text-neutral-600 dark:text-neutral-300 leading-relaxed">
          {isAr
            ? 'تجديد اشتراك المدربين يتم يدوياً حصراً من قِبل المطور وإدارة المنصة. تواصل مع الإدارة لتجديد اشتراكك وتفعيل لوحة المدرب.'
            : 'Coach subscriptions are renewed manually by platform administration only. Please contact management to renew and reactivate your Coach console.'}
        </p>
        {profile?.coachSubscriptionEndsAt && (
          <p className="text-xs font-mono text-neutral-500">
            {isAr ? 'تاريخ الانتهاء المسجل:' : 'Recorded end date:'} {profile.coachSubscriptionEndsAt}
          </p>
        )}
      </div>
    );
  }

  if (allowedTabs.length === 0) {
    return (
      <div className="py-16 text-center space-y-3 bg-white dark:bg-[#17171A] border border-neutral-200/80 dark:border-white/[0.07] rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.03)] dark:shadow-none p-6">
        <Shield className="w-8 h-8 text-emerald-500 mx-auto" />
        <p className="text-sm font-semibold">
          {isAr
            ? 'جميع أقسام لوحة الكابتن مخفية حالياً حسب تخصيص صلاحياتك.'
            : 'All Coach modules are currently hidden in your permissions settings.'}
        </p>
        <p className="text-xs text-neutral-500 max-w-md mx-auto">
          {isAr
            ? 'يمكنك تفعيل صلاحيات اللاعبين، الكورسات، الحسابات أو الفريق من الإعدادات في أي وقت.'
            : 'Enable Athlete Roster, Courses, Gym Finance, or Team modules anytime in Profile Settings.'}
        </p>
        <button
          type="button"
          onClick={() => setActiveSection('profile')}
          className="min-h-[44px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
        >
          <Settings2 className="w-4 h-4" />
          {isAr ? 'فتح صلاحيات المدرب بالإعدادات' : 'Open Coach Permissions'}
        </button>
      </div>
    );
  }

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !grpName.trim()) return;
    try {
      await saveCoachGroup(
        firebaseUser.uid,
        {
          id: generateSafeId('grp'),
          name: grpName.trim(),
          description: grpDesc.trim(),
        },
        false
      );
      setGrpName('');
      setGrpDesc('');
      setGroupOpen(false);
      showToast(t.common.savedSuccess);
    } catch (err) {
      showToast(formatAppError(err, language, t.common.errorGeneric), 'error');
    }
  };

  const handleSaveGroupRename = async (groupId: string, description: string) => {
    if (!firebaseUser || !editingGroupName.trim()) return;
    try {
      await saveCoachGroup(
        firebaseUser.uid,
        { id: groupId, name: editingGroupName.trim(), description },
        true
      );
      setEditingGroupId(null);
      setEditingGroupName('');
      showToast(t.common.savedSuccess);
    } catch (err) {
      showToast(formatAppError(err, language, t.common.errorGeneric), 'error');
    }
  };

  const handleDeleteGroup = async (groupId: string) => {
    try {
      await deleteCoachGroup(groupId);
      if (selectedGroupId === groupId) setSelectedGroupId('all');
      showToast(t.common.savedSuccess);
    } catch (err) {
      showToast(formatAppError(err, language, t.common.errorGeneric), 'error');
    }
  };

  const handleSendAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !annText.trim()) return;
    setSendingAnn(true);
    try {
      const targets = coachRoster.filter(
        (l) => l.status === 'active' && l.athleteUid && (annGroupId === 'all' || l.groupId === annGroupId)
      );
      for (const target of targets) {
        await sendCoachMessage({
          coachId: firebaseUser.uid,
          athleteUid: target.athleteUid,
          groupId: annGroupId !== 'all' ? annGroupId : undefined,
          senderId: firebaseUser.uid,
          senderName: profile?.displayName || (language === 'ar' ? 'الكابتن' : 'Coach'),
          senderRole: 'coach',
          type: 'announcement',
          text: annText.trim(),
        });
      }
      setAnnText('');
      setAnnounceOpen(false);
      showToast(t.common.savedSuccess);
    } catch (err) {
      showToast(formatAppError(err, language, t.common.errorGeneric), 'error');
    } finally {
      setSendingAnn(false);
    }
  };

  const openInspector = async (link: CoachingLink) => {
    setInspectLink(link);
    if (!link.athleteUid || !firebaseUser) return;
    setInspectLoading(true);
    try {
      const res = await fetchLinkedAthleteData(link.athleteUid, firebaseUser.uid);
      setAthleteBundles((prev) => ({ ...prev, [link.athleteUid]: res }));
    } catch (err) {
      showToast(formatAppError(err, language, t.common.errorGeneric), 'error');
    } finally {
      setInspectLoading(false);
    }
  };

  const copyCode = (code: string) => {
    try {
      navigator.clipboard?.writeText(code);
      showToast(language === 'ar' ? 'تم نسخ رمز الدعوة' : 'Invite code copied');
    } catch {
      // ignore
    }
  };

  const handleCopyInviteLink = (link: CoachingLink) => {
    try {
      navigator.clipboard?.writeText(getJoinUrl(link.inviteCode));
      showToast(t.apex.shareInviteLink);
    } catch {
      showToast(t.common.errorGeneric, 'error');
    }
  };

  const handleShareInviteMessage = async (link: CoachingLink) => {
    const coachDisplay = profile?.displayName || (language === 'ar' ? 'الكابتن' : 'Coach');
    const url = getJoinUrl(link.inviteCode);
    const shareBody =
      language === 'ar'
        ? `انضم إلى تدريبي على تطبيق FORM مع ${coachDisplay}.\nرمز الربط: ${link.inviteCode}\nالرابط المباشر: ${url}`
        : `Join my training roster on FORM with ${coachDisplay}.\nInvite Code: ${link.inviteCode}\nDirect Link: ${url}`;
    try {
      if (typeof navigator !== 'undefined' && navigator.share) {
        await navigator.share({
          title: `FORM — ${link.inviteCode}`,
          text: shareBody,
          url,
        });
        return;
      }
      navigator.clipboard?.writeText(shareBody);
      showToast(t.common.savedSuccess);
    } catch {
      try {
        navigator.clipboard?.writeText(shareBody);
        showToast(t.common.savedSuccess);
      } catch {
        // user cancelled share
      }
    }
  };

  const handleOpenMasterQr = async () => {
    if (!firebaseUser) return;
    setMasterQrOpen(true);
    if (!coachProfileCode) {
      try {
        await ensureOrGetCoachCode(
          firebaseUser.uid,
          profile?.displayName || (language === 'ar' ? 'الكابتن' : 'Coach'),
          language
        );
      } catch (err) {
        showToast(formatAppError(err, language, t.common.errorGeneric), 'error');
      }
    }
  };

  const handleSaveMasterGymName = async () => {
    if (!coachProfileCode) return;
    setSavingMasterGym(true);
    try {
      await updateCoachCodeConfig(coachProfileCode.coachCode, {
        gymName: masterGymNameDraft.trim() || (language === 'ar' ? 'القاعة الرياضية' : 'FORM Gym Hall'),
        coachName: profile?.displayName || coachProfileCode.coachName,
      });
      showToast(t.common.savedSuccess);
    } catch (err) {
      showToast(formatAppError(err, language, t.common.errorGeneric), 'error');
    } finally {
      setSavingMasterGym(false);
    }
  };

  const handleExportMasterQrPdf = async () => {
    if (!coachProfileCode || !masterQrDataUrl) return;
    setExportingQrPdf(true);
    try {
      await exportCoachQrPosterPdf({
        coachDoc: coachProfileCode,
        qrDataUrl: masterQrDataUrl,
        joinUrl: getJoinUrl(coachProfileCode.coachCode),
        language,
      });
      showToast(
        language === 'ar' ? 'تم تحميل بوستر الباركود PDF للطباعة' : 'Printable QR poster PDF downloaded',
        'success'
      );
    } catch (err) {
      showToast(formatAppError(err, language, t.common.errorGeneric), 'error');
    } finally {
      setExportingQrPdf(false);
    }
  };

  const handleDeleteCardLink = async (link: CoachingLink) => {
    setDeletingCardId(link.id);
    try {
      await deleteCoachingLink(link.id);
      if (inspectLink?.id === link.id) setInspectLink(null);
      if (customCourseTarget?.id === link.id) setCustomCourseTarget(null);
      setConfirmDeleteCardId(null);
      showToast(isAr ? `تم حذف «${link.athleteName}» من القائمة` : `Removed ${link.athleteName}`);
    } catch (err) {
      showToast(formatAppError(err, language, t.common.errorGeneric), 'error');
    } finally {
      setDeletingCardId(null);
    }
  };

  const handleClearAllPending = async () => {
    const pendingList = coachRoster.filter((l) => l.status === 'pending' && !l.athleteUid);
    if (pendingList.length === 0) {
      setConfirmClearPending(false);
      return;
    }
    setClearingPending(true);
    try {
      await Promise.all(pendingList.map((l) => deleteCoachingLink(l.id)));
      setConfirmClearPending(false);
      showToast(
        isAr
          ? `تم حذف ${pendingList.length} دعوة بانتظار الربط`
          : `Removed ${pendingList.length} pending invite${pendingList.length === 1 ? '' : 's'}`
      );
    } catch (err) {
      showToast(formatAppError(err, language, t.common.errorGeneric), 'error');
    } finally {
      setClearingPending(false);
    }
  };

  const openQuickEditModal = (link: CoachingLink) => {
    setQuickEditLink(link);
    setQeName(link.athleteName || '');
    setQePhone(link.athletePhone || '');
    setQeGroupId(link.groupId || '');
    setQeLevel(link.experienceLevel || 'intermediate');
    setQeWeeklyTarget(link.weeklyTarget || 4);
    setQeGoalSummary(link.goalSummary || '');
    setQePrivateNotes(link.privateNotes || '');
    setQeNeedsAttention(Boolean(link.needsAttention));
  };

  const handleSaveQuickEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickEditLink) return;
    setSavingQuickEdit(true);
    try {
      const updates: Partial<CoachingLink> = {
        athleteName: qeName.trim() || quickEditLink.athleteName,
        athletePhone: qePhone.trim(),
        groupId: qeGroupId,
        experienceLevel: qeLevel,
        weeklyTarget: Math.max(1, Math.min(14, Math.round(qeWeeklyTarget || 4))),
        goalSummary: qeGoalSummary.trim(),
        privateNotes: qePrivateNotes.trim(),
        needsAttention: qeNeedsAttention,
      };
      await updateCoachingLink(quickEditLink.id, updates);
      if (inspectLink?.id === quickEditLink.id) {
        setInspectLink({ ...inspectLink, ...updates });
      }
      setQuickEditLink(null);
      showToast(t.common.savedSuccess);
    } catch (err) {
      showToast(formatAppError(err, language, t.common.errorGeneric), 'error');
    } finally {
      setSavingQuickEdit(false);
    }
  };

  const handleToggleArchiveCard = async (link: CoachingLink) => {
    const nextStatus: CoachingLink['status'] =
      link.status === 'archived' ? (link.athleteUid ? 'active' : 'pending') : 'archived';
    try {
      await updateCoachingLink(link.id, { status: nextStatus });
      if (inspectLink?.id === link.id) {
        setInspectLink({ ...inspectLink, status: nextStatus });
      }
      showToast(t.common.savedSuccess);
    } catch (err) {
      showToast(formatAppError(err, language, t.common.errorGeneric), 'error');
    }
  };

  const openQuickReminderModal = (link: CoachingLink) => {
    setReminderTarget(link);
    setRemMode('workout');
    setRemCustomText('');
  };

  const handleSendQuickReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !reminderTarget?.athleteUid) return;
    const coachDisplay = profile?.displayName || (isAr ? 'الكابتن' : 'Coach');
    const bundle = athleteBundles[reminderTarget.athleteUid];
    const latestAsgn = latestAssignmentByAthlete.get(reminderTarget.athleteUid);
    const todayInfo = resolveAthleteTodayStatus(bundle, latestAsgn);

    setSendingRem(true);
    try {
      if (remMode === 'workout') {
        const wName = todayInfo.todayWorkout?.name || todayInfo.todaySchedule?.workoutName;
        const muscles = todayInfo.todayWorkout
          ? describeWorkoutMuscles(todayInfo.todayWorkout.exercises, allExercises)
          : null;
        if (todayInfo.hasScheduledToday && wName) {
          const muscleSuffixAr = muscles?.labelAr ? ` — العضلات المستهدفة: ${muscles.labelAr}` : '';
          const muscleSuffixEn = muscles?.labelEn ? ` — Target muscles: ${muscles.labelEn}` : '';
          const countSuffixAr = muscles?.exerciseCount ? ` (${muscles.exerciseCount} تمارين)` : '';
          const countSuffixEn = muscles?.exerciseCount ? ` (${muscles.exerciseCount} exercises)` : '';
          await sendAthleteCoachReminder({
            coachId: firebaseUser.uid,
            coachName: coachDisplay,
            athleteUid: reminderTarget.athleteUid,
            type: 'scheduled_workout',
            titleAr: `تذكير تمرين اليوم: ${wName}`,
            titleEn: `Today's Workout: ${wName}`,
            messageAr: `الكابتن ${coachDisplay}: جدولك اليوم هو «${wName}»${muscleSuffixAr}${countSuffixAr}. جاهز نبدأ؟`,
            messageEn: `Coach ${coachDisplay}: today's session is "${wName}"${muscleSuffixEn}${countSuffixEn}. Ready to train?`,
          });
        } else if (todayInfo.isRestDayToday) {
          await sendAthleteCoachReminder({
            coachId: firebaseUser.uid,
            coachName: coachDisplay,
            athleteUid: reminderTarget.athleteUid,
            type: 'scheduled_workout',
            titleAr: 'جدول اليوم: يوم راحة واستشفاء',
            titleEn: "Today's Schedule: Rest & Recovery",
            messageAr: `الكابتن ${coachDisplay}: اليوم مخصص للراحة والاستشفاء العضلي حسب جدولك.`,
            messageEn: `Coach ${coachDisplay}: today is your scheduled rest & recovery day.`,
          });
        } else {
          await sendAthleteCoachReminder({
            coachId: firebaseUser.uid,
            coachName: coachDisplay,
            athleteUid: reminderTarget.athleteUid,
            type: 'checkin_reminder',
            titleAr: 'تذكير بالتمرين والمتابعة',
            titleEn: 'Training Check-In Reminder',
            messageAr: `الكابتن ${coachDisplay} يذكّرك بتسجيل تمرينك اليوم والالتزام بالجدول.`,
            messageEn: `Coach ${coachDisplay}: remember to log your workout today and stay on track.`,
          });
        }
      } else {
        const cleanMsg = remCustomText.trim();
        if (!cleanMsg) {
          setSendingRem(false);
          return;
        }
        await sendAthleteCoachReminder({
          coachId: firebaseUser.uid,
          coachName: coachDisplay,
          athleteUid: reminderTarget.athleteUid,
          type: 'checkin_reminder',
          titleAr: `رسالة وتذكير من ${coachDisplay}`,
          titleEn: `Reminder from ${coachDisplay}`,
          messageAr: cleanMsg,
          messageEn: cleanMsg,
          chatText: cleanMsg,
        });
      }
      setReminderTarget(null);
      setRemCustomText('');
      showToast(
        isAr
          ? `تم إرسال التنبيه إلى ${reminderTarget.athleteName}`
          : `Reminder sent to ${reminderTarget.athleteName}`
      );
    } catch (err) {
      showToast(formatAppError(err, language, t.common.errorGeneric), 'error');
    } finally {
      setSendingRem(false);
    }
  };

  const permissionBadgeLabel =
    coachPermissions.mode === 'coach_only'
      ? isAr
        ? 'وضع: مدرب تدريب فقط'
        : 'Mode: Training Coach'
      : coachPermissions.mode === 'coach_owner'
        ? isAr
          ? 'وضع: مدرب + مالك قاعة'
          : 'Mode: Coach & Gym Owner'
        : isAr
          ? 'وضع: صلاحيات مخصصة'
          : 'Mode: Custom Access';

  return (
    <div className="space-y-6">
      {/* Header & Top Action Bar (Distinct Coach Amber-Gold Identity) */}
      <div className="bg-gradient-to-br from-[#FFFDF7] via-[#FAF6EA] to-amber-50/60 dark:from-[#1A1712] dark:via-[#171512] dark:to-[#1F1A11] border border-amber-500/30 dark:border-amber-500/25 rounded-3xl shadow-[0_2px_10px_rgba(0,0,0,0.03)] dark:shadow-none p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-neutral-500">
            <span className="font-bold text-amber-700 dark:text-amber-400">
              {coachProfileCode?.gymName || (isAr ? 'واجهة المدرب المستقلة' : 'Coach Command Center')}
            </span>
            <span aria-hidden="true">·</span>
            <span>{permissionBadgeLabel}</span>
            {!isAdmin && profile?.coachSubscriptionEndsAt && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-[11px] text-neutral-500">
                  {isAr ? 'صلاحية الاشتراك حتى' : 'Active until'} {profile.coachSubscriptionEndsAt}
                </span>
              </>
            )}
          </div>
          <h1 className="text-2xl font-bold tracking-tight">{t.apex.coachDashboardTitle}</h1>
          <p className="text-xs sm:text-sm text-neutral-600 dark:text-neutral-400">
            {isAr
              ? 'واجهة خاصة بالمدرب لإدارة المتدربين، قبول طلبات الانضمام، إرسال الكورسات وتنظيم الفريق.'
              : 'Dedicated Coach workspace for athletes, join requests, custom courses & coaching staff.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setActiveSection('supplements')}
            className="min-h-[40px] px-3.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Package className="w-4 h-4" />
            {t.nav.supplements}
          </button>
          {coachPermissions.manageQr && (
            <button
              type="button"
              onClick={() => void handleOpenMasterQr()}
              className="min-h-[40px] px-3.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <QrCode className="w-4 h-4" />
              {isAr ? 'باركود القاعة' : 'Printable Gym QR'}
            </button>
          )}
          {coachTab === 'roster' && (
            <>
              <button
                type="button"
                onClick={() => void loadAllActiveBundles()}
                disabled={refreshingBundles}
                className="min-h-[40px] px-3 rounded-xl border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 text-emerald-500 ${refreshingBundles ? 'animate-spin' : ''}`}
                />
                {t.apex.coachRefreshStatus}
              </button>
              {coachPermissions.manageBroadcasts && (
                <button
                  type="button"
                  onClick={() => setAnnounceOpen(true)}
                  className="min-h-[40px] px-3 rounded-xl border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Megaphone className="w-3.5 h-3.5 text-amber-500" />
                  {t.apex.sendAnnouncement}
                </button>
              )}
              {coachPermissions.manageAthletes && (
                <>
                  <button
                    type="button"
                    onClick={() => setGroupOpen(true)}
                    className="min-h-[40px] px-3 rounded-xl border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <FolderPlus className="w-3.5 h-3.5 text-emerald-500" />
                    {t.apex.createGroupBtn}
                  </button>
                  <button
                    type="button"
                    onClick={() => setMigrationModalTab('migrate')}
                    className="min-h-[40px] px-3 rounded-xl border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <ArrowRightLeft className="w-3.5 h-3.5 text-emerald-500" />
                    {isAr ? 'نقل القدامى' : 'Migrate Old'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setMigrationModalTab('register')}
                    className="min-h-[40px] px-4.5 rounded-full bg-[#141416] hover:bg-neutral-800 text-[#FAF7F0] dark:bg-[#F5F0E6] dark:hover:bg-white dark:text-[#111113] text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <UserPlus className="w-4 h-4" />
                    {isAr ? 'تسجيل ودعوة لاعب' : 'Register / Invite Player'}
                  </button>
                </>
              )}
            </>
          )}
          <button
            type="button"
            onClick={() => setActiveSection('profile')}
            className="min-h-[40px] px-3 rounded-xl border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            title={isAr ? 'تخصيص الصلاحيات' : 'Customize Permissions'}
          >
            <Settings2 className="w-3.5 h-3.5 text-neutral-500" />
            <span>{isAr ? 'الصلاحيات' : 'Permissions'}</span>
          </button>
        </div>
      </div>

      {/* Coach Section Mode Switcher (Strictly Gated by CoachPermissions) */}
      <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-2xl bg-white dark:bg-[#17171A] border border-neutral-200 dark:border-neutral-800">
        {(coachPermissions.manageAthletes || coachPermissions.manageCourses) && (
          <button
            type="button"
            onClick={() => setCoachTab('roster')}
            className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
              coachTab === 'roster'
                ? 'bg-amber-600 text-white'
                : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>{isAr ? 'المتدربون والكورسات' : 'Athletes & Training'}</span>
            <span className="font-mono text-[11px] opacity-85 tabular-nums">({teamStats.total})</span>
          </button>
        )}
        {coachPermissions.manageFinance && (
          <button
            type="button"
            onClick={() => setCoachTab('accounts')}
            className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
              coachTab === 'accounts'
                ? 'bg-amber-600 text-white'
                : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100'
            }`}
          >
            <Wallet className="w-4 h-4" />
            <span>{isAr ? 'اشتراكات القاعة واللاعبين' : 'Gym Subscriptions'}</span>
            <span className="font-mono text-[11px] opacity-85 tabular-nums">
              ({gymSubscriptions.length})
            </span>
          </button>
        )}
        {coachPermissions.manageTeam && (
          <button
            type="button"
            onClick={() => setCoachTab('team')}
            className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
              coachTab === 'team'
                ? 'bg-amber-600 text-white'
                : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100'
            }`}
          >
            <Shield className="w-4 h-4" />
            <span>{isAr ? 'فريق المدربين والفنيين' : 'Team & Staff'}</span>
            <span className="font-mono text-[11px] opacity-85 tabular-nums">
              ({coachTeamMembers.length})
            </span>
          </button>
        )}
      </div>

      {!isLocalDeviceMode && !isAdmin && isCoach && !profile?.coachUsername ? (
        <section className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-5 space-y-3">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
              <AtSign className="w-4 h-4" />
              {isAr ? 'اختر اسم مستخدم للكابتن (إجباري)' : 'Choose Your Coach @username (Required)'}
            </h2>
            <p className="text-xs text-neutral-600 dark:text-neutral-300">
              {isAr
                ? 'يلزم تحديد يوزر فريد حتى يتمكن المتدربون من إيجادك وإرسال طلبات الاشتراك.'
                : 'Set a unique @username so athletes can find you and send join requests.'}
            </p>
          </div>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const clean = normalizeCoachUsername(requiredUsernameDraft);
              if (!isValidCoachUsernameFormat(clean)) {
                showToast(
                  isAr ? 'استخدم 3-30 حرفاً (a-z, 0-9, _).' : 'Use 3-30 chars (a-z, 0-9, _).',
                  'error'
                );
                return;
              }
              setClaimingUsername(true);
              try {
                await claimMyCoachUsername(clean, {
                  gymName: coachProfileCode?.gymName,
                });
                showToast(t.common.savedSuccess);
              } catch (err) {
                const msg = (err as Error)?.message || '';
                showToast(
                  msg === 'USERNAME_TAKEN'
                    ? isAr
                      ? 'هذا اليوزر مستخدم مسبقاً.'
                      : 'Username already taken.'
                    : formatAppError(err, language, t.common.errorGeneric),
                  'error'
                );
              } finally {
                setClaimingUsername(false);
              }
            }}
            className="flex flex-col sm:flex-row gap-2.5"
          >
            <div className="relative flex-1">
              <AtSign className="w-4 h-4 text-emerald-500 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
              <input
                type="text"
                required
                dir="ltr"
                value={requiredUsernameDraft}
                onChange={(e) => setRequiredUsernameDraft(e.target.value)}
                placeholder="coach_ali"
                className="w-full min-h-[44px] ps-9 pe-3 rounded-xl bg-white dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 font-mono text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={claimingUsername || requiredUsernameStatus === 'taken' || requiredUsernameStatus === 'invalid'}
              className="min-h-[44px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer shrink-0"
            >
              {claimingUsername ? t.common.loading : isAr ? 'تأكيد اليوزر' : 'Claim Username'}
            </button>
          </form>
          {requiredUsernameStatus === 'available' && (
            <p className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400">
              {isAr ? `متاح: @${normalizeCoachUsername(requiredUsernameDraft)}` : `Available: @${normalizeCoachUsername(requiredUsernameDraft)}`}
            </p>
          )}
          {requiredUsernameStatus === 'taken' && (
            <p className="text-[11px] text-rose-500">
              {isAr ? 'محجوز لمدرب آخر.' : 'Already taken.'}
            </p>
          )}
          {requiredUsernameStatus === 'invalid' && (
            <p className="text-[11px] text-rose-500">
              {isAr ? 'حروف إنجليزية صغيرة وأرقام و _ فقط (3-30).' : 'Lowercase letters, numbers, or _ (3-30).'}
            </p>
          )}
        </section>
      ) : coachTab === 'accounts' && coachPermissions.manageFinance ? (
        <div key="coach-tab-accounts">
          <GymAccountsView onOpenMigrationModal={(tab) => setMigrationModalTab(tab)} />
        </div>
      ) : coachTab === 'team' && coachPermissions.manageTeam ? (
        <div key="coach-tab-team">
          <CoachTeamView />
        </div>
      ) : (
        <div key="coach-tab-roster" className="space-y-6">

          {/* Concise Offline / Online Coach Network Card */}
          {isLocalDeviceMode ? (
            <section
              role="alert"
              className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <p className="text-sm font-semibold text-rose-700 dark:text-rose-300">
                {isAr
                  ? 'أنت غير متصل بالإنترنت، سجل الدخول للاتصال'
                  : 'You are offline. Sign in to connect.'}
              </p>
              <button
                type="button"
                onClick={() => void signOutUser()}
                className="min-h-[40px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold shrink-0 cursor-pointer"
              >
                {isAr ? 'تسجيل الدخول' : 'Sign In'}
              </button>
            </section>
          ) : (
            <section className="rounded-2xl border border-emerald-500/30 bg-emerald-500/8 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                    {isAr ? 'شبكة المدرب متصلة' : 'Coach Connected'}
                  </span>
                  {profile?.coachUsername && (
                    <span className="px-2 py-0.5 rounded-md bg-white dark:bg-[#0F0F11] border border-emerald-500/35 font-mono text-xs font-bold text-emerald-600 dark:text-emerald-400">
                      @{profile.coachUsername}
                    </span>
                  )}
                  {coachProfileCode?.coachCode && (
                    <span className="px-2 py-0.5 rounded-md bg-white dark:bg-[#0F0F11] border border-emerald-500/35 font-mono text-xs font-bold text-emerald-700 dark:text-emerald-300">
                      {coachProfileCode.coachCode}
                    </span>
                  )}
                </div>
                <p className="text-xs text-neutral-600 dark:text-neutral-300">
                  {isAr
                    ? 'يجدك اللاعبون بالاسم أو @اليوزر أو باركود القاعة.'
                    : 'Athletes can find you by name, @username, or QR.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {coachProfileCode?.coachCode && (
                  <>
                    <button
                      type="button"
                      onClick={() => copyCode(coachProfileCode.coachCode)}
                      className="min-h-[38px] px-3 rounded-xl bg-white dark:bg-[#17171A] border border-emerald-500/35 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5 text-emerald-500" />
                      {isAr ? 'نسخ الكود' : 'Copy Code'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        try {
                          navigator.clipboard?.writeText(getJoinUrl(coachProfileCode.coachCode));
                          showToast(t.apex.shareInviteLink);
                        } catch {
                          showToast(t.common.errorGeneric, 'error');
                        }
                      }}
                      className="min-h-[38px] px-3 rounded-xl bg-white dark:bg-[#17171A] border border-emerald-500/35 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Share2 className="w-3.5 h-3.5 text-emerald-500" />
                      {isAr ? 'نسخ الرابط' : 'Copy Link'}
                    </button>
                  </>
                )}
                {coachPermissions.manageQr && (
                  <button
                    type="button"
                    onClick={() => void handleOpenMasterQr()}
                    className="min-h-[38px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    {isAr ? 'الباركود' : 'QR'}
                  </button>
                )}
              </div>
            </section>
          )}

          {/* Incoming Join Requests (Course & Personal Coaching Only) */}
          {(pendingJoinRequests.length > 0 || handledJoinRequests.length > 0) && (
            <section className="bg-white dark:bg-[#17171A] border border-emerald-500/30 dark:border-emerald-500/25 rounded-2xl p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-bold">
                      {isAr ? 'طلبات الانضمام للكورس والمتابعة' : 'Join Requests (Course & Personal)'}
                    </h2>
                    {pendingJoinRequests.length > 0 && (
                      <span className="text-xs font-semibold text-amber-600 dark:text-amber-400 font-mono tabular-nums">
                        · {pendingJoinRequests.length} {isAr ? 'بانتظار الموافقة' : 'pending'}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    {isAr
                      ? 'عند القبول يشترك المتدرب بالكورس والنظام الشخصي فقط.'
                      : 'Accepted athletes subscribe to your course & personal plan only.'}
                  </p>
                </div>
              </div>

              {pendingJoinRequests.length > 0 && (
                <div className="space-y-2.5">
                  {pendingJoinRequests.map((req) => {
                    const isBusy = respondingRequestId === req.id;
                    return (
                      <div
                        key={req.id}
                        className="p-4 rounded-xl bg-emerald-500/6 border border-emerald-500/30 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5"
                      >
                        <div className="space-y-1.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                            <h3 className="text-sm font-bold">{req.athleteName}</h3>
                            <span className="text-xs font-mono text-neutral-600 dark:text-neutral-300 inline-flex items-center gap-1" dir="ltr">
                              <Mail className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                              {req.athleteEmail}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-500 dark:text-neutral-400">
                            <span className="inline-flex items-center gap-1 font-medium text-neutral-700 dark:text-neutral-300">
                              <Building2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                              {req.gymName}
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="w-3.5 h-3.5 shrink-0" />
                              {isAr ? req.governorateAr : req.governorateEn}
                            </span>
                            {req.requestedAtIso && (
                              <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                                <Clock className="w-3.5 h-3.5 shrink-0" />
                                {new Date(req.requestedAtIso).toLocaleString(
                                  isAr ? 'ar-IQ' : 'en-US',
                                  { dateStyle: 'medium', timeStyle: 'short' }
                                )}
                              </span>
                            )}
                          </div>
                          {req.note && (
                            <p className="text-xs text-neutral-700 dark:text-neutral-300 bg-white/80 dark:bg-[#0F0F11] rounded-lg px-3 py-1.5 border border-neutral-200/70 dark:border-white/[0.06]">
                              {req.note}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleRespondJoinRequest(req, 'accepted')}
                            className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Check className="w-4 h-4" />
                            {isAr ? 'قبول الاشتراك' : 'Accept Request'}
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleRespondJoinRequest(req, 'rejected')}
                            className="min-h-[44px] px-4 rounded-xl border border-rose-500/35 bg-rose-500/8 hover:bg-rose-500/15 disabled:opacity-50 text-rose-700 dark:text-rose-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <XCircle className="w-4 h-4" />
                            {isAr ? 'رفض' : 'Decline'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {handledJoinRequests.length > 0 && (
                <div className="pt-2 border-t border-neutral-200/80 dark:border-neutral-800 space-y-1.5">
                  <p className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
                    {isAr ? 'سجل الطلبات السابقة' : 'Recent Decisions'}
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {handledJoinRequests.map((req) => (
                      <div
                        key={req.id}
                        className="px-3 py-2 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200/70 dark:border-white/[0.06] flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold truncate">{req.athleteName}</p>
                          <p className="text-[11px] text-neutral-500 truncate" dir="ltr">
                            {req.athleteEmail}
                          </p>
                        </div>
                        <span
                          className={`text-[11px] font-semibold shrink-0 ${
                            req.status === 'accepted'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {req.status === 'accepted'
                            ? isAr
                              ? 'تم القبول'
                              : 'Accepted'
                            : isAr
                              ? 'مرفوض'
                              : 'Declined'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}
          {/* 4-Column Live KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white dark:bg-[#17171A] border border-neutral-200/80 dark:border-white/[0.07] rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.03)] dark:shadow-none p-4 space-y-1">
          <p className="text-xs text-neutral-500">{t.apex.athleteRoster}</p>
          <p className="text-2xl font-bold font-mono tabular-nums">{teamStats.total}</p>
          <p className="text-[11px] text-neutral-500 font-mono tabular-nums">
            {teamStats.activeCount} {t.apex.statusActive} · {teamStats.pendingCount}{' '}
            {t.apex.statusPending}
          </p>
        </div>

        <div className="bg-white dark:bg-[#17171A] border border-neutral-200/80 dark:border-white/[0.07] rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.03)] dark:shadow-none p-4 space-y-1">
          <p className="text-xs text-neutral-500">{t.apex.coachKpiTodayScheduled}</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
            {teamStats.todayScheduledCount}
          </p>
          <p className="text-[11px] text-neutral-500">{t.apex.coachTodayScheduled}</p>
        </div>

        <div className="bg-white dark:bg-[#17171A] border border-neutral-200/80 dark:border-white/[0.07] rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.03)] dark:shadow-none p-4 space-y-1">
          <p className="text-xs text-neutral-500">{t.apex.coachKpiCompletedToday}</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-emerald-500">
            {teamStats.completedTodayCount}
          </p>
          <p className="text-[11px] text-neutral-500 font-mono tabular-nums">
            {teamStats.todayScheduledCount > 0
              ? `${Math.min(100, Math.round((teamStats.completedTodayCount / teamStats.todayScheduledCount) * 100))}%`
              : '—'}
          </p>
        </div>

        <div className="bg-white dark:bg-[#17171A] border border-neutral-200/80 dark:border-white/[0.07] rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.03)] dark:shadow-none p-4 space-y-1">
          <p className="text-xs text-neutral-500">{t.apex.needsAttention}</p>
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-2xl font-bold font-mono tabular-nums text-amber-500">
              {teamStats.attentionCount}
            </p>
            {teamStats.avgAdherence !== null && (
              <span className="text-xs font-mono tabular-nums text-neutral-500">
                {teamStats.avgAdherence}% {t.apex.adherenceLabel}
              </span>
            )}
          </div>
          <p className="text-[11px] text-neutral-500">{t.apex.adherenceLabel}</p>
        </div>
      </section>

      {/* Search + Status Filter + Squad Filter Toolbar */}
      <section className="space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-neutral-400 absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t.apex.searchAthletesPlaceholder}
              className="w-full min-h-[42px] ps-10 pe-3.5 rounded-xl bg-white dark:bg-[#17171A] border border-neutral-200 dark:border-neutral-800 text-xs"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {coachPermissions.manageAthletes && teamStats.pendingCount > 0 && (
              confirmClearPending ? (
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-rose-500/10 border border-rose-500/35">
                  <span className="text-[11px] font-semibold text-rose-600 dark:text-rose-300">
                    {isAr ? `حذف ${teamStats.pendingCount} معلّق؟` : `Delete ${teamStats.pendingCount} pending?`}
                  </span>
                  <button
                    type="button"
                    disabled={clearingPending}
                    onClick={() => void handleClearAllPending()}
                    className="min-h-[30px] px-2.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-semibold cursor-pointer"
                  >
                    {clearingPending ? '...' : t.common.delete}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearPending(false)}
                    className="min-h-[30px] px-2 rounded-lg text-[11px] text-neutral-600 dark:text-neutral-300 cursor-pointer"
                  >
                    {t.common.cancel}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClearPending(true)}
                  className="min-h-[36px] px-3 rounded-xl border border-rose-500/35 bg-rose-500/8 hover:bg-rose-500/15 text-rose-600 dark:text-rose-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {isAr ? `حذف المعلّقين (${teamStats.pendingCount})` : `Clear Pending (${teamStats.pendingCount})`}
                </button>
              )
            )}
            <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-white dark:bg-[#17171A] border border-neutral-200 dark:border-neutral-800">
              {(
                [
                  ['all', `${t.apex.statusAll} (${teamStats.total})`],
                  ['active', `${t.apex.statusActive} (${teamStats.activeCount})`],
                  ['pending', `${t.apex.statusPending} (${teamStats.pendingCount})`],
                  ['attention', `${t.apex.needsAttention} (${teamStats.attentionCount})`],
                  ['archived', `${t.apex.statusArchived} (${teamStats.archivedCount})`],
                ] as [RosterStatusFilter, string][]
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setStatusFilter(key)}
                  className={`min-h-[34px] px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    statusFilter === key
                      ? 'bg-emerald-600 text-white'
                      : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Group Filter Bar */}
        {coachGroups.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedGroupId('all')}
              className={`min-h-[36px] px-3.5 rounded-xl text-xs font-medium border cursor-pointer whitespace-nowrap ${
                selectedGroupId === 'all'
                  ? 'bg-emerald-600 border-emerald-500 text-white'
                  : 'bg-white dark:bg-[#17171A] border-neutral-200 dark:border-neutral-800'
              }`}
            >
              {t.common.all} ({teamStats.total})
            </button>
            {coachGroups.map((g) => (
              <div key={g.id} className="inline-flex items-center gap-1">
                {editingGroupId === g.id ? (
                  <div className="inline-flex items-center gap-1 bg-white dark:bg-[#17171A] border border-emerald-500 rounded-xl px-2 py-1">
                    <input
                      type="text"
                      value={editingGroupName}
                      onChange={(e) => setEditingGroupName(e.target.value)}
                      className="w-32 bg-transparent text-xs focus:outline-none"
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={() => handleSaveGroupRename(g.id, g.description)}
                      className="p-1 text-emerald-500 cursor-pointer"
                      aria-label={t.common.save}
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingGroupId(null)}
                      className="p-1 text-neutral-400 cursor-pointer"
                      aria-label={t.common.cancel}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => setSelectedGroupId(g.id)}
                      className={`min-h-[36px] px-3.5 rounded-xl text-xs font-medium border cursor-pointer whitespace-nowrap ${
                        selectedGroupId === g.id
                          ? 'bg-emerald-600 border-emerald-500 text-white'
                          : 'bg-white dark:bg-[#17171A] border-neutral-200 dark:border-neutral-800'
                      }`}
                    >
                      {g.name}
                    </button>
                    {coachPermissions.manageAthletes && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingGroupId(g.id);
                            setEditingGroupName(g.name);
                          }}
                          className="p-1.5 text-neutral-400 hover:text-emerald-500 cursor-pointer"
                          aria-label={t.common.edit}
                        >
                          <Edit3 className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteGroup(g.id)}
                          className="p-1.5 text-neutral-400 hover:text-red-500 cursor-pointer"
                          aria-label={t.common.delete}
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </>
                    )}
                  </>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Athlete Roster Grid */}
      {filteredRoster.length === 0 ? (
        <div className="py-14 text-center bg-white dark:bg-[#17171A] border border-dashed border-neutral-300 dark:border-neutral-800 rounded-2xl px-4 space-y-4">
          <Users className="w-8 h-8 text-neutral-400 mx-auto" />
          <p className="text-sm text-neutral-600 dark:text-neutral-400 max-w-md mx-auto">
            {coachRoster.length === 0
              ? language === 'ar'
                ? 'لا يوجد لاعبون مسجلون بعد. اطبع باركود الكابتن ليقوم اللاعبون بمسحه من داخل التطبيق أو أنشئ رمز دعوة خاص.'
                : 'No athletes registered yet. Print your Coach QR poster for athletes to scan inside the app, or create an invite link.'
              : t.common.noResults}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            {coachRoster.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedGroupId('all');
                  setStatusFilter('all');
                }}
                className="min-h-[44px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                {isAr ? 'مسح الفلاتر وعرض الكل' : 'Reset Filters & Show All'}
              </button>
            )}
            {coachPermissions.manageQr && (
              <button
                type="button"
                onClick={() => void handleOpenMasterQr()}
                className="min-h-[44px] px-5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                <QrCode className="w-4 h-4" />
                {isAr ? 'باركود الكابتن (للطباعة)' : 'Printable Coach QR'}
              </button>
            )}
            {coachPermissions.manageAthletes && (
              <>
                <button
                  type="button"
                  onClick={() => setMigrationModalTab('migrate')}
                  className="min-h-[44px] px-5 rounded-xl border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
                >
                  <ArrowRightLeft className="w-4 h-4 text-emerald-500" />
                  {isAr ? 'نقل اللاعبين القدامى' : 'Migrate Old Players'}
                </button>
                <button
                  type="button"
                  onClick={() => setMigrationModalTab('register')}
                  className="min-h-[44px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
                >
                  <UserPlus className="w-4 h-4" />
                  {isAr ? 'إنشاء دعوة لمتدرب' : 'Invite Trainee'}
                </button>
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredRoster.map((link) => {
            const overdue =
              link.status === 'active' &&
              Boolean(link.lastSessionAt) &&
              nowMs - new Date(link.lastSessionAt!).getTime() > fiveDaysMs;
            const grp = coachGroups.find((g) => g.id === link.groupId);
            const unreadCount = link.athleteUid ? unreadByAthlete.get(link.athleteUid) || 0 : 0;

            const bundle = link.athleteUid ? athleteBundles[link.athleteUid] : undefined;
            const latestAsgn = link.athleteUid
              ? latestAssignmentByAthlete.get(link.athleteUid)
              : undefined;
            const todayInfo = resolveAthleteTodayStatus(bundle, latestAsgn);
            const activeCourseTitle =
              todayInfo.activeProgram?.name || link.assignedProgramName || '';
            const todayMuscles = todayInfo.todayWorkout
              ? describeWorkoutMuscles(todayInfo.todayWorkout.exercises, allExercises)
              : null;

            return (
              <div
                key={link.id}
                className="bg-white dark:bg-[#17171A] border border-neutral-200/80 dark:border-white/[0.07] rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.03)] dark:shadow-none p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  {/* Card Header */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-base font-bold truncate">{link.athleteName}</h3>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-neutral-500 mt-0.5">
                        <span
                          className={`font-semibold ${
                            link.status === 'active'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : link.status === 'archived'
                                ? 'text-neutral-500'
                                : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {link.status === 'active'
                            ? t.apex.statusActive
                            : link.status === 'archived'
                              ? t.apex.statusArchived
                              : t.apex.statusPending}
                        </span>
                        {link.experienceLevel && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{tLabel(DIFFICULTY_LABELS[link.experienceLevel], language)}</span>
                          </>
                        )}
                        {grp && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{grp.name}</span>
                          </>
                        )}
                        {link.athletePhone && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 font-mono tabular-nums" dir="ltr">
                              <Phone className="w-3 h-3" />
                              {link.athletePhone}
                            </span>
                          </>
                        )}
                      </div>
                      {(link.athleteEmail || link.gymName || link.joinedAtIso) && (
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-neutral-500 dark:text-neutral-400 mt-1">
                          {link.athleteEmail && (
                            <span className="inline-flex items-center gap-1 font-mono" dir="ltr">
                              <Mail className="w-3 h-3 text-emerald-500 shrink-0" />
                              {link.athleteEmail}
                            </span>
                          )}
                          {link.gymName && (
                            <span className="inline-flex items-center gap-1">
                              <Building2 className="w-3 h-3 text-emerald-500 shrink-0" />
                              {link.gymName}
                            </span>
                          )}
                          {link.joinedAtIso && (
                            <span className="inline-flex items-center gap-1 tabular-nums">
                              <Calendar className="w-3 h-3 shrink-0" />
                              {new Date(link.joinedAtIso).toLocaleString(
                                isAr ? 'ar-IQ' : 'en-US',
                                { dateStyle: 'medium', timeStyle: 'short' }
                              )}
                            </span>
                          )}
                        </div>
                      )}
                      {(link.needsAttention || overdue) && link.status === 'active' && (
                        <p className="text-xs font-semibold text-amber-500 inline-flex items-center gap-1 mt-1">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          {overdue ? t.apex.missedSessions : t.apex.needsAttention}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {coachPermissions.manageQr && (
                        <>
                          <button
                            type="button"
                            onClick={() => copyCode(link.inviteCode)}
                            className="min-h-[34px] px-2.5 rounded-lg bg-neutral-100 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 font-mono text-[11px] inline-flex items-center gap-1.5 cursor-pointer"
                            title={language === 'ar' ? 'نسخ الرمز' : 'Copy Code'}
                          >
                            <span>{link.inviteCode}</span>
                            <Copy className="w-3 h-3 text-neutral-400" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setQrLink(link)}
                            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg bg-neutral-100 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 hover:border-emerald-500 cursor-pointer"
                            title={t.apex.coachInviteQrLinkBtn}
                            aria-label={t.apex.coachInviteQrLinkBtn}
                          >
                            <QrCode className="w-3.5 h-3.5 text-emerald-500" />
                          </button>
                        </>
                      )}
                      {coachPermissions.manageAthletes && (
                        <>
                          <button
                            type="button"
                            onClick={() => openQuickEditModal(link)}
                            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg bg-neutral-100 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 hover:border-emerald-500 text-neutral-600 dark:text-neutral-300 cursor-pointer"
                            title={t.apex.editAthleteInfo}
                            aria-label={t.apex.editAthleteInfo}
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmDeleteCardId((prev) => (prev === link.id ? null : link.id))
                            }
                            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg bg-neutral-100 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 hover:border-rose-500/50 hover:text-rose-500 text-neutral-500 cursor-pointer"
                            title={t.common.delete}
                            aria-label={t.common.delete}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Inline 2-step Delete Confirmation */}
                  {confirmDeleteCardId === link.id && (
                    <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-rose-700 dark:text-rose-300">
                        {isAr
                          ? `حذف «${link.athleteName}» نهائياً من قائمة المدرب؟`
                          : `Delete "${link.athleteName}" from your roster?`}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={deletingCardId === link.id}
                          onClick={() => void handleDeleteCardLink(link)}
                          className="min-h-[32px] px-3 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold cursor-pointer"
                        >
                          {deletingCardId === link.id ? '...' : t.common.delete}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteCardId(null)}
                          className="min-h-[32px] px-2.5 rounded-lg border border-neutral-300 dark:border-neutral-700 cursor-pointer"
                        >
                          {t.common.cancel}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Active Course + Today's Scheduled vs Completed Preview */}
                  {link.status === 'active' && link.athleteUid ? (
                    <div className="p-3.5 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 space-y-2 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-neutral-800 dark:text-neutral-200 truncate flex items-center gap-1.5">
                          <Dumbbell className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                          <span className="truncate">
                            {activeCourseTitle || t.apex.coachNoProgramAssigned}
                          </span>
                        </span>
                        {todayInfo.completedToday ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {t.apex.coachDoneTodayBadge}
                          </span>
                        ) : todayInfo.isRestDayToday ? (
                          <span className="text-[11px] text-neutral-500 shrink-0">
                            {t.apex.coachRestDayToday}
                          </span>
                        ) : todayInfo.hasScheduledToday ? (
                          <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400 shrink-0">
                            {t.apex.coachNotDoneTodayBadge}
                          </span>
                        ) : null}
                      </div>

                      {todayInfo.completedToday && todayInfo.todaySessions[0] && (
                        <div className="space-y-1">
                          <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                            {todayInfo.todaySessions[0].workoutName} ·{' '}
                            {todayInfo.todaySessions[0].totalSets} {t.common.sets}
                          </p>
                          <p className="text-[11px] text-neutral-500 truncate">
                            {todayInfo.todaySessions[0].exercises
                              .map((ex) =>
                                language === 'ar' ? ex.exerciseNameAr : ex.exerciseNameEn
                              )
                              .join(' · ')}
                          </p>
                        </div>
                      )}

                      {!todayInfo.completedToday && todayInfo.hasScheduledToday && (
                        <div className="space-y-1">
                          <p className="text-[11px] font-medium text-neutral-700 dark:text-neutral-300">
                            {t.apex.coachTodayScheduled}:{' '}
                            {todayInfo.todayWorkout?.name || todayInfo.todaySchedule?.workoutName}
                            {todayMuscles && (isAr ? todayMuscles.labelAr : todayMuscles.labelEn)
                              ? ` · (${isAr ? todayMuscles.labelAr : todayMuscles.labelEn})`
                              : ''}
                          </p>
                          {todayInfo.todayWorkout && todayInfo.todayWorkout.exercises.length > 0 && (
                            <p className="text-[11px] text-neutral-500 truncate">
                              {todayInfo.todayWorkout.exercises
                                .slice(0, 4)
                                .map((ex) =>
                                  language === 'ar' ? ex.exerciseNameAr : ex.exerciseNameEn
                                )
                                .join(' · ')}
                              {todayInfo.todayWorkout.exercises.length > 4
                                ? ` (+${todayInfo.todayWorkout.exercises.length - 4})`
                                : ''}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="p-3 rounded-xl bg-amber-500/8 border border-amber-500/25 space-y-1.5 text-xs text-amber-800 dark:text-amber-300">
                      <p className="font-semibold">
                        {link.status === 'archived'
                          ? isAr
                            ? 'هذا الملف مؤرشف حالياً. يمكنك استعادته أو حذفه نهائياً.'
                            : 'This athlete link is archived. You can restore or permanently delete it.'
                          : isAr
                            ? 'دعوة بانتظار قبول المتدرب من حسابه الفعلي'
                            : 'Invite pending — waiting for the trainee to accept from their real account'}
                      </p>
                      {link.status !== 'archived' && (
                        <p className="text-[11px] opacity-90">
                          {isAr
                            ? 'لا يمكن إرسال كورس أو متابعة التمارين قبل أن يفتح المتدرب التطبيق على جهازه ويدخل رمز الدعوة.'
                            : 'Courses and workout tracking are unlocked only after the trainee connects using this invite code on their device.'}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Quick Numeric Strip */}
                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-neutral-100 dark:border-neutral-800/80 text-xs font-mono tabular-nums">
                    <div>
                      <span className="text-[10px] font-sans text-neutral-500 block">
                        {t.dashboard.totalSessions}
                      </span>
                      <strong>
                        {bundle ? bundle.sessions.length : link.completedSessionsCount || 0}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[10px] font-sans text-neutral-500 block">
                        {language === 'ar' ? 'آخر تمرين' : 'Last Session'}
                      </span>
                      <strong>
                        {bundle?.sessions[0]?.completedAt || link.lastSessionAt
                          ? new Date(
                              bundle?.sessions[0]?.completedAt || link.lastSessionAt!
                            ).toLocaleDateString(language === 'ar' ? 'ar-EG' : 'en-US', {
                              month: 'short',
                              day: 'numeric',
                            })
                          : '—'}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[10px] font-sans text-neutral-500 block">
                        {t.dashboard.recentPRs}
                      </span>
                      <strong className="truncate block font-sans text-[11px]">
                        {link.recentPrText || '—'}
                      </strong>
                    </div>
                  </div>
                </div>

                {/* Bottom Action Strip */}
                <div className="flex flex-wrap items-center gap-2 pt-2.5 border-t border-neutral-200 dark:border-neutral-800">
                  {link.status === 'active' && Boolean(link.athleteUid) ? (
                    <>
                      {coachPermissions.manageCourses && (
                        <button
                          type="button"
                          onClick={() => setCustomCourseTarget(link)}
                          className="min-h-[40px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Send className="w-3.5 h-3.5 rtl:-scale-x-100" />
                          {activeCourseTitle
                            ? isAr
                              ? 'تعديل / إرسال كورس'
                              : 'Edit / Send Course'
                            : t.apex.coachCustomCourseBtn}
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => openInspector(link)}
                        className="min-h-[40px] px-3.5 rounded-xl border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <ClipboardCheck className="w-3.5 h-3.5 text-emerald-500" />
                        {t.apex.coachFullProgressBtn}
                      </button>
                    </>
                  ) : (
                    coachPermissions.manageQr && (
                      <>
                        <button
                          type="button"
                          onClick={() => setQrLink(link)}
                          className="min-h-[40px] px-3.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Share2 className="w-3.5 h-3.5" />
                          {t.apex.coachInviteQrLinkBtn}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleShareInviteMessage(link)}
                          className="min-h-[40px] px-3.5 rounded-xl border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5 text-emerald-500" />
                          {isAr ? 'مشاركة الدعوة' : 'Share Invite'}
                        </button>
                      </>
                    )
                  )}

                  {link.athleteUid && (
                    <>
                      <button
                        type="button"
                        onClick={() => openQuickReminderModal(link)}
                        className="min-h-[40px] px-3 rounded-xl border border-amber-500/40 bg-amber-500/8 hover:bg-amber-500/15 text-amber-700 dark:text-amber-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        title={isAr ? 'إرسال تذكير أو تنبيه للاعب' : 'Send Reminder'}
                      >
                        <Bell className="w-3.5 h-3.5" />
                        <span>{isAr ? 'تنبيه' : 'Notify'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => openCoachChat(link.athleteUid)}
                        className="min-h-[40px] px-3 rounded-xl border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>{t.nav.messaging}</span>
                        {unreadCount > 0 && (
                          <span className="font-mono font-bold text-emerald-500 tabular-nums">
                            ({unreadCount})
                          </span>
                        )}
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
        </div>
      )}

      {/* Permanent Printable Master Coach QR Modal */}
      {masterQrOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setMasterQrOpen(false)}
        >
          <div
            className="w-full max-w-md max-h-[92vh] overflow-y-auto bg-white dark:bg-[#17171A] border border-neutral-200/80 dark:border-white/[0.07] rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.03)] dark:shadow-none p-6 space-y-5 text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between text-start gap-3">
              <div>
                <h3 className="text-base font-bold">
                  {language === 'ar' ? 'باركود الكابتن الدائم (للطباعة)' : 'Permanent Printable Coach QR'}
                </h3>
                <p className="text-xs text-neutral-500 mt-0.5">
                  {language === 'ar'
                    ? 'اطبعه مرة واحدة وعلّقه في القاعة — أي لاعب يمسحه من داخل التطبيق يتسجل عندك مباشرة.'
                    : 'Print once and post in your gym — any athlete scanning it inside FORM joins your roster directly.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMasterQrOpen(false)}
                className="p-2 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                aria-label={t.common.close}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {coachProfileCode ? (
              <>
                <div className="flex items-center gap-2 text-start">
                  <input
                    type="text"
                    value={masterGymNameDraft}
                    onChange={(e) => setMasterGymNameDraft(e.target.value)}
                    placeholder={language === 'ar' ? 'اسم القاعة الرياضية' : 'Gym Name'}
                    className="flex-1 min-h-[38px] px-3 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-xs"
                  />
                  <button
                    type="button"
                    disabled={savingMasterGym}
                    onClick={() => void handleSaveMasterGymName()}
                    className="min-h-[38px] px-3 rounded-xl border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-xs font-semibold cursor-pointer"
                  >
                    {savingMasterGym ? '...' : t.common.save}
                  </button>
                </div>

                {masterQrDataUrl && (
                  <div className="bg-white p-4 rounded-2xl border-2 border-emerald-500/40 inline-block mx-auto space-y-2">
                    <p className="text-xs font-bold text-neutral-900">
                      {coachProfileCode.gymName || (language === 'ar' ? 'القاعة الرياضية' : 'FORM Gym')}
                    </p>
                    <img
                      src={masterQrDataUrl}
                      alt={`Coach QR ${coachProfileCode.coachCode}`}
                      className="w-56 h-56 block mx-auto"
                    />
                    <p className="text-[11px] font-semibold text-emerald-700">
                      {profile?.displayName || coachProfileCode.coachName}
                    </p>
                  </div>
                )}

                <div className="space-y-1">
                  <button
                    type="button"
                    onClick={() => copyCode(coachProfileCode.coachCode)}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-neutral-100 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 font-mono text-xl font-bold tracking-wider cursor-pointer"
                  >
                    <span>{coachProfileCode.coachCode}</span>
                    <Copy className="w-4 h-4 text-emerald-500" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={exportingQrPdf || !masterQrDataUrl}
                    onClick={() => void handleExportMasterQrPdf()}
                    className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <FileDown className="w-4 h-4" />
                    {exportingQrPdf
                      ? t.common.loading
                      : language === 'ar'
                        ? 'حفظ بوستر PDF للطباعة'
                        : 'Save Printable Poster PDF'}
                  </button>

                  {masterQrDataUrl && (
                    <a
                      href={masterQrDataUrl}
                      download={`FORM-Coach-QR-${coachProfileCode.coachCode}.png`}
                      className="min-h-[44px] px-4 rounded-xl border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                    >
                      <Printer className="w-4 h-4 text-emerald-500" />
                      {language === 'ar' ? 'تحميل صورة PNG' : 'Download PNG'}
                    </a>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    try {
                      navigator.clipboard?.writeText(getJoinUrl(coachProfileCode.coachCode));
                      showToast(t.apex.shareInviteLink);
                    } catch {
                      showToast(t.common.errorGeneric, 'error');
                    }
                  }}
                  className="w-full min-h-[40px] px-4 rounded-xl border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  {language === 'ar' ? 'نسخ رابط التسجيل المباشر' : 'Copy Direct Join Link'}
                </button>
              </>
            ) : (
              <div className="py-8 text-xs text-neutral-500">{t.common.loading}</div>
            )}
          </div>
        </div>
      )}

      {/* Unified Player Registration & Legacy Migration Modal */}
      {migrationModalTab && (
        <PlayerOnboardingMigrationModal
          initialTab={migrationModalTab}
          onClose={() => setMigrationModalTab(null)}
          onShowQr={(link) => {
            if (coachPermissions.manageQr) {
              setQrLink(link);
            }
          }}
        />
      )}

      {/* Share & QR Invite Modal */}
      {qrLink && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setQrLink(null)}
        >
          <div
            className="w-full max-w-md bg-white dark:bg-[#17171A] border border-neutral-200/80 dark:border-white/[0.07] rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.03)] dark:shadow-none p-6 space-y-5 text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between text-start">
              <div>
                <h3 className="text-base font-bold">{t.apex.shareQrTitle}</h3>
                <p className="text-xs text-neutral-500 mt-0.5">{qrLink.athleteName}</p>
              </div>
              <button
                type="button"
                onClick={() => setQrLink(null)}
                className="p-2 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                aria-label={t.common.close}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {qrDataUrl && (
              <div className="bg-white p-3.5 rounded-2xl border border-neutral-200 inline-block mx-auto">
                <img
                  src={qrDataUrl}
                  alt={`QR ${qrLink.inviteCode}`}
                  className="w-48 h-48 block"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <button
                type="button"
                onClick={() => copyCode(qrLink.inviteCode)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-neutral-100 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 font-mono text-xl font-bold tracking-wider cursor-pointer"
              >
                <span>{qrLink.inviteCode}</span>
                <Copy className="w-4 h-4 text-emerald-500" />
              </button>
              <p className="text-xs text-neutral-500 leading-relaxed">{t.apex.qrScanHint}</p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => handleCopyInviteLink(qrLink)}
                className="min-h-[44px] px-4 rounded-xl border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                {t.apex.shareInviteLink}
              </button>
              <button
                type="button"
                onClick={() => handleShareInviteMessage(qrLink)}
                className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5" />
                {t.apex.shareInviteText}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* New Group Modal */}
      {groupOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#17171A] border border-neutral-200/80 dark:border-white/[0.07] rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.03)] dark:shadow-none p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">{t.apex.createGroupBtn}</h3>
              <button
                type="button"
                onClick={() => setGroupOpen(false)}
                className="p-2 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateGroup} className="space-y-3">
              <input
                type="text"
                required
                value={grpName}
                onChange={(e) => setGrpName(e.target.value)}
                placeholder={
                  language === 'ar'
                    ? 'اسم المجموعة (مثال: فريق القوة)'
                    : 'Squad Name (e.g., Hypertrophy Squad)'
                }
                className="w-full min-h-[42px] px-3.5 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-sm"
              />
              <textarea
                rows={2}
                value={grpDesc}
                onChange={(e) => setGrpDesc(e.target.value)}
                placeholder={t.common.notes}
                className="w-full px-3.5 py-2 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-xs"
              />
              <button
                type="submit"
                className="w-full min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
              >
                {t.common.save}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Broadcast Announcement Modal */}
      {announceOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#17171A] border border-neutral-200/80 dark:border-white/[0.07] rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.03)] dark:shadow-none p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">{t.apex.sendAnnouncement}</h3>
              <button
                type="button"
                onClick={() => setAnnounceOpen(false)}
                className="p-2 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSendAnnouncement} className="space-y-3">
              <select
                value={annGroupId}
                onChange={(e) => setAnnGroupId(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-xs"
              >
                <option value="all">
                  {language === 'ar' ? 'جميع اللاعبين النشطين' : 'All Active Athletes'}
                </option>
                {coachGroups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
              <textarea
                rows={4}
                required
                value={annText}
                onChange={(e) => setAnnText(e.target.value)}
                placeholder={
                  language === 'ar'
                    ? 'اكتب التوجيه أو التعميم للاعبين...'
                    : 'Write your team announcement...'
                }
                className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-sm"
              />
              <button
                type="submit"
                disabled={sendingAnn}
                className="w-full min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
              >
                {sendingAnn ? t.common.loading : t.apex.sendAnnouncement}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Athlete Full Progress Inspector Modal */}
      {inspectLink && (
        <AthleteProgressModal
          link={inspectLink}
          loading={inspectLoading}
          athleteData={inspectLink.athleteUid ? athleteBundles[inspectLink.athleteUid] ?? null : null}
          latestAssignment={
            inspectLink.athleteUid
              ? latestAssignmentByAthlete.get(inspectLink.athleteUid) ?? null
              : null
          }
          coachGroups={coachGroups}
          onClose={() => setInspectLink(null)}
          onOpenCustomCourse={(targetLink) => {
            if (coachPermissions.manageCourses) {
              setCustomCourseTarget(targetLink);
            }
          }}
          onOpenQr={(targetLink) => {
            if (coachPermissions.manageQr) {
              setQrLink(targetLink);
            }
          }}
          onUpdateLinkLocal={(updated) => setInspectLink(updated)}
          onRemoveLinkLocal={() => setInspectLink(null)}
          onUpdateBundleLocal={(uid, nextBundle) =>
            setAthleteBundles((prev) => ({ ...prev, [uid]: nextBundle }))
          }
        />
      )}

      {/* Per-Athlete Custom Course Builder Modal */}
      {coachPermissions.manageCourses && customCourseTarget && (
        <CustomCourseModal
          link={customCourseTarget}
          existingAssignment={
            customCourseTarget.athleteUid
              ? latestAssignmentByAthlete.get(customCourseTarget.athleteUid) ?? null
              : coachAssignments.find(
                  (a) => a.linkId === customCourseTarget.id && a.status !== 'archived'
                ) ?? null
          }
          athleteBundle={
            customCourseTarget.athleteUid
              ? athleteBundles[customCourseTarget.athleteUid] ?? null
              : null
          }
          onClose={() => setCustomCourseTarget(null)}
          onAssigned={(assignedLink, assignedName) => {
            if (inspectLink?.id === assignedLink.id) {
              setInspectLink({ ...inspectLink, assignedProgramName: assignedName });
            }
            if (assignedLink.athleteUid && firebaseUser) {
              void fetchLinkedAthleteData(assignedLink.athleteUid, firebaseUser.uid)
                .then((res) =>
                  setAthleteBundles((prev) => ({ ...prev, [assignedLink.athleteUid]: res }))
                )
                .catch(() => {});
            }
          }}
        />
      )}

      {/* Quick Edit Athlete Modal */}
      {quickEditLink && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setQuickEditLink(null)}
        >
          <div
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white dark:bg-[#17171A] border border-neutral-200/80 dark:border-white/[0.07] rounded-2xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold">{t.apex.editAthleteInfo}</h3>
                <p className="text-xs font-mono text-neutral-500">{quickEditLink.inviteCode}</p>
              </div>
              <button
                type="button"
                onClick={() => setQuickEditLink(null)}
                className="p-2 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                aria-label={t.common.close}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveQuickEdit} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label className="text-[11px] text-neutral-500">{t.profile.displayName}</label>
                  <input
                    type="text"
                    required
                    value={qeName}
                    onChange={(e) => setQeName(e.target.value)}
                    className="w-full min-h-[40px] px-3 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] text-neutral-500">
                    {isAr ? 'رقم الهاتف' : 'Phone'}
                  </label>
                  <input
                    type="tel"
                    dir="ltr"
                    value={qePhone}
                    onChange={(e) => setQePhone(e.target.value)}
                    placeholder="0770..."
                    className="w-full min-h-[40px] px-3 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 font-mono text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="space-y-1">
                  <label className="text-[11px] text-neutral-500">
                    {isAr ? 'المجموعة' : 'Squad'}
                  </label>
                  <select
                    value={qeGroupId}
                    onChange={(e) => setQeGroupId(e.target.value)}
                    className="w-full min-h-[40px] px-2.5 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-xs"
                  >
                    <option value="">{isAr ? 'بدون مجموعة' : 'No squad'}</option>
                    {coachGroups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] text-neutral-500">{t.programs.level}</label>
                  <select
                    value={qeLevel}
                    onChange={(e) => setQeLevel(e.target.value as DifficultyLevel)}
                    className="w-full min-h-[40px] px-2.5 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-xs"
                  >
                    {(Object.keys(DIFFICULTY_LABELS) as DifficultyLevel[]).map((lv) => (
                      <option key={lv} value={lv}>
                        {tLabel(DIFFICULTY_LABELS[lv], language)}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] text-neutral-500">{t.profile.weeklyFreq}</label>
                  <NumericInput
                    min={1}
                    max={14}
                    fallbackValue={4}
                    value={qeWeeklyTarget}
                    onChange={setQeWeeklyTarget}
                    className="w-full min-h-[40px] px-3 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 font-mono text-xs tabular-nums"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] text-neutral-500">
                  {isAr ? 'الهدف التدريبي' : 'Goal Summary'}
                </label>
                <input
                  type="text"
                  value={qeGoalSummary}
                  onChange={(e) => setQeGoalSummary(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-xs"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] text-neutral-500">{t.apex.privateCoachNotes}</label>
                <textarea
                  rows={2}
                  value={qePrivateNotes}
                  onChange={(e) => setQePrivateNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-xs"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={qeNeedsAttention}
                    onChange={(e) => setQeNeedsAttention(e.target.checked)}
                    className="accent-amber-500"
                  />
                  {t.apex.needsAttention}
                </label>

                <button
                  type="button"
                  onClick={() => {
                    void handleToggleArchiveCard(quickEditLink);
                    setQuickEditLink(null);
                  }}
                  className="min-h-[34px] px-3 rounded-lg border border-neutral-200 dark:border-neutral-700 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {quickEditLink.status === 'archived' ? (
                    <>
                      <RotateCcw className="w-3.5 h-3.5 text-emerald-500" />
                      {t.apex.restoreLinkBtn}
                    </>
                  ) : (
                    <>
                      <Archive className="w-3.5 h-3.5" />
                      {t.apex.archiveLinkBtn}
                    </>
                  )}
                </button>
              </div>

              <button
                type="submit"
                disabled={savingQuickEdit}
                className="w-full min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
              >
                {savingQuickEdit ? t.common.loading : t.common.save}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Quick Reminder Modal (Today's Workout / Subscription / Custom) */}
      {reminderTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setReminderTarget(null)}
        >
          <div
            className="w-full max-w-md bg-white dark:bg-[#17171A] border border-neutral-200/80 dark:border-white/[0.07] rounded-2xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold flex items-center gap-2">
                  <Bell className="w-4 h-4 text-amber-500" />
                  {isAr ? 'إرسال تنبيه مباشر للاعب' : 'Send Direct Athlete Reminder'}
                </h3>
                <p className="text-xs text-neutral-500 mt-0.5">{reminderTarget.athleteName}</p>
              </div>
              <button
                type="button"
                onClick={() => setReminderTarget(null)}
                className="p-2 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                aria-label={t.common.close}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSendQuickReminder} className="space-y-3">
              <div className="grid grid-cols-1 gap-2">
                <button
                  type="button"
                  onClick={() => setRemMode('workout')}
                  className={`p-3 rounded-xl border text-start text-xs space-y-0.5 cursor-pointer transition-colors ${
                    remMode === 'workout'
                      ? 'bg-emerald-500/10 border-emerald-500 text-emerald-900 dark:text-emerald-200'
                      : 'bg-neutral-50 dark:bg-[#0F0F11] border-neutral-200 dark:border-neutral-800'
                  }`}
                >
                  <p className="font-bold">
                    {isAr ? 'تذكير بتمرين اليوم والعضلات المستهدفة' : "Today's Workout & Target Muscles"}
                  </p>
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                    {isAr
                      ? 'يرسل للاعب اسم حصته اليوم والعضلات المقررة في جدوله.'
                      : 'Notifies athlete of today’s workout name and targeted muscle groups.'}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setRemMode('custom')}
                  className={`p-3 rounded-xl border text-start text-xs space-y-0.5 cursor-pointer transition-colors ${
                    remMode === 'custom'
                      ? 'bg-emerald-500/10 border-emerald-500 text-emerald-900 dark:text-emerald-200'
                      : 'bg-neutral-50 dark:bg-[#0F0F11] border-neutral-200 dark:border-neutral-800'
                  }`}
                >
                  <p className="font-bold">{isAr ? 'رسالة تنبيه مخصصة' : 'Custom Reminder'}</p>
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                    {isAr
                      ? 'اكتب أي تنبيه أو توجيه سريع يظهر في إشعارات اللاعب ومحادثته.'
                      : 'Write a custom alert delivered to athlete notifications and chat.'}
                  </p>
                </button>
              </div>

              {remMode === 'custom' && (
                <textarea
                  rows={3}
                  required
                  value={remCustomText}
                  onChange={(e) => setRemCustomText(e.target.value)}
                  placeholder={
                    isAr
                      ? 'اكتب نص التنبيه للاعب (مثال: لا تنسَ تمرين الأرجل اليوم الساعة 6)...'
                      : 'Write reminder message...'
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-xs"
                />
              )}

              <button
                type="submit"
                disabled={sendingRem}
                className="w-full min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5 rtl:-scale-x-100" />
                {sendingRem ? t.common.loading : isAr ? 'إرسال التنبيه الآن' : 'Send Alert Now'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
