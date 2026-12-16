import React, { useEffect, useState } from 'react';
import { AtSign, Check, Dumbbell, Globe, ShieldCheck, Users } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  checkCoachUsernameAvailability,
  isValidCoachUsernameFormat,
  normalizeCoachUsername,
  sendCoachJoinRequest,
} from '../../services/firestoreService';
import {
  CoachPermissions,
  CoachUsernameDirectoryEntry,
  SupportedGym,
} from '../../types/ironlog';
import { COACH_OWNER_PRESET } from '../../utils/coachPermissions';
import { formatAppError } from '../../utils/errorMessages';
import { CoachPermissionsPanel } from '../coach/CoachPermissionsPanel';
import { BrandLogo } from '../common/BrandLogo';
import { NearbyGymsDiscoveryCard } from '../gym/NearbyGymsDiscoveryCard';

export const RoleOnboardingScreen: React.FC = () => {
  const {
    firebaseUser,
    profile,
    language,
    setLanguage,
    t,
    completeRoleOnboarding,
    supportedGymContacts,
    showToast,
  } = useApp();
  const isAr = language === 'ar';

  const [selectedRole, setSelectedRole] = useState<'athlete' | 'coach'>(
    profile?.role === 'coach' ? 'coach' : 'athlete'
  );
  const [displayName, setDisplayName] = useState(profile?.displayName || '');
  const [coachUsername, setCoachUsername] = useState(profile?.coachUsername || '');
  const [usernameStatus, setUsernameStatus] = useState<
    'idle' | 'invalid' | 'checking' | 'available' | 'taken'
  >(profile?.coachUsername ? 'available' : 'idle');
  const [coachPerms, setCoachPerms] = useState<CoachPermissions>(() => ({
    ...COACH_OWNER_PRESET,
  }));
  const [selectedGym, setSelectedGym] = useState<SupportedGym | null>(null);
  const [selectedCoach, setSelectedCoach] = useState<CoachUsernameDirectoryEntry | null>(null);
  const [joinNote, setJoinNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (selectedRole !== 'coach') return;
    const clean = normalizeCoachUsername(coachUsername);
    if (!clean) {
      setUsernameStatus('idle');
      return;
    }
    if (!isValidCoachUsernameFormat(clean)) {
      setUsernameStatus('invalid');
      return;
    }
    let cancelled = false;
    setUsernameStatus('checking');
    const timer = window.setTimeout(() => {
      void checkCoachUsernameAvailability(clean, firebaseUser?.uid).then((ok) => {
        if (!cancelled) {
          setUsernameStatus(ok ? 'available' : 'taken');
        }
      });
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [coachUsername, selectedRole, firebaseUser?.uid]);

  const cleanCoachUsername = normalizeCoachUsername(coachUsername);
  const coachUsernameReady =
    selectedRole !== 'coach' ||
    (isValidCoachUsernameFormat(cleanCoachUsername) && usernameStatus === 'available');

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    if (selectedRole === 'coach') {
      if (!isValidCoachUsernameFormat(cleanCoachUsername)) {
        showToast(
          isAr
            ? 'اختر اسم مستخدم صحيح للكابتن (حروف إنجليزية صغيرة وأرقام و _ من 3 إلى 30 حرفاً).'
            : 'Enter a valid coach @username (3-30 lowercase letters, numbers, or _).',
          'error'
        );
        return;
      }
      const available = await checkCoachUsernameAvailability(cleanCoachUsername, firebaseUser?.uid);
      if (!available) {
        setUsernameStatus('taken');
        showToast(
          isAr ? 'اسم المستخدم هذا محجوز لمدرب آخر.' : 'This @username is already taken.',
          'error'
        );
        return;
      }
    }

    setSubmitting(true);
    try {
      const cleanName = displayName.trim() || profile?.displayName || firebaseUser?.displayName || '';
      await completeRoleOnboarding(
        selectedRole,
        cleanName,
        selectedRole === 'coach' ? coachPerms : undefined,
        selectedRole === 'coach' ? cleanCoachUsername : undefined
      );
      if (selectedRole === 'athlete' && (selectedGym || selectedCoach) && firebaseUser?.uid) {
        const contact = selectedGym
          ? supportedGymContacts.find((c) => c.gymId === selectedGym.id)
          : undefined;
        await sendCoachJoinRequest({
          gym: selectedGym ?? undefined,
          coachEntry: selectedCoach ?? undefined,
          contact,
          athleteUid: firebaseUser.uid,
          athleteName: cleanName || (isAr ? 'متدرب' : 'Athlete'),
          athleteEmail:
            firebaseUser.email || `${firebaseUser.uid.slice(0, 12)}@form.iq`,
          note: joinNote,
        });
        const targetCoachName = selectedGym?.coachName || selectedCoach?.coachName || '';
        showToast(
          isAr
            ? `تم إرسال طلب الانضمام إلى الكابتن ${targetCoachName} — بانتظار موافقته`
            : `Join request sent to Coach ${targetCoachName} — awaiting approval`,
          'success'
        );
      }
    } catch (err) {
      const msg = (err as Error)?.message || '';
      if (msg === 'USERNAME_TAKEN') {
        showToast(isAr ? 'اسم المستخدم هذا مستخدم بالفعل.' : 'Username is already taken.', 'error');
      } else if (msg === 'INVALID_COACH_USERNAME') {
        showToast(isAr ? 'صيغة اسم المستخدم غير صالحة.' : 'Invalid username format.', 'error');
      } else {
        showToast(formatAppError(err, language, t.common.errorGeneric), 'error');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-neutral-50 dark:bg-[#0F0F11] text-neutral-900 dark:text-neutral-100 flex flex-col p-4 sm:p-6">
      <div className="w-full max-w-3xl mx-auto flex items-center justify-between py-2">
        <BrandLogo size="sm" />
        <button
          type="button"
          onClick={() => setLanguage(language === 'en' ? 'ar' : 'en')}
          className="min-h-[38px] px-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#17171A] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Globe className="w-3.5 h-3.5 text-emerald-500" />
          <span>{language === 'en' ? 'العربية' : 'English'}</span>
        </button>
      </div>

      <main className="w-full max-w-3xl mx-auto mt-4 mb-8">
        <form
          onSubmit={handleConfirm}
          className="bg-white dark:bg-[#17171A] border border-neutral-200/80 dark:border-white/[0.07] rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.03)] dark:shadow-none p-6 sm:p-8 space-y-6"
        >
          <div className="space-y-2">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
              {t.apex.roleOnboardingTitle}
            </h1>
            <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
              {t.apex.roleOnboardingSubtitle}
            </p>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400">
              {t.apex.roleOnboardingNameLabel}
            </label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder={
                language === 'ar' ? 'اكتب اسمك كما سيظهر في الحساب' : 'Enter your full name'
              }
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-sm focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <button
              type="button"
              aria-pressed={selectedRole === 'athlete'}
              onClick={() => setSelectedRole('athlete')}
              className={`text-start p-5 rounded-2xl border transition-colors cursor-pointer flex flex-col justify-between gap-4 ${
                selectedRole === 'athlete'
                  ? 'border-2 border-emerald-500 ring-2 ring-emerald-500/20 bg-emerald-500/10'
                  : 'border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0F0F11] hover:border-neutral-300 dark:hover:border-neutral-700'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div
                  className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                    selectedRole === 'athlete'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-white dark:bg-[#17171A] border border-neutral-200 dark:border-neutral-800 text-emerald-500'
                  }`}
                >
                  <Dumbbell className="w-5 h-5" />
                </div>
                {selectedRole === 'athlete' && (
                  <span className="w-6 h-6 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0">
                    <Check className="w-3.5 h-3.5" />
                  </span>
                )}
              </div>
              <div className="space-y-1.5">
                <h2 className="text-base font-bold">{t.apex.roleOnboardingAthleteTitle}</h2>
                <p className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed">
                  {t.apex.roleOnboardingAthleteDesc}
                </p>
              </div>
            </button>

            <button
              type="button"
              aria-pressed={selectedRole === 'coach'}
              onClick={() => setSelectedRole('coach')}
              className={`text-start p-5 rounded-2xl border transition-colors cursor-pointer flex flex-col justify-between gap-4 ${
                selectedRole === 'coach'
                  ? 'border-2 border-emerald-500 ring-2 ring-emerald-500/20 bg-emerald-500/10'
                  : 'border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0F0F11] hover:border-neutral-300 dark:hover:border-neutral-700'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div
                  className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                    selectedRole === 'coach'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-white dark:bg-[#17171A] border border-neutral-200 dark:border-neutral-800 text-emerald-500'
                  }`}
                >
                  <Users className="w-5 h-5" />
                </div>
                {selectedRole === 'coach' && (
                  <span className="w-6 h-6 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0">
                    <Check className="w-3.5 h-3.5" />
                  </span>
                )}
              </div>
              <div className="space-y-1.5">
                <h2 className="text-base font-bold">{t.apex.roleOnboardingCoachTitle}</h2>
                <p className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed">
                  {t.apex.roleOnboardingCoachDesc}
                </p>
              </div>
            </button>
          </div>

          <div className={selectedRole === 'athlete' ? 'space-y-2.5' : 'hidden'}>
            <p className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
              {isAr
                ? 'اختر قاعتك أو ابحث عن الكابتن بالاسم أو @اليوزر (اختياري)'
                : 'Select your gym or find a coach by name or @username (optional)'}
            </p>
            <NearbyGymsDiscoveryCard
              mode="select"
              selectedGymId={selectedGym?.id}
              onSelectGymForOnboarding={(gym, note) => {
                setSelectedGym(gym);
                if (gym) setSelectedCoach(null);
                setJoinNote(note);
              }}
              selectedCoachId={selectedCoach?.coachId}
              onSelectCoachForOnboarding={(coach, note) => {
                setSelectedCoach(coach);
                if (coach) setSelectedGym(null);
                setJoinNote(note);
              }}
            />
          </div>

          {selectedRole === 'coach' && (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl border border-emerald-500/35 bg-emerald-500/8 space-y-2">
                <label className="block text-xs font-bold text-emerald-700 dark:text-emerald-300">
                  {isAr
                    ? 'اسم المستخدم الخاص بالمدرب (@username) — إجباري *'
                    : 'Coach @username — Required *'}
                </label>
                <div className="relative">
                  <AtSign className="w-4 h-4 text-emerald-500 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
                  <input
                    type="text"
                    required
                    dir="ltr"
                    value={coachUsername}
                    onChange={(e) => setCoachUsername(e.target.value)}
                    placeholder="coach_ali"
                    className="w-full min-h-[44px] ps-9 pe-3 rounded-xl bg-white dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 font-mono text-sm focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <p className="text-[11px] font-medium">
                  {usernameStatus === 'idle' && (
                    <span className="text-neutral-500">
                      {isAr
                        ? 'حروف إنجليزية صغيرة وأرقام و _ فقط (ليبحث عنك المتدربون باليوزر).'
                        : 'Lowercase letters, numbers, or _ (3-30 chars) so athletes can find you.'}
                    </span>
                  )}
                  {usernameStatus === 'invalid' && (
                    <span className="text-rose-500">
                      {isAr
                        ? 'استخدم 3 إلى 30 حرفاً (a-z, 0-9, _) بدون مسافات.'
                        : 'Use 3–30 chars (a-z, 0-9, _) with no spaces.'}
                    </span>
                  )}
                  {usernameStatus === 'checking' && (
                    <span className="text-neutral-500">
                      {isAr ? 'جاري التحقق من التوفر...' : 'Checking availability...'}
                    </span>
                  )}
                  {usernameStatus === 'available' && (
                    <span className="text-emerald-600 dark:text-emerald-400">
                      {isAr
                        ? `متاح: @${cleanCoachUsername}`
                        : `Available: @${cleanCoachUsername}`}
                    </span>
                  )}
                  {usernameStatus === 'taken' && (
                    <span className="text-rose-500">
                      {isAr ? 'محجوز لمدرب آخر — جرّب يوزر غيره.' : 'Already taken — try another.'}
                    </span>
                  )}
                </p>
              </div>

              <CoachPermissionsPanel compact value={coachPerms} onChange={setCoachPerms} />
            </div>
          )}

          <div className="flex items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
            <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
            <span>{t.apex.roleOnboardingNote}</span>
          </div>

          {selectedRole === 'coach' && !coachUsernameReady && (
            <p className="text-xs font-medium text-amber-600 dark:text-amber-400">
              {isAr
                ? 'أدخل اسم مستخدم متاح للمدرب (@username) أعلاه لتفعيل زر المتابعة.'
                : 'Enter an available coach @username above to enable Continue.'}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting || !coachUsernameReady}
            className="w-full min-h-[48px] px-6 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-semibold cursor-pointer transition-colors"
          >
            {submitting
              ? t.common.loading
              : selectedRole === 'athlete' && (selectedGym || selectedCoach)
                ? isAr
                  ? `متابعة وإرسال طلب الانضمام إلى ${selectedGym?.coachName || selectedCoach?.coachName}`
                  : `Continue & Send Join Request to ${selectedGym?.coachName || selectedCoach?.coachName}`
                : t.apex.roleOnboardingConfirm}
          </button>
        </form>
      </main>

      <div className="h-4" />
    </div>
  );
};
