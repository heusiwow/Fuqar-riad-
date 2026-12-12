import React, { useCallback, useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  Archive,
  ArrowRightLeft,
  Bell,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  CreditCard,
  Dumbbell,
  Edit3,
  FileDown,
  FolderPlus,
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
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { DIFFICULTY_LABELS, tLabel } from '../../i18n/translations';
import {
  deleteCoachGroup,
  deleteCoachingLink,
  ensureOrGetCoachCode,
  fetchLinkedAthleteData,
  generateSafeId,
  saveCoachGroup,
  sendAthleteCoachReminder,
  sendCoachMessage,
  sendSubscriptionExpiryAlert,
  updateCoachCodeConfig,
  updateCoachingLink,
} from '../../services/firestoreService';
import { CoachAssignment, CoachingLink, DifficultyLevel, GymSubscriptionRecord } from '../../types/ironlog';
import { describeWorkoutMuscles, evaluateSubscriptionExpiry, getLocalDateKey } from '../../utils/calculations';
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
    profile,
    isCoach,
    coachPermissions,
    language,
    t,
    allExercises,
    coachGroups,
    coachRoster,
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
    showToast,
  } = useApp();

  const isAr = language === 'ar';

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

  // Quick Reminder Modal (Today's Workout / Subscription / Custom)
  const [reminderTarget, setReminderTarget] = useState<CoachingLink | null>(null);
  const [remMode, setRemMode] = useState<'workout' | 'subscription' | 'custom'>('workout');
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

  const subscriptionByLinkOrUid = useMemo(() => {
    const todayKey = getLocalDateKey();
    const byLink = new Map<string, { sub: GymSubscriptionRecord; info: ReturnType<typeof evaluateSubscriptionExpiry> }>();
    const byUid = new Map<string, { sub: GymSubscriptionRecord; info: ReturnType<typeof evaluateSubscriptionExpiry> }>();
    for (const sub of gymSubscriptions) {
      if (sub.status === 'cancelled') continue;
      const entry = { sub, info: evaluateSubscriptionExpiry(sub, todayKey) };
      if (sub.linkId) {
        const prev = byLink.get(sub.linkId);
        if (!prev || sub.endDate > prev.sub.endDate) byLink.set(sub.linkId, entry);
      }
      if (sub.athleteUid) {
        const prev = byUid.get(sub.athleteUid);
        if (!prev || sub.endDate > prev.sub.endDate) byUid.set(sub.athleteUid, entry);
      }
    }
    return { byLink, byUid };
  }, [gymSubscriptions]);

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

  const subscriptionAlertDetails = useMemo(() => {
    const todayKey = getLocalDateKey();
    const evaluated = gymSubscriptions
      .filter((s) => s.status !== 'cancelled')
      .map((sub) => ({ sub, info: evaluateSubscriptionExpiry(sub, todayKey) }));
    const expired = evaluated
      .filter((x) => x.info.state === 'expired')
      .sort((a, b) => a.info.daysLeft - b.info.daysLeft);
    const expiringSoon = evaluated
      .filter((x) => x.info.state === 'expiring_soon')
      .sort((a, b) => a.info.daysLeft - b.info.daysLeft);
    const total = expired.length + expiringSoon.length;
    const sampleNames = [...expired, ...expiringSoon]
      .slice(0, 3)
      .map((x) => x.sub.memberName)
      .filter(Boolean);
    return {
      total,
      expiredCount: expired.length,
      expiringSoonCount: expiringSoon.length,
      sampleNames,
    };
  }, [gymSubscriptions]);
  const subscriptionAlertCount = subscriptionAlertDetails.total;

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
          `${l.athleteName} ${l.athletePhone || ''} ${l.inviteCode} ${l.goalSummary || ''} ${l.assignedProgramName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [coachRoster, selectedGroupId, statusFilter, searchQuery, nowMs, fiveDaysMs]);

  if (!isCoach) {
    return (
      <div className="py-16 text-center space-y-3 bg-white dark:bg-[#17171A] border border-neutral-200/80 dark:border-white/[0.07] rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.03)] dark:shadow-none p-6">
        <p className="text-sm text-neutral-500">
          {language === 'ar'
            ? 'لوحة المدرب متاحة لحسابات المدربين. يمكنك التبديل إلى حساب مدرب من الملف والإعدادات.'
            : 'Coach Hub is for Coach accounts. You can switch workspace role in Profile & Settings.'}
        </p>
        <button
          type="button"
          onClick={() => setActiveSection('profile')}
          className="min-h-[44px] px-5 rounded-xl bg-emerald-600 text-white text-xs font-semibold cursor-pointer"
        >
          {t.nav.profile}
        </button>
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
    const subMatch =
      subscriptionByLinkOrUid.byLink.get(reminderTarget.id) ||
      subscriptionByLinkOrUid.byUid.get(reminderTarget.athleteUid);

    setSendingRem(true);
    try {
      if (remMode === 'subscription' && subMatch) {
        await sendSubscriptionExpiryAlert(firebaseUser.uid, coachDisplay, subMatch.sub);
      } else if (remMode === 'subscription') {
        await sendAthleteCoachReminder({
          coachId: firebaseUser.uid,
          coachName: coachDisplay,
          athleteUid: reminderTarget.athleteUid,
          type: 'subscription_alert',
          titleAr: 'تنبيه بخصوص اشتراك القاعة',
          titleEn: 'Gym Subscription Reminder',
          messageAr: `الكابتن ${coachDisplay}: يُرجى مراجعة حالة اشتراكك في القاعة والتواصل للتجديد عند الحاجة.`,
          messageEn: `Coach ${coachDisplay}: please check your gym subscription status and renew if needed.`,
        });
      } else if (remMode === 'workout') {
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
      {/* Header & Top Action Bar */}
      <div className="bg-gradient-to-br from-white via-[#FAF8F3] to-emerald-50/40 dark:from-[#17171A] dark:via-[#17171A] dark:to-[#1E1A13] border border-neutral-200/85 dark:border-[#CFAF6B]/20 rounded-3xl shadow-[0_2px_10px_rgba(0,0,0,0.03)] dark:shadow-none p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-neutral-500">
            <span className="font-semibold text-emerald-600 dark:text-emerald-400">
              {coachProfileCode?.gymName || (isAr ? 'مكتب الكابتن وإدارة القاعة' : 'Coach Command Center')}
            </span>
            <span aria-hidden="true">·</span>
            <span>{permissionBadgeLabel}</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight">{t.apex.coachDashboardTitle}</h1>
          <p className="text-xs sm:text-sm text-neutral-600 dark:text-neutral-400">
            {isAr
              ? 'إدارة متكاملة للمتدربين، الكورسات التدريبية، الفريق والمالية حسب الصلاحيات المفعّلة.'
              : 'Dedicated command workspace for athletes, training programs, team & finance based on your permissions.'}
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
                    {isAr ? 'تسجيل لاعب' : 'Register Player'}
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
                ? 'bg-emerald-600 text-white'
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
                ? 'bg-emerald-600 text-white'
                : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100'
            }`}
          >
            <Wallet className="w-4 h-4" />
            <span>{isAr ? 'الحسابات والاشتراكات' : 'Gym Accounts & Subscriptions'}</span>
            {subscriptionAlertCount > 0 && (
              <span
                className={`px-1.5 py-0.5 rounded-md font-mono text-[10px] font-bold tabular-nums ${
                  coachTab === 'accounts'
                    ? 'bg-white/20 text-white'
                    : 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                }`}
              >
                {subscriptionAlertCount}
              </span>
            )}
          </button>
        )}
        {coachPermissions.manageTeam && (
          <button
            type="button"
            onClick={() => setCoachTab('team')}
            className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
              coachTab === 'team'
                ? 'bg-emerald-600 text-white'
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

      {/* Cross-tab Subscription Expiry Alert Banner for Coach */}
      {coachPermissions.manageFinance &&
        coachTab !== 'accounts' &&
        subscriptionAlertDetails.total > 0 && (
          <section
            role="alert"
            className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-amber-600 text-white flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-0.5 min-w-0">
                <p className="text-sm font-bold text-amber-900 dark:text-amber-200">
                  {isAr
                    ? `تنبيه الاشتراكات: ${subscriptionAlertDetails.total} لاعب بحاجة للمتابعة`
                    : `Subscription Alert: ${subscriptionAlertDetails.total} member${subscriptionAlertDetails.total === 1 ? '' : 's'} need attention`}
                </p>
                <p className="text-xs text-amber-800/90 dark:text-amber-200/80 leading-relaxed">
                  {isAr
                    ? `منتهي: ${subscriptionAlertDetails.expiredCount} · ينتهي قريباً (≤5 أيام): ${subscriptionAlertDetails.expiringSoonCount}${
                        subscriptionAlertDetails.sampleNames.length > 0
                          ? ` — (${subscriptionAlertDetails.sampleNames.join('، ')})`
                          : ''
                      }`
                    : `Expired: ${subscriptionAlertDetails.expiredCount} · Expiring soon (≤5d): ${subscriptionAlertDetails.expiringSoonCount}${
                        subscriptionAlertDetails.sampleNames.length > 0
                          ? ` — (${subscriptionAlertDetails.sampleNames.join(', ')})`
                          : ''
                      }`}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setCoachTab('accounts')}
              className="min-h-[40px] px-4 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              <Wallet className="w-3.5 h-3.5" />
              {isAr ? 'مراجعة الاشتراكات' : 'Review Subscriptions'}
            </button>
          </section>
        )}

      {coachTab === 'accounts' && coachPermissions.manageFinance ? (
        <div key="coach-tab-accounts">
          <GymAccountsView
            onOpenMigrationModal={(tab) => setMigrationModalTab(tab)}
          />
        </div>
      ) : coachTab === 'team' && coachPermissions.manageTeam ? (
        <div key="coach-tab-team">
          <CoachTeamView />
        </div>
      ) : (
        <div key="coach-tab-roster" className="space-y-6">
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
                  {t.apex.addAthleteBtn}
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
            const subMatch =
              subscriptionByLinkOrUid.byLink.get(link.id) ||
              (link.athleteUid ? subscriptionByLinkOrUid.byUid.get(link.athleteUid) : undefined);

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
                    <div className="p-3 rounded-xl bg-amber-500/8 border border-amber-500/25 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-800 dark:text-amber-300">
                      <span>
                        {link.status === 'archived'
                          ? isAr
                            ? 'هذا الملف مؤرشف حالياً. يمكنك استعادته أو حذفه نهائياً.'
                            : 'This athlete link is archived. You can restore or permanently delete it.'
                          : isAr
                            ? 'بانتظار قبول اللاعب للدعوة عبر الباركود أو رابط الربط المباشر.'
                            : 'Pending athlete connection via QR barcode or direct invite link.'}
                      </span>
                      {link.assignedProgramName && (
                        <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                          {link.assignedProgramName}
                        </span>
                      )}
                    </div>
                  )}

                  {/* Linked Gym Subscription Live Status */}
                  {subMatch && (
                    <div
                      className={`px-3 py-2 rounded-xl border text-[11px] flex flex-wrap items-center justify-between gap-2 ${
                        subMatch.info.state === 'expired'
                          ? 'bg-rose-500/8 border-rose-500/30 text-rose-700 dark:text-rose-300'
                          : subMatch.info.state === 'expiring_soon'
                            ? 'bg-amber-500/10 border-amber-500/35 text-amber-800 dark:text-amber-300'
                            : 'bg-neutral-50 dark:bg-[#0F0F11] border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300'
                      }`}
                    >
                      <span className="inline-flex items-center gap-1.5 font-medium truncate">
                        <CreditCard className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{subMatch.sub.tierName}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums font-semibold">
                          {subMatch.info.state === 'expired'
                            ? isAr
                              ? `منتهي (${subMatch.sub.endDate})`
                              : `Expired (${subMatch.sub.endDate})`
                            : subMatch.info.daysLeft === 0
                              ? isAr
                                ? 'ينتهي اليوم'
                                : 'Expires today'
                              : isAr
                                ? `متبقي ${subMatch.info.daysLeft} يوم`
                                : `${subMatch.info.daysLeft}d left`}
                        </span>
                      </span>
                      {coachPermissions.manageFinance && (
                        <button
                          type="button"
                          onClick={() => setCoachTab('accounts')}
                          className="font-semibold underline cursor-pointer shrink-0"
                        >
                          {isAr ? 'الاشتراكات' : 'Accounts'}
                        </button>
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

                  {!link.athleteUid && coachPermissions.manageQr && (
                    <button
                      type="button"
                      onClick={() => setQrLink(link)}
                      className="min-h-[40px] px-3.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      {t.apex.coachInviteQrLinkBtn}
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
                  onClick={() => setRemMode('subscription')}
                  className={`p-3 rounded-xl border text-start text-xs space-y-0.5 cursor-pointer transition-colors ${
                    remMode === 'subscription'
                      ? 'bg-amber-500/12 border-amber-500 text-amber-900 dark:text-amber-200'
                      : 'bg-neutral-50 dark:bg-[#0F0F11] border-neutral-200 dark:border-neutral-800'
                  }`}
                >
                  <p className="font-bold">
                    {isAr ? 'تنبيه بخصوص اشتراك القاعة' : 'Gym Subscription Expiry Alert'}
                  </p>
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                    {isAr
                      ? 'يرسل تنبيهاً رسمياً بحالة الاشتراك وتاريخ الانتهاء.'
                      : 'Sends subscription status and expiry reminder to athlete.'}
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
