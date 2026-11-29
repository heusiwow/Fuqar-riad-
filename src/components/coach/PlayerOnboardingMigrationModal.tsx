import React, { useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  CheckCircle2,
  Copy,
  FileSpreadsheet,
  Link2,
  QrCode,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { DIFFICULTY_LABELS, tLabel } from '../../i18n/translations';
import {
  bulkImportLegacyPlayers,
  createCoachingLinkInvite,
  generateSafeId,
  LegacyMemberImportRow,
  linkSubscriptionToAthleteLink,
  promoteSubscriptionMemberToRoster,
  saveGymSubscription,
} from '../../services/firestoreService';
import {
  CoachingLink,
  DifficultyLevel,
  GymSubscriptionRecord,
  SubscriptionPaymentStatus,
} from '../../types/ironlog';
import { addLocalDaysKey, getLocalDateKey } from '../../utils/calculations';
import { formatAppError } from '../../utils/errorMessages';
import { normalizeArabicDigits, parseNormalizedNumber } from '../../utils/numbers';
import { NumericInput } from '../common/NumericInput';

interface PlayerOnboardingMigrationModalProps {
  initialTab?: 'register' | 'migrate';
  onClose: () => void;
  onShowQr?: (link: CoachingLink) => void;
}

function addDaysIso(startIso: string, days: number): string {
  return addLocalDaysKey(Math.max(1, days), startIso);
}

export const PlayerOnboardingMigrationModal: React.FC<PlayerOnboardingMigrationModalProps> = ({
  initialTab = 'register',
  onClose,
  onShowQr,
}) => {
  const {
    firebaseUser,
    profile,
    language,
    t,
    coachGroups,
    coachRoster,
    coachProfileCode,
    gymSubscriptions,
    coachPermissions,
    showToast,
  } = useApp();

  const isAr = language === 'ar';
  const currencyLabel = isAr ? 'د.ع' : 'IQD';
  const todayStr = useMemo(() => getLocalDateKey(), []);
  const savedTiers = coachProfileCode?.subscriptionTiers || [];

  const [tab, setTab] = useState<'register' | 'migrate'>(initialTab);

  // Tab 1: New Player Registration
  const [athName, setAthName] = useState('');
  const [athPhone, setAthPhone] = useState('');
  const [athLevel, setAthLevel] = useState<DifficultyLevel>('intermediate');
  const [athWeeklyTarget, setAthWeeklyTarget] = useState(4);
  const [athGroupId, setAthGroupId] = useState('');
  const [athGoal, setAthGoal] = useState('');
  const [athNotes, setAthNotes] = useState('');

  // Optional Immediate Subscription when registering
  const [createSubNow, setCreateSubNow] = useState(false);
  const [selectedTierId, setSelectedTierId] = useState<string>(savedTiers[0]?.id || 'custom');
  const [customTierName, setCustomTierName] = useState(
    savedTiers[0]?.name || (isAr ? 'اشتراك شهري' : 'Monthly Pass')
  );
  const [tierPrice, setTierPrice] = useState<number>(savedTiers[0]?.price ?? 50000);
  const [durationDays, setDurationDays] = useState<number>(savedTiers[0]?.durationDays ?? 30);
  const [paymentStatus, setPaymentStatus] = useState<SubscriptionPaymentStatus>('paid');
  const [partialPaid, setPartialPaid] = useState<number>(savedTiers[0]?.price ?? 50000);
  const [subStartDate, setSubStartDate] = useState(todayStr);

  const [registering, setRegistering] = useState(false);
  const [createdLink, setCreatedLink] = useState<CoachingLink | null>(null);

  // Tab 2: Migrate Old Players
  const [promotingId, setPromotingId] = useState<string | null>(null);
  const [promotingAll, setPromotingAll] = useState(false);
  const [linkingSubId, setLinkingSubId] = useState<string | null>(null);
  const [matchTargets, setMatchTargets] = useState<Record<string, string>>({});

  // Bulk Paste Legacy Import
  const [bulkText, setBulkText] = useState('');
  const [bulkTierId, setBulkTierId] = useState<string>(savedTiers[0]?.id || 'legacy_import');
  const [bulkTierName, setBulkTierName] = useState<string>(
    savedTiers[0]?.name || (isAr ? 'اشتراك شهري (قديم)' : 'Legacy Monthly')
  );
  const [bulkDefaultPrice, setBulkDefaultPrice] = useState<number>(savedTiers[0]?.price ?? 50000);
  const [bulkDurationDays, setBulkDurationDays] = useState<number>(
    savedTiers[0]?.durationDays ?? 30
  );
  const [bulkStartDate, setBulkStartDate] = useState<string>(todayStr);
  const [bulkGroupId, setBulkGroupId] = useState<string>('');
  const [bulkCreateLinks, setBulkCreateLinks] = useState<boolean>(true);
  const [importingBulk, setImportingBulk] = useState<boolean>(false);

  const rosterById = useMemo(
    () => new Map(coachRoster.map((l) => [l.id, l])),
    [coachRoster]
  );

  const activeRosterWithAccount = useMemo(
    () => coachRoster.filter((l) => l.status === 'active' && Boolean(l.athleteUid)),
    [coachRoster]
  );

  // Old / legacy ledger entries needing migration or account linking
  const unlinkedSubscriptions = useMemo(() => {
    return gymSubscriptions.filter((sub) => {
      if (!sub.linkId) return true;
      const linked = rosterById.get(sub.linkId);
      if (!linked) return true;
      return false;
    });
  }, [gymSubscriptions, rosterById]);

  const unlinkedAccountSubscriptions = useMemo(() => {
    return gymSubscriptions.filter(
      (sub) => Boolean(sub.linkId) && !sub.athleteUid && activeRosterWithAccount.length > 0
    );
  }, [gymSubscriptions, activeRosterWithAccount.length]);

  const parsedBulkRows = useMemo((): LegacyMemberImportRow[] => {
    const lines = bulkText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const endDate = addDaysIso(bulkStartDate, bulkDurationDays);
    return lines
      .map((line) => {
        const parts = line
          .split(/\s*(?:-|\||,|،|\t)\s*/)
          .map((p) => p.trim())
          .filter(Boolean);
        const memberName = parts[0] || '';
        let memberPhone = '';
        let paidValue: number | undefined;
        for (let i = 1; i < parts.length; i++) {
          const normalized = normalizeArabicDigits(parts[i]);
          if (/^\+?\d{7,15}$/.test(normalized.replace(/\s+/g, ''))) {
            memberPhone = normalized.replace(/\s+/g, '');
          } else {
            const num = parseNormalizedNumber(normalized);
            if (num !== null) paidValue = num;
          }
        }
        const price = Math.max(0, bulkDefaultPrice);
        const paid = paidValue !== undefined ? Math.max(0, paidValue) : price;
        const pStatus: SubscriptionPaymentStatus =
          paid <= 0 ? 'unpaid' : paid < price ? 'partial' : 'paid';
        return {
          memberName,
          memberPhone,
          tierId: bulkTierId,
          tierName: bulkTierName.trim() || (isAr ? 'اشتراك قديم' : 'Legacy Pass'),
          tierPrice: price,
          amountPaid: paid,
          paymentStatus: pStatus,
          startDate: bulkStartDate,
          endDate,
          notes: isAr ? 'منقول من السجل القديم' : 'Migrated from legacy ledger',
          groupId: bulkGroupId || undefined,
          createRosterLink: bulkCreateLinks,
        };
      })
      .filter((r) => r.memberName.length > 0);
  }, [
    bulkText,
    bulkTierId,
    bulkTierName,
    bulkDefaultPrice,
    bulkDurationDays,
    bulkStartDate,
    bulkGroupId,
    bulkCreateLinks,
    isAr,
  ]);

  const handleSelectRegTier = (tid: string) => {
    setSelectedTierId(tid);
    const tier = savedTiers.find((tItem) => tItem.id === tid);
    if (tier) {
      setCustomTierName(tier.name);
      setTierPrice(tier.price);
      setDurationDays(tier.durationDays);
      setPartialPaid(tier.price);
    }
  };

  const handleSelectBulkTier = (tid: string) => {
    setBulkTierId(tid);
    const tier = savedTiers.find((tItem) => tItem.id === tid);
    if (tier) {
      setBulkTierName(tier.name);
      setBulkDefaultPrice(tier.price);
      setBulkDurationDays(tier.durationDays);
    }
  };

  const handleRegisterPlayer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    const cleanName = athName.trim();
    if (!cleanName) return;
    const coachName = profile?.displayName || (isAr ? 'الكابتن' : 'Coach');
    setRegistering(true);
    try {
      const created = await createCoachingLinkInvite(firebaseUser.uid, coachName, cleanName, {
        athletePhone: normalizeArabicDigits(athPhone).trim(),
        groupId: athGroupId || undefined,
        goalSummary: athGoal.trim(),
        experienceLevel: athLevel,
        weeklyTarget: athWeeklyTarget,
        privateNotes: athNotes.trim(),
      });

      if (createSubNow && coachPermissions.manageFinance) {
        const endDate = addDaysIso(subStartDate, durationDays);
        const finalPaid =
          paymentStatus === 'unpaid'
            ? 0
            : paymentStatus === 'paid'
              ? tierPrice
              : Math.min(tierPrice, Math.max(0, partialPaid));
        await saveGymSubscription(
          firebaseUser.uid,
          {
            id: generateSafeId('gsub'),
            athleteUid: '',
            linkId: created.id,
            memberName: cleanName,
            memberPhone: normalizeArabicDigits(athPhone).trim(),
            tierId: selectedTierId || 'custom',
            tierName: customTierName.trim() || (isAr ? 'اشتراك قاعة' : 'Gym Pass'),
            tierPrice,
            amountPaid: finalPaid,
            currency: 'د.ع',
            paymentStatus,
            startDate: subStartDate,
            endDate,
            status: endDate < todayStr ? 'expired' : 'active',
            notes: athGoal.trim(),
          },
          false
        );
      }

      setCreatedLink(created);
      setAthName('');
      setAthPhone('');
      setAthGoal('');
      setAthNotes('');
      showToast(
        isAr
          ? `تم تسجيل ${cleanName} وإصدار كود الربط ${created.inviteCode}`
          : `${cleanName} registered with invite code ${created.inviteCode}`
      );
    } catch (err) {
      showToast(formatAppError(err, language, t.common.errorGeneric), 'error');
    } finally {
      setRegistering(false);
    }
  };

  const handlePromoteOne = async (sub: GymSubscriptionRecord) => {
    if (!firebaseUser) return;
    setPromotingId(sub.id);
    try {
      const coachName = profile?.displayName || (isAr ? 'الكابتن' : 'Coach');
      const link = await promoteSubscriptionMemberToRoster(firebaseUser.uid, coachName, sub, {
        groupId: bulkGroupId || undefined,
      });
      showToast(
        isAr
          ? `تم نقل ${sub.memberName} إلى سجل التطبيق (رمز ${link.inviteCode})`
          : `${sub.memberName} moved to App Roster (${link.inviteCode})`
      );
    } catch (err) {
      showToast(formatAppError(err, language, t.common.errorGeneric), 'error');
    } finally {
      setPromotingId(null);
    }
  };

  const handlePromoteAll = async () => {
    if (!firebaseUser || unlinkedSubscriptions.length === 0) return;
    setPromotingAll(true);
    try {
      const coachName = profile?.displayName || (isAr ? 'الكابتن' : 'Coach');
      for (const sub of unlinkedSubscriptions) {
        await promoteSubscriptionMemberToRoster(firebaseUser.uid, coachName, sub, {
          groupId: bulkGroupId || undefined,
        });
      }
      showToast(
        isAr
          ? `تم تفعيل ونقل ${unlinkedSubscriptions.length} مشترك إلى سجل التطبيق`
          : `Promoted ${unlinkedSubscriptions.length} legacy members to roster`
      );
    } catch (err) {
      showToast(formatAppError(err, language, t.common.errorGeneric), 'error');
    } finally {
      setPromotingAll(false);
    }
  };

  const handleLinkToExisting = async (sub: GymSubscriptionRecord) => {
    if (!firebaseUser) return;
    const targetLinkId = matchTargets[sub.id];
    const targetLink = coachRoster.find((l) => l.id === targetLinkId);
    if (!targetLink) return;
    setLinkingSubId(sub.id);
    try {
      await linkSubscriptionToAthleteLink(firebaseUser.uid, sub, targetLink);
      showToast(
        isAr
          ? `تم ربط اشتراك ${sub.memberName} بحساب اللاعب ${targetLink.athleteName}`
          : `Linked ${sub.memberName} to active athlete ${targetLink.athleteName}`
      );
    } catch (err) {
      showToast(formatAppError(err, language, t.common.errorGeneric), 'error');
    } finally {
      setLinkingSubId(null);
    }
  };

  const handleBulkImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || parsedBulkRows.length === 0) return;
    setImportingBulk(true);
    try {
      const coachName = profile?.displayName || (isAr ? 'الكابتن' : 'Coach');
      const res = await bulkImportLegacyPlayers(firebaseUser.uid, coachName, parsedBulkRows);
      setBulkText('');
      showToast(
        isAr
          ? `تم استيراد ${res.importedSubs} لاعب${res.createdLinks > 0 ? ` وإنشاء ${res.createdLinks} ملف تطبيق` : ''}`
          : `Imported ${res.importedSubs} players (${res.createdLinks} app profiles)`
      );
    } catch (err) {
      showToast(formatAppError(err, language, t.common.errorGeneric), 'error');
    } finally {
      setImportingBulk(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[92vh] overflow-y-auto bg-white dark:bg-[#17171A] border border-neutral-200/80 dark:border-white/[0.07] rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.03)] dark:shadow-none p-5 sm:p-6 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base sm:text-lg font-bold">
              {isAr
                ? 'تسجيل اللاعبين الجدد ونقل القدامى'
                : 'New Player Registration & Legacy Migration'}
            </h3>
            <p className="text-xs text-neutral-500 mt-0.5">
              {isAr
                ? 'سجّل لاعباً جديداً بكود ربط واشتراك، أو انقل قائمة لاعبي القاعة القدامى لسجل التطبيق.'
                : 'Register walk-in athletes with instant invite codes, or migrate legacy hall members.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer shrink-0"
            aria-label={t.common.close}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Switcher */}
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-neutral-100 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800">
          <button
            type="button"
            onClick={() => setTab('register')}
            className={`min-h-[40px] px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              tab === 'register'
                ? 'bg-emerald-600 text-white'
                : 'text-neutral-600 dark:text-neutral-400'
            }`}
          >
            <UserPlus className="w-4 h-4" />
            <span>{isAr ? 'تسجيل لاعب جديد' : 'Register New Player'}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('migrate')}
            className={`min-h-[40px] px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              tab === 'migrate'
                ? 'bg-emerald-600 text-white'
                : 'text-neutral-600 dark:text-neutral-400'
            }`}
          >
            <ArrowRightLeft className="w-4 h-4" />
            <span>
              {isAr ? 'نقل اللاعبين القدامى' : 'Migrate Old Players'}
              {unlinkedSubscriptions.length > 0 ? ` (${unlinkedSubscriptions.length})` : ''}
            </span>
          </button>
        </div>

        {tab === 'register' ? (
          <div className="space-y-4">
            {createdLink && (
              <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="text-xs font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" />
                    {isAr
                      ? `تم تسجيل ${createdLink.athleteName} بنجاح`
                      : `${createdLink.athleteName} registered`}
                  </p>
                  <p className="text-xs text-neutral-600 dark:text-neutral-300">
                    {isAr ? 'رمز الدعوة:' : 'Invite Code:'}{' '}
                    <strong className="font-mono tracking-wider">{createdLink.inviteCode}</strong>
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(createdLink.inviteCode);
                      showToast(isAr ? 'تم نسخ الكود' : 'Code copied');
                    }}
                    className="min-h-[36px] px-3 rounded-lg border border-emerald-500/40 bg-white dark:bg-[#17171A] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5 text-emerald-500" />
                    {isAr ? 'نسخ' : 'Copy'}
                  </button>
                  {onShowQr && (
                    <button
                      type="button"
                      onClick={() => {
                        onShowQr(createdLink);
                        onClose();
                      }}
                      className="min-h-[36px] px-3 rounded-lg bg-emerald-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <QrCode className="w-3.5 h-3.5" />
                      {isAr ? 'عرض الباركود' : 'Show QR'}
                    </button>
                  )}
                </div>
              </div>
            )}

            <form onSubmit={handleRegisterPlayer} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-neutral-500">
                    {isAr ? 'اسم اللاعب *' : 'Player Full Name *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={athName}
                    onChange={(e) => setAthName(e.target.value)}
                    placeholder={isAr ? 'مثال: أحمد كريم' : 'e.g. Ahmed Kareem'}
                    className="w-full min-h-[42px] px-3.5 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-neutral-500">
                    {isAr ? 'رقم الهاتف (اختياري)' : 'Phone Number (optional)'}
                  </label>
                  <input
                    type="tel"
                    dir="ltr"
                    value={athPhone}
                    onChange={(e) => setAthPhone(e.target.value)}
                    placeholder="0770..."
                    className="w-full min-h-[42px] px-3.5 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 font-mono text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-neutral-500">
                    {t.profile.experience}
                  </label>
                  <select
                    value={athLevel}
                    onChange={(e) => setAthLevel(e.target.value as DifficultyLevel)}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-xs"
                  >
                    {(Object.keys(DIFFICULTY_LABELS) as DifficultyLevel[]).map((l) => (
                      <option key={l} value={l}>
                        {tLabel(DIFFICULTY_LABELS[l], language)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-neutral-500">
                    {t.profile.weeklyFreq}
                  </label>
                  <NumericInput
                    value={athWeeklyTarget}
                    onChange={(n) => setAthWeeklyTarget(Math.round(n))}
                    min={1}
                    max={14}
                    fallbackValue={4}
                    showSteppers
                    className="w-full min-h-[42px] px-3 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 font-mono tabular-nums text-sm text-center"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-neutral-500">
                    {isAr ? 'المجموعة / الفريق' : 'Squad / Group'}
                  </label>
                  <select
                    value={athGroupId}
                    onChange={(e) => setAthGroupId(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-xs"
                  >
                    <option value="">{isAr ? 'بدون مجموعة' : 'No squad'}</option>
                    {coachGroups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={athGoal}
                  onChange={(e) => setAthGoal(e.target.value)}
                  placeholder={isAr ? 'الهدف التدريبي (مثال: تضخيم / تنشيف)' : 'Training goal'}
                  className="w-full min-h-[40px] px-3.5 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-xs"
                />
                <input
                  type="text"
                  value={athNotes}
                  onChange={(e) => setAthNotes(e.target.value)}
                  placeholder={t.apex.privateCoachNotes}
                  className="w-full min-h-[40px] px-3.5 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-xs"
                />
              </div>

              {/* Optional Immediate Financial Subscription Creation */}
              {coachPermissions.manageFinance && (
                <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0F0F11] p-3.5 space-y-3">
                  <label className="flex items-center justify-between gap-3 cursor-pointer">
                    <span className="text-xs font-semibold">
                      {isAr
                        ? 'تفعيل اشتراك مالي في السجل لهذا اللاعب فوراً'
                        : 'Also create a Gym Subscription Ledger entry now'}
                    </span>
                    <input
                      type="checkbox"
                      checked={createSubNow}
                      onChange={(e) => setCreateSubNow(e.target.checked)}
                      className="w-4 h-4 accent-emerald-500"
                    />
                  </label>

                  {createSubNow && (
                    <div className="space-y-3 pt-2 border-t border-neutral-200 dark:border-neutral-800">
                      {savedTiers.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {savedTiers.map((tier) => (
                            <button
                              key={tier.id}
                              type="button"
                              onClick={() => handleSelectRegTier(tier.id)}
                              className={`px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                                selectedTierId === tier.id
                                  ? 'bg-emerald-600 text-white border-emerald-500'
                                  : 'bg-white dark:bg-[#17171A] border-neutral-200 dark:border-neutral-800'
                              }`}
                            >
                              {tier.name} · {tier.price.toLocaleString('en-US')} {currencyLabel}
                            </button>
                          ))}
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div className="space-y-1">
                          <label className="text-[11px] text-neutral-500">
                            {isAr ? 'اسم الفئة' : 'Category'}
                          </label>
                          <input
                            type="text"
                            value={customTierName}
                            onChange={(e) => {
                              setSelectedTierId('custom');
                              setCustomTierName(e.target.value);
                            }}
                            className="w-full min-h-[38px] px-3 rounded-lg bg-white dark:bg-[#17171A] border border-neutral-200 dark:border-neutral-800 text-xs"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[11px] text-neutral-500">
                            {isAr ? `السعر (${currencyLabel})` : `Price (${currencyLabel})`}
                          </label>
                          <NumericInput
                            value={tierPrice}
                            allowDecimal
                            min={0}
                            fallbackValue={0}
                            onChange={(n) => {
                              setTierPrice(n);
                              if (paymentStatus === 'paid') setPartialPaid(n);
                            }}
                            className="w-full min-h-[38px] px-2.5 rounded-lg bg-white dark:bg-[#17171A] border border-neutral-200 dark:border-neutral-800 font-mono tabular-nums text-xs"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[11px] text-neutral-500">
                            {isAr ? 'المدة (يوم)' : 'Duration (days)'}
                          </label>
                          <NumericInput
                            value={durationDays}
                            min={1}
                            max={1825}
                            fallbackValue={30}
                            onChange={(n) => setDurationDays(Math.round(n))}
                            className="w-full min-h-[38px] px-2.5 rounded-lg bg-white dark:bg-[#17171A] border border-neutral-200 dark:border-neutral-800 font-mono tabular-nums text-xs"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
                        <div className="space-y-1">
                          <label className="text-[11px] text-neutral-500">
                            {isAr ? 'تاريخ البدء' : 'Start Date'}
                          </label>
                          <input
                            type="date"
                            value={subStartDate}
                            onChange={(e) => setSubStartDate(e.target.value)}
                            className="w-full min-h-[38px] px-2.5 rounded-lg bg-white dark:bg-[#17171A] border border-neutral-200 dark:border-neutral-800 font-mono text-xs"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[11px] text-neutral-500">
                            {isAr ? 'حالة الدفع' : 'Payment'}
                          </label>
                          <select
                            value={paymentStatus}
                            onChange={(e) =>
                              setPaymentStatus(e.target.value as SubscriptionPaymentStatus)
                            }
                            className="w-full min-h-[38px] px-2.5 rounded-lg bg-white dark:bg-[#17171A] border border-neutral-200 dark:border-neutral-800 text-xs"
                          >
                            <option value="paid">{isAr ? 'مدفوع بالكامل' : 'Paid Full'}</option>
                            <option value="partial">{isAr ? 'دفعة جزئية' : 'Partial'}</option>
                            <option value="unpaid">{isAr ? 'غير مدفوع' : 'Unpaid'}</option>
                          </select>
                        </div>
                        {paymentStatus === 'partial' && (
                          <div className="space-y-1">
                            <label className="text-[11px] text-neutral-500">
                              {isAr ? 'المدفوع الآن' : 'Paid Now'}
                            </label>
                            <NumericInput
                              value={partialPaid}
                              allowDecimal
                              min={0}
                              fallbackValue={0}
                              onChange={setPartialPaid}
                              className="w-full min-h-[38px] px-2.5 rounded-lg bg-white dark:bg-[#17171A] border border-neutral-200 dark:border-neutral-800 font-mono tabular-nums text-xs"
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={registering}
                className="w-full min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <UserPlus className="w-4 h-4" />
                {registering
                  ? t.common.loading
                  : isAr
                    ? 'تسجيل اللاعب وإصدار الكود'
                    : 'Register Athlete & Issue Code'}
              </button>
            </form>
          </div>
        ) : (
          <div className="space-y-5">
            {/* Section A: Unlinked Ledger Members -> Promote to App Roster */}
            <section className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-bold flex items-center gap-1.5">
                    <UserCheck className="w-4 h-4 text-emerald-500" />
                    {isAr
                      ? `مشتركون قدامى بدون ملف تدريبي (${unlinkedSubscriptions.length})`
                      : `Legacy Ledger Members Missing App Profile (${unlinkedSubscriptions.length})`}
                  </h4>
                  <p className="text-[11px] text-neutral-500">
                    {isAr
                      ? 'حوّل أي مشترك قديم من الدفتر المالي إلى سجل التطبيق بكود دعوة ليتلقى الكورسات والرسائل.'
                      : 'Promote unlinked ledger members to active roster entries with invite codes.'}
                  </p>
                </div>

                {unlinkedSubscriptions.length > 1 && (
                  <button
                    type="button"
                    disabled={promotingAll}
                    onClick={() => void handlePromoteAll()}
                    className="min-h-[36px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold cursor-pointer shrink-0"
                  >
                    {promotingAll
                      ? t.common.loading
                      : isAr
                        ? 'نقل الجميع دفعة واحدة'
                        : 'Promote All'}
                  </button>
                )}
              </div>

              {unlinkedSubscriptions.length === 0 ? (
                <div className="p-3.5 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-xs text-neutral-500">
                  {isAr
                    ? 'جميع المشتركين الحاليين مرتبطون بسجل التطبيق.'
                    : 'All current ledger members already have roster links.'}
                </div>
              ) : (
                <div className="space-y-2 max-h-56 overflow-y-auto pe-1">
                  {unlinkedSubscriptions.map((sub) => (
                    <div
                      key={sub.id}
                      className="p-3 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold truncate">{sub.memberName}</p>
                        <p className="text-[11px] text-neutral-500 truncate">
                          {sub.tierName} · {sub.endDate}
                          {sub.memberPhone ? ` · ${sub.memberPhone}` : ''}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        {activeRosterWithAccount.length > 0 && (
                          <div className="flex items-center gap-1">
                            <select
                              value={matchTargets[sub.id] || ''}
                              onChange={(e) =>
                                setMatchTargets((prev) => ({ ...prev, [sub.id]: e.target.value }))
                              }
                              className="min-h-[32px] max-w-[130px] px-2 rounded-lg bg-white dark:bg-[#17171A] border border-neutral-200 dark:border-neutral-800 text-[11px]"
                            >
                              <option value="">
                                {isAr ? 'ربط بحساب موجود...' : 'Link account...'}
                              </option>
                              {activeRosterWithAccount.map((l) => (
                                <option key={l.id} value={l.id}>
                                  {l.athleteName}
                                </option>
                              ))}
                            </select>
                            {matchTargets[sub.id] && (
                              <button
                                type="button"
                                disabled={linkingSubId === sub.id}
                                onClick={() => void handleLinkToExisting(sub)}
                                className="min-h-[32px] px-2.5 rounded-lg border border-emerald-500/40 text-emerald-600 dark:text-emerald-400 text-[11px] font-semibold cursor-pointer"
                              >
                                <Link2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        )}
                        <button
                          type="button"
                          disabled={promotingId === sub.id}
                          onClick={() => void handlePromoteOne(sub)}
                          className="min-h-[32px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold cursor-pointer"
                        >
                          {promotingId === sub.id
                            ? '...'
                            : isAr
                              ? 'تفعيل بالسجل + كود'
                              : 'Promote + Code'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Section B: Subscriptions with Roster Link but Athlete hasn't signed in yet -> Link to an active account */}
            {unlinkedAccountSubscriptions.length > 0 && (
              <section className="space-y-2 pt-3 border-t border-neutral-200 dark:border-neutral-800">
                <h4 className="text-xs font-bold flex items-center gap-1.5">
                  <Link2 className="w-4 h-4 text-amber-500" />
                  {isAr
                    ? 'ربط اشتراك قديم بحساب لاعب حمّل التطبيق حديثاً'
                    : 'Link Ledger Record to Newly Joined App Athlete'}
                </h4>
                <div className="space-y-2 max-h-40 overflow-y-auto pe-1">
                  {unlinkedAccountSubscriptions.slice(0, 6).map((sub) => (
                    <div
                      key={`acct-${sub.id}`}
                      className="p-2.5 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-2"
                    >
                      <span className="text-xs font-semibold truncate">{sub.memberName}</span>
                      <div className="flex items-center gap-1.5">
                        <select
                          value={matchTargets[sub.id] || ''}
                          onChange={(e) =>
                            setMatchTargets((prev) => ({ ...prev, [sub.id]: e.target.value }))
                          }
                          className="min-h-[32px] px-2 rounded-lg bg-white dark:bg-[#17171A] border border-neutral-200 dark:border-neutral-800 text-[11px]"
                        >
                          <option value="">
                            {isAr ? 'اختر حساب اللاعب...' : 'Choose athlete account...'}
                          </option>
                          {activeRosterWithAccount.map((l) => (
                            <option key={l.id} value={l.id}>
                              {l.athleteName}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          disabled={!matchTargets[sub.id] || linkingSubId === sub.id}
                          onClick={() => void handleLinkToExisting(sub)}
                          className="min-h-[32px] px-2.5 rounded-lg bg-emerald-600 disabled:opacity-40 text-white text-[11px] font-semibold cursor-pointer"
                        >
                          {isAr ? 'ربط' : 'Link'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Section C: Bulk Legacy List Import (Paste old members) */}
            <form
              onSubmit={handleBulkImport}
              className="space-y-3 pt-3 border-t border-neutral-200 dark:border-neutral-800"
            >
              <div>
                <h4 className="text-xs font-bold flex items-center gap-1.5">
                  <FileSpreadsheet className="w-4 h-4 text-emerald-500" />
                  {isAr
                    ? 'استيراد ونقل قائمة اللاعبين القدامى دفعة واحدة'
                    : 'Bulk Import Legacy Player List'}
                </h4>
                <p className="text-[11px] text-neutral-500 mt-0.5">
                  {isAr
                    ? 'اكتب كل لاعب في سطر: «الاسم» أو «الاسم - الهاتف» أو «الاسم - الهاتف - المبلغ المدفوع»'
                    : 'One player per line: "Name" or "Name - Phone" or "Name - Phone - Paid Amount"'}
                </p>
              </div>

              <textarea
                rows={4}
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
                placeholder={
                  isAr
                    ? 'مثال:\nحيدر علي - 07701234567 - 50000\nمصطفى جواد - 07809876543\nعمر خالد'
                    : 'Example:\nHaider Ali - 07701234567 - 50000\nMustafa Jawad'
                }
                className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-xs font-mono"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {savedTiers.length > 0 ? (
                  <div className="space-y-1">
                    <label className="text-[11px] text-neutral-500">
                      {isAr ? 'الفئة الافتراضية' : 'Default Tier'}
                    </label>
                    <select
                      value={bulkTierId}
                      onChange={(e) => handleSelectBulkTier(e.target.value)}
                      className="w-full min-h-[38px] px-2.5 rounded-lg bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-xs"
                    >
                      {savedTiers.map((tier) => (
                        <option key={tier.id} value={tier.id}>
                          {tier.name}
                        </option>
                      ))}
                      <option value="legacy_import">
                        {isAr ? 'مخصص / قديم' : 'Custom / Legacy'}
                      </option>
                    </select>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <label className="text-[11px] text-neutral-500">
                      {isAr ? 'اسم الفئة' : 'Tier Name'}
                    </label>
                    <input
                      type="text"
                      value={bulkTierName}
                      onChange={(e) => setBulkTierName(e.target.value)}
                      className="w-full min-h-[38px] px-2.5 rounded-lg bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-xs"
                    />
                  </div>
                )}

                <div className="space-y-1">
                  <label className="text-[11px] text-neutral-500">
                    {isAr ? `السعر (${currencyLabel})` : `Price (${currencyLabel})`}
                  </label>
                  <NumericInput
                    value={bulkDefaultPrice}
                    allowDecimal
                    min={0}
                    fallbackValue={0}
                    onChange={setBulkDefaultPrice}
                    className="w-full min-h-[38px] px-2.5 rounded-lg bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 font-mono tabular-nums text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] text-neutral-500">
                    {isAr ? 'المدة (يوم)' : 'Days'}
                  </label>
                  <NumericInput
                    value={bulkDurationDays}
                    min={1}
                    max={1825}
                    fallbackValue={30}
                    onChange={(n) => setBulkDurationDays(Math.round(n))}
                    className="w-full min-h-[38px] px-2.5 rounded-lg bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 font-mono tabular-nums text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] text-neutral-500">
                    {isAr ? 'تاريخ البدء' : 'Start Date'}
                  </label>
                  <input
                    type="date"
                    value={bulkStartDate}
                    onChange={(e) => setBulkStartDate(e.target.value)}
                    className="w-full min-h-[38px] px-2.5 rounded-lg bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 font-mono text-xs"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={bulkCreateLinks}
                    onChange={(e) => setBulkCreateLinks(e.target.checked)}
                    className="w-4 h-4 accent-emerald-500"
                  />
                  <span>
                    {isAr
                      ? 'إصدار كود ربط وملف لكل لاعب مستورد'
                      : 'Issue app invite code & roster profile per player'}
                  </span>
                </label>

                {coachGroups.length > 0 && bulkCreateLinks && (
                  <select
                    value={bulkGroupId}
                    onChange={(e) => setBulkGroupId(e.target.value)}
                    className="min-h-[34px] px-2.5 rounded-lg bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-xs"
                  >
                    <option value="">{isAr ? 'بدون مجموعة' : 'No group'}</option>
                    {coachGroups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {parsedBulkRows.length > 0 && (
                <div className="p-3 rounded-xl bg-emerald-500/8 border border-emerald-500/25 space-y-1 text-xs">
                  <p className="font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
                    {isAr
                      ? `جاهز للاستيراد والنقل: ${parsedBulkRows.length} لاعب`
                      : `Ready to import: ${parsedBulkRows.length} players`}
                  </p>
                  <p className="text-[11px] text-neutral-500 truncate">
                    {parsedBulkRows
                      .slice(0, 5)
                      .map((r) => r.memberName)
                      .join(' · ')}
                    {parsedBulkRows.length > 5 ? ` (+${parsedBulkRows.length - 5})` : ''}
                  </p>
                </div>
              )}

              <button
                type="submit"
                disabled={importingBulk || parsedBulkRows.length === 0}
                className="w-full min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
              >
                {importingBulk
                  ? t.common.loading
                  : isAr
                    ? `استيراد ونقل القائمة (${parsedBulkRows.length})`
                    : `Import & Migrate List (${parsedBulkRows.length})`}
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};
