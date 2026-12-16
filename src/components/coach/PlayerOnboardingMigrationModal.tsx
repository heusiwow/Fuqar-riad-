import React, { useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  CheckCircle2,
  Copy,
  FileSpreadsheet,
  QrCode,
  UserPlus,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { DIFFICULTY_LABELS, tLabel } from '../../i18n/translations';
import { createCoachingLinkInvite } from '../../services/firestoreService';
import { CoachingLink, DifficultyLevel } from '../../types/ironlog';
import { formatAppError } from '../../utils/errorMessages';
import { normalizeArabicDigits } from '../../utils/numbers';
import { NumericInput } from '../common/NumericInput';

interface PlayerOnboardingMigrationModalProps {
  initialTab?: 'register' | 'migrate';
  onClose: () => void;
  onShowQr?: (link: CoachingLink) => void;
}

interface LegacyBulkRow {
  memberName: string;
  memberPhone: string;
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
    showToast,
  } = useApp();

  const isAr = language === 'ar';
  const [tab, setTab] = useState<'register' | 'migrate'>(initialTab);

  // Tab 1: Single Trainee Invite Code
  const [athName, setAthName] = useState('');
  const [athPhone, setAthPhone] = useState('');
  const [athLevel, setAthLevel] = useState<DifficultyLevel>('intermediate');
  const [athWeeklyTarget, setAthWeeklyTarget] = useState(4);
  const [athGroupId, setAthGroupId] = useState('');
  const [athGoal, setAthGoal] = useState('');
  const [athNotes, setAthNotes] = useState('');
  const [registering, setRegistering] = useState(false);
  const [createdLink, setCreatedLink] = useState<CoachingLink | null>(null);

  // Tab 2: Bulk Issue Invite Codes for Existing Trainees
  const [bulkText, setBulkText] = useState('');
  const [bulkGroupId, setBulkGroupId] = useState<string>('');
  const [importingBulk, setImportingBulk] = useState<boolean>(false);

  const parsedBulkRows = useMemo((): LegacyBulkRow[] => {
    const lines = bulkText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    return lines
      .map((line) => {
        const parts = line
          .split(/\s*(?:-|\||,|،|\t)\s*/)
          .map((p) => p.trim())
          .filter(Boolean);
        const memberName = parts[0] || '';
        let memberPhone = '';
        for (let i = 1; i < parts.length; i++) {
          const normalized = normalizeArabicDigits(parts[i]).replace(/\s+/g, '');
          if (/^\+?\d{7,15}$/.test(normalized)) {
            memberPhone = normalized;
            break;
          }
        }
        return { memberName, memberPhone };
      })
      .filter((r) => r.memberName.length > 0);
  }, [bulkText]);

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

      setCreatedLink(created);
      setAthName('');
      setAthPhone('');
      setAthGoal('');
      setAthNotes('');
      showToast(
        isAr
          ? `تم إنشاء كود دعوة للمتدرب ${cleanName}: ${created.inviteCode}`
          : `Created invite code for ${cleanName}: ${created.inviteCode}`
      );
    } catch (err) {
      showToast(formatAppError(err, language, t.common.errorGeneric), 'error');
    } finally {
      setRegistering(false);
    }
  };

  const handleBulkImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || parsedBulkRows.length === 0) return;
    setImportingBulk(true);
    try {
      const coachName = profile?.displayName || (isAr ? 'الكابتن' : 'Coach');
      let count = 0;
      for (const row of parsedBulkRows) {
        await createCoachingLinkInvite(firebaseUser.uid, coachName, row.memberName, {
          athletePhone: row.memberPhone || undefined,
          groupId: bulkGroupId || undefined,
        });
        count += 1;
      }
      setBulkText('');
      showToast(
        isAr
          ? `تم إصدار ${count} كود ربط للمتدربين`
          : `Issued ${count} trainee invite codes`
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
              {isAr ? 'دعوة متدرب للانضمام إلى الكورس' : 'Invite Trainees to Your Course'}
            </h3>
            <p className="text-xs text-neutral-500 mt-0.5">
              {isAr
                ? 'أصدر رمز دعوة خاصاً يفعّله المتدرب من حسابه الفعلي على جهازه ليرتبط بك في التدريب والكورس.'
                : 'Generate an invite code that a trainee activates from their own account to link for coaching and courses.'}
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
                ? 'bg-amber-600 text-white'
                : 'text-neutral-600 dark:text-neutral-400'
            }`}
          >
            <UserPlus className="w-4 h-4" />
            <span>{isAr ? 'دعوة متدرب بكود' : 'Invite via Code'}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('migrate')}
            className={`min-h-[40px] px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              tab === 'migrate'
                ? 'bg-amber-600 text-white'
                : 'text-neutral-600 dark:text-neutral-400'
            }`}
          >
            <ArrowRightLeft className="w-4 h-4" />
            <span>{isAr ? 'دعوات جماعية للقدامى' : 'Bulk Trainee Invites'}</span>
          </button>
        </div>

        {tab === 'register' ? (
          <div className="space-y-4">
            <div className="p-3 rounded-xl bg-amber-500/8 border border-amber-500/25 text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
              {isAr
                ? 'هذا النموذج لا ينشئ حساباً وهمياً؛ بل يصدر رمز دعوة ترسله للمتدرب ليدخله من حسابه الفعلي. لن تتفعل أزرار إرسال الكورسات حتى يقبل المتدرب الدعوة.'
                : 'This issues an invite code (not a fake profile). Course sending unlocks after the trainee accepts the code from their own real account.'}
            </div>

            {createdLink && (
              <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="text-xs font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" />
                    {isAr
                      ? `تم إنشاء دعوة ربط لـ ${createdLink.athleteName} (بانتظار قبوله)`
                      : `Invite created for ${createdLink.athleteName} (pending acceptance)`}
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
                    {isAr ? 'اسم المتدرب *' : 'Trainee Full Name *'}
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

              <button
                type="submit"
                disabled={registering}
                className="w-full min-h-[44px] rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <UserPlus className="w-4 h-4" />
                {registering
                  ? t.common.loading
                  : isAr
                    ? 'إصدار كود دعوة للارتباط'
                    : 'Issue Trainee Invite Code'}
              </button>
            </form>
          </div>
        ) : (
          <form onSubmit={handleBulkImport} className="space-y-3.5">
            <div>
              <h4 className="text-xs font-bold flex items-center gap-1.5">
                <FileSpreadsheet className="w-4 h-4 text-amber-500" />
                {isAr
                  ? 'إصدار رموز ربط لقائمة متدربيك دفعة واحدة'
                  : 'Issue Invite Codes for a Trainee List'}
              </h4>
              <p className="text-[11px] text-neutral-500 mt-0.5">
                {isAr
                  ? 'اكتب كل متدرب في سطر: «الاسم» أو «الاسم - رقم الهاتف»'
                  : 'One trainee per line: "Name" or "Name - Phone"'}
              </p>
            </div>

            <textarea
              rows={5}
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              placeholder={
                isAr
                  ? 'مثال:\nحيدر علي - 07701234567\nمصطفى جواد - 07809876543\nعمر خالد'
                  : 'Example:\nHaider Ali - 07701234567\nMustafa Jawad'
              }
              className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-xs font-mono"
            />

            {coachGroups.length > 0 && (
              <div className="space-y-1">
                <label className="text-[11px] text-neutral-500">
                  {isAr ? 'تعيين مجموعة (اختياري)' : 'Assign Group (optional)'}
                </label>
                <select
                  value={bulkGroupId}
                  onChange={(e) => setBulkGroupId(e.target.value)}
                  className="w-full min-h-[38px] px-2.5 rounded-lg bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-xs"
                >
                  <option value="">{isAr ? 'بدون مجموعة' : 'No group'}</option>
                  {coachGroups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {parsedBulkRows.length > 0 && (
              <div className="p-3 rounded-xl bg-amber-500/8 border border-amber-500/25 space-y-1 text-xs">
                <p className="font-semibold text-amber-700 dark:text-amber-300 tabular-nums">
                  {isAr
                    ? `جاهز لإصدار ${parsedBulkRows.length} كود دعوة`
                    : `Ready to issue ${parsedBulkRows.length} invite codes`}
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
              className="w-full min-h-[44px] rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
            >
              {importingBulk
                ? t.common.loading
                : isAr
                  ? `إصدار أكواد الدعوة (${parsedBulkRows.length})`
                  : `Issue Invite Codes (${parsedBulkRows.length})`}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
