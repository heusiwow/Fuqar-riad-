import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Ban,
  Building2,
  CheckCircle2,
  Clock,
  CreditCard,
  Edit3,
  Flag,
  LocateFixed,
  Lock,
  Mail,
  MapPin,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { IRAQ_GOVERNORATES, getGovernorateById, isWithinIraqBounds } from '../../data/iraqGovernorates';
import { useApp } from '../../context/AppContext';
import { GoogleGymLocationPicker } from '../maps/GoogleGymsMap';
import {
  deleteGymSubscription,
  deleteOrganizationMember,
  deleteSupportedGym,
  developerRenewCoachSubscription,
  developerSetCoachBanStatus,
  generateSafeId,
  isDeveloperAdminEmail,
  respondToCoachJoinRequest,
  reviewExerciseFlag,
  saveGymOrganization,
  saveGymSubscription,
  saveOrganizationMember,
  saveSupportedGym,
  subscribeAllGymSubscriptionsForDeveloper,
  subscribeAllJoinRequestsForDeveloper,
  subscribeAllUsersForDeveloper,
  subscribeExerciseFlags,
  subscribeGymOrganizations,
  subscribeOrganizationMembers,
} from '../../services/firestoreService';
import {
  CoachJoinRequest,
  ExerciseFlag,
  GymOrganization,
  GymSubscriptionRecord,
  Language,
  OrganizationMember,
  SubscriptionPaymentStatus,
  SupportedGym,
  UserProfile,
  UserRole,
} from '../../types/ironlog';
import { addLocalDaysKey, evaluateSubscriptionExpiry, getLocalDateKey } from '../../utils/calculations';
import { formatAppError } from '../../utils/errorMessages';
import { NumericInput } from '../common/NumericInput';

type DevTab = 'live_users' | 'coaches_subs' | 'gyms' | 'requests' | 'org_flags';

interface CoachSummaryRow {
  uid: string;
  name: string;
  email: string;
  username: string;
  gyms: SupportedGym[];
  accountStatus: 'active' | 'banned';
  banReason: string;
  subStatus: 'active' | 'expired' | 'suspended';
  subEndsAt: string;
  subPlan: string;
  subNotes: string;
  lastActiveAtIso: string;
}

export const GymAdminView: React.FC = () => {
  const {
    firebaseUser,
    isAdmin,
    language,
    t,
    showToast,
    supportedGyms,
    supportedGymContacts,
    coachDirectory,
  } = useApp();
  const isAr = language === 'ar';

  const isVerifiedDeveloper = Boolean(
    isAdmin &&
      firebaseUser?.emailVerified &&
      isDeveloperAdminEmail(firebaseUser.email)
  );

  const [devTab, setDevTab] = useState<DevTab>('live_users');
  const [orgs, setOrgs] = useState<GymOrganization[]>([]);
  const [members, setMembers] = useState<OrganizationMember[]>([]);
  const [flags, setFlags] = useState<ExerciseFlag[]>([]);
  const [allJoinRequests, setAllJoinRequests] = useState<CoachJoinRequest[]>([]);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [allMemberSubs, setAllMemberSubs] = useState<GymSubscriptionRecord[]>([]);
  const [flagFilter, setFlagFilter] = useState<'all' | 'open' | 'reviewed'>('all');

  // Live Users filters
  const [userSearch, setUserSearch] = useState('');
  const [userFilter, setUserFilter] = useState<'all' | 'online_now' | 'coach' | 'athlete' | 'banned'>('all');

  // Coach Ban & Platform Renewal editor state
  const [coachSearch, setCoachSearch] = useState('');
  const [banReasonDrafts, setBanReasonDrafts] = useState<Record<string, string>>({});
  const [busyBanUid, setBusyBanUid] = useState<string | null>(null);
  const [editingSubCoachUid, setEditingSubCoachUid] = useState<string | null>(null);
  const [coachSubStatus, setCoachSubStatus] = useState<'active' | 'expired' | 'suspended'>('active');
  const [coachSubEndsAt, setCoachSubEndsAt] = useState(() => addLocalDaysKey(30));
  const [coachSubPlan, setCoachSubPlan] = useState(isAr ? 'اشتراك شهري للمدرب' : 'Monthly Coach Plan');
  const [coachSubNotes, setCoachSubNotes] = useState('');
  const [savingCoachSub, setSavingCoachSub] = useState(false);

  // Developer Member Subscriptions Ledger state
  const [memberCoachUid, setMemberCoachUid] = useState('');
  const [memberName, setMemberName] = useState('');
  const [memberPhone, setMemberPhone] = useState('');
  const [memberTierName, setMemberTierName] = useState(isAr ? 'اشتراك شهري' : 'Monthly Pass');
  const [memberPrice, setMemberPrice] = useState<number>(50000);
  const [memberPaid, setMemberPaid] = useState<number>(50000);
  const [memberPaymentStatus, setMemberPaymentStatus] = useState<SubscriptionPaymentStatus>('paid');
  const [memberDays, setMemberDays] = useState<number>(30);
  const [memberStartDate, setMemberStartDate] = useState(() => getLocalDateKey());
  const [savingMemberSub, setSavingMemberSub] = useState(false);

  // Supported Gym + Coach editor state (internal silent coordinates, zero coordinate inputs in UI)
  const [editingGymId, setEditingGymId] = useState<string | null>(null);
  const [gymName, setGymName] = useState('');
  const [govId, setGovId] = useState<string>(IRAQ_GOVERNORATES[0].id);
  const [district, setDistrict] = useState('');
  const [address, setAddress] = useState('');
  const [internalLat, setInternalLat] = useState<number>(IRAQ_GOVERNORATES[0].latitude);
  const [internalLng, setInternalLng] = useState<number>(IRAQ_GOVERNORATES[0].longitude);
  const [gpsCapturedExact, setGpsCapturedExact] = useState(false);
  const [workingHours, setWorkingHours] = useState('');
  const [coachId, setCoachId] = useState('');
  const [coachName, setCoachName] = useState('');
  const [coachSpecialty, setCoachSpecialty] = useState('');
  const [coachExperience, setCoachExperience] = useState('');
  const [coachPhone, setCoachPhone] = useState('');
  const [coachEmail, setCoachEmail] = useState('');
  const [coachBio, setCoachBio] = useState('');
  const [gymIsActive, setGymIsActive] = useState(true);
  const [savingGym, setSavingGym] = useState(false);
  const [capturingGps, setCapturingGps] = useState(false);
  const [confirmDeleteGymId, setConfirmDeleteGymId] = useState<string | null>(null);
  const [gymGovFilter, setGymGovFilter] = useState<string>('all');

  // Org settings draft
  const [orgName, setOrgName] = useState('FORM Performance Club');
  const [orgLang, setOrgLang] = useState<Language>('en');
  const [allowSelfProgram, setAllowSelfProgram] = useState(true);
  const [requireYouthApproval, setRequireYouthApproval] = useState(true);
  const [savingOrg, setSavingOrg] = useState(false);

  // Add member form
  const [memUid, setMemUid] = useState('');
  const [memName, setMemName] = useState('');
  const [memRole, setMemRole] = useState<UserRole>('coach');
  const [savingMember, setSavingMember] = useState(false);
  const [confirmRemoveUid, setConfirmRemoveUid] = useState<string | null>(null);

  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!firebaseUser || !isVerifiedDeveloper) return;
    const unsubOrgs = subscribeGymOrganizations(firebaseUser.uid, (list) => {
      setOrgs(list);
      if (list[0]) {
        setOrgName(list[0].name);
        setOrgLang(list[0].defaultLanguage);
        setAllowSelfProgram(list[0].allowAthleteSelfProgram);
        setRequireYouthApproval(list[0].requireCoachApprovalForYouth);
      }
    });
    const unsubFlags = subscribeExerciseFlags(true, firebaseUser.uid, setFlags);
    const unsubReqs = subscribeAllJoinRequestsForDeveloper(setAllJoinRequests);
    const unsubUsers = subscribeAllUsersForDeveloper(setAllUsers);
    const unsubSubs = subscribeAllGymSubscriptionsForDeveloper(setAllMemberSubs);
    return () => {
      unsubOrgs();
      unsubFlags();
      unsubReqs();
      unsubUsers();
      unsubSubs();
    };
  }, [firebaseUser, isVerifiedDeveloper]);

  const activeOrg = orgs[0] ?? null;

  useEffect(() => {
    if (!activeOrg || !isVerifiedDeveloper) return;
    return subscribeOrganizationMembers(activeOrg.id, setMembers);
  }, [activeOrg?.id, isVerifiedDeveloper]);

  const contactByGymId = useMemo(() => {
    const map = new Map<string, (typeof supportedGymContacts)[number]>();
    for (const c of supportedGymContacts) {
      map.set(c.gymId, c);
    }
    return map;
  }, [supportedGymContacts]);

  const liveMetrics = useMemo(() => {
    const onlineCutoff = nowTick - 15 * 60 * 1000;
    const todayCutoff = nowTick - 24 * 60 * 60 * 1000;
    let activeNow = 0;
    let activeToday = 0;
    let athletes = 0;
    let coaches = 0;
    let banned = 0;

    for (const u of allUsers) {
      const ts = u.lastActiveAtIso ? new Date(u.lastActiveAtIso).getTime() : 0;
      if (ts >= onlineCutoff) activeNow += 1;
      if (ts >= todayCutoff) activeToday += 1;
      if (u.role === 'coach') coaches += 1;
      else if (u.role === 'athlete' || !u.role) athletes += 1;
      if (u.accountStatus === 'banned') banned += 1;
    }

    return {
      total: allUsers.length,
      activeNow,
      activeToday,
      athletes,
      coaches,
      banned,
    };
  }, [allUsers, nowTick]);

  const filteredUsers = useMemo(() => {
    const onlineCutoff = nowTick - 15 * 60 * 1000;
    const q = userSearch.trim().toLowerCase();
    return allUsers.filter((u) => {
      const ts = u.lastActiveAtIso ? new Date(u.lastActiveAtIso).getTime() : 0;
      if (userFilter === 'online_now' && ts < onlineCutoff) return false;
      if (userFilter === 'coach' && u.role !== 'coach') return false;
      if (userFilter === 'athlete' && u.role !== 'athlete' && Boolean(u.role)) return false;
      if (userFilter === 'banned' && u.accountStatus !== 'banned') return false;
      if (q) {
        const hay = `${u.displayName || ''} ${u.email || ''} ${u.coachUsername || ''} ${u.uid}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allUsers, userFilter, userSearch, nowTick]);

  const coachRows = useMemo<CoachSummaryRow[]>(() => {
    const map = new Map<string, CoachSummaryRow>();

    for (const u of allUsers) {
      if (u.role !== 'coach') continue;
      map.set(u.uid, {
        uid: u.uid,
        name: u.displayName || (isAr ? 'كابتن' : 'Coach'),
        email: u.email || '',
        username: u.coachUsername || '',
        gyms: [],
        accountStatus: u.accountStatus === 'banned' ? 'banned' : 'active',
        banReason: u.banReason || '',
        subStatus:
          u.coachSubscriptionStatus === 'expired' || u.coachSubscriptionStatus === 'suspended'
            ? u.coachSubscriptionStatus
            : 'active',
        subEndsAt: u.coachSubscriptionEndsAt || '',
        subPlan: u.coachSubscriptionPlan || '',
        subNotes: u.coachSubscriptionNotes || '',
        lastActiveAtIso: u.lastActiveAtIso || '',
      });
    }

    for (const entry of coachDirectory) {
      const existing = map.get(entry.coachId);
      if (existing) {
        if (!existing.username) existing.username = entry.username;
        if (!existing.name && entry.coachName) existing.name = entry.coachName;
      } else {
        map.set(entry.coachId, {
          uid: entry.coachId,
          name: entry.coachName || entry.username,
          email: '',
          username: entry.username,
          gyms: [],
          accountStatus: entry.isActive === false ? 'banned' : 'active',
          banReason: '',
          subStatus: 'active',
          subEndsAt: '',
          subPlan: '',
          subNotes: '',
          lastActiveAtIso: '',
        });
      }
    }

    for (const gym of supportedGyms) {
      const existing = map.get(gym.coachId);
      if (existing) {
        existing.gyms.push(gym);
      } else {
        const contact = contactByGymId.get(gym.id);
        map.set(gym.coachId, {
          uid: gym.coachId,
          name: gym.coachName,
          email: contact?.coachEmail || '',
          username: gym.coachUsername || '',
          gyms: [gym],
          accountStatus: 'active',
          banReason: '',
          subStatus: 'active',
          subEndsAt: '',
          subPlan: '',
          subNotes: '',
          lastActiveAtIso: '',
        });
      }
    }

    const q = coachSearch.trim().toLowerCase();
    return Array.from(map.values()).filter((c) => {
      if (!q) return true;
      const hay = `${c.name} ${c.email} ${c.username} ${c.uid} ${c.gyms.map((g) => g.name).join(' ')}`.toLowerCase();
      return hay.includes(q);
    });
  }, [allUsers, coachDirectory, supportedGyms, contactByGymId, coachSearch, isAr]);

  const filteredGyms = useMemo(() => {
    if (gymGovFilter === 'all') return supportedGyms;
    return supportedGyms.filter((g) => g.governorateId === gymGovFilter);
  }, [supportedGyms, gymGovFilter]);

  const filteredFlags = useMemo(() => {
    if (flagFilter === 'all') return flags;
    return flags.filter((f) => f.status === flagFilter);
  }, [flags, flagFilter]);

  if (!isVerifiedDeveloper) {
    return (
      <div className="py-16 text-center bg-white dark:bg-[#17171A] border border-neutral-200/80 dark:border-white/[0.07] rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.03)] dark:shadow-none p-6 space-y-2">
        <Lock className="w-8 h-8 text-neutral-400 mx-auto" />
        <p className="text-sm font-semibold text-neutral-700 dark:text-neutral-200">
          {isAr
            ? 'هذه الواجهة خاصة وحصرية لحساب المطور فقط.'
            : 'Developer Control Panel is strictly restricted to the verified developer account.'}
        </p>
        <p className="text-xs text-neutral-500">
          {isAr
            ? 'لا يمكن لأي مستخدم أو مدرب آخر الوصول إليها أو تعديل القاعات.'
            : 'Other coaches and athletes cannot access or modify system gyms.'}
        </p>
      </div>
    );
  }

  const formatRelativeTime = (iso?: string) => {
    if (!iso) return isAr ? 'غير متصل بعد' : 'No activity yet';
    const ms = new Date(iso).getTime();
    if (!Number.isFinite(ms)) return '—';
    const diffMin = Math.max(0, Math.floor((nowTick - ms) / 60000));
    if (diffMin <= 15) return isAr ? 'نشط الآن' : 'Active now';
    if (diffMin < 60) return isAr ? `منذ ${diffMin} د` : `${diffMin}m ago`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return isAr ? `منذ ${diffHr} س` : `${diffHr}h ago`;
    const diffDays = Math.floor(diffHr / 24);
    return isAr ? `منذ ${diffDays} ي` : `${diffDays}d ago`;
  };

  const resetGymForm = () => {
    setEditingGymId(null);
    setGymName('');
    setGovId(IRAQ_GOVERNORATES[0].id);
    setDistrict('');
    setAddress('');
    setInternalLat(IRAQ_GOVERNORATES[0].latitude);
    setInternalLng(IRAQ_GOVERNORATES[0].longitude);
    setGpsCapturedExact(false);
    setWorkingHours('');
    setCoachId('');
    setCoachName('');
    setCoachSpecialty('');
    setCoachExperience('');
    setCoachPhone('');
    setCoachEmail('');
    setCoachBio('');
    setGymIsActive(true);
  };

  const handleGovernorateChange = (nextGovId: string) => {
    setGovId(nextGovId);
    const gov = getGovernorateById(nextGovId);
    if (gov && !gpsCapturedExact) {
      setInternalLat(gov.latitude);
      setInternalLng(gov.longitude);
    }
  };

  const handleCaptureGps = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      showToast(isAr ? 'الموقع غير مدعوم على هذا الجهاز' : 'Geolocation unavailable', 'error');
      return;
    }
    setCapturingGps(true);
    const applyPos = (pos: GeolocationPosition) => {
      setCapturingGps(false);
      if (!isWithinIraqBounds(pos.coords.latitude, pos.coords.longitude)) {
        showToast(
          isAr
            ? 'الموقع خارج العراق — حدّد قاعة داخل العراق فقط.'
            : 'Location is outside Iraq — select a gym within Iraq.',
          'error'
        );
        return;
      }
      setInternalLat(pos.coords.latitude);
      setInternalLng(pos.coords.longitude);
      setGpsCapturedExact(true);
      showToast(isAr ? 'تم تحديد موقع القاعة' : 'Gym GPS captured');
    };
    navigator.geolocation.getCurrentPosition(
      applyPos,
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setCapturingGps(false);
          showToast(
            isAr
              ? 'إذن الموقع مرفوض. فعّله من إعدادات المتصفح.'
              : 'Location blocked. Enable it in browser settings.',
            'error'
          );
          return;
        }
        navigator.geolocation.getCurrentPosition(
          applyPos,
          () => {
            setCapturingGps(false);
            showToast(
              isAr
                ? 'ما قدرنا نقرأ الموقع — تأكد من GPS والنت.'
                : 'Could not read GPS location.',
              'error'
            );
          },
          { enableHighAccuracy: false, timeout: 8000, maximumAge: 180000 }
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  };

  const startEditGym = (gym: SupportedGym) => {
    const contact = contactByGymId.get(gym.id);
    setEditingGymId(gym.id);
    setGymName(gym.name);
    setGovId(gym.governorateId);
    setDistrict(gym.district || '');
    setAddress(gym.address || '');
    setInternalLat(gym.latitude);
    setInternalLng(gym.longitude);
    setGpsCapturedExact(true);
    setWorkingHours(gym.workingHours || '');
    setCoachId(gym.coachId);
    setCoachName(gym.coachName);
    setCoachSpecialty(gym.coachSpecialty || '');
    setCoachExperience(gym.coachExperience || '');
    setCoachPhone(contact?.coachPhone || '');
    setCoachEmail(contact?.coachEmail || '');
    setCoachBio(gym.coachBio || '');
    setGymIsActive(gym.isActive !== false);
  };

  const handleSaveGym = async (e: React.FormEvent) => {
    e.preventDefault();
    const gov = getGovernorateById(govId) ?? IRAQ_GOVERNORATES[0];
    if (!gymName.trim() || !coachId.trim() || !coachName.trim()) {
      showToast(
        isAr ? 'أدخل اسم القاعة ومعرّف الكابتن (UID) واسم الكابتن' : 'Gym name, Coach UID, and Coach Name are required',
        'error'
      );
      return;
    }
    setSavingGym(true);
    try {
      const matchedCoach = coachDirectory.find((c) => c.coachId === coachId.trim());
      await saveSupportedGym(
        {
          id: editingGymId || undefined,
          name: gymName.trim(),
          governorateId: gov.id,
          governorateAr: gov.nameAr,
          governorateEn: gov.nameEn,
          district: district.trim(),
          address: address.trim(),
          latitude: internalLat || gov.latitude,
          longitude: internalLng || gov.longitude,
          coachId: coachId.trim(),
          coachName: coachName.trim(),
          coachUsername: matchedCoach?.username,
          coachSpecialty: coachSpecialty.trim(),
          coachExperience: coachExperience.trim(),
          coachBio: coachBio.trim(),
          workingHours: workingHours.trim(),
          isActive: gymIsActive,
        },
        {
          coachPhone: coachPhone.trim(),
          coachEmail: coachEmail.trim(),
        },
        Boolean(editingGymId)
      );
      showToast(editingGymId ? t.common.savedSuccess : isAr ? 'تمت إضافة القاعة والكابتن بنجاح' : 'Gym & Coach added');
      resetGymForm();
    } catch (err) {
      showToast(formatAppError(err, language, t.common.errorGeneric), 'error');
    } finally {
      setSavingGym(false);
    }
  };

  const handleToggleGymActive = async (gym: SupportedGym) => {
    const contact = contactByGymId.get(gym.id);
    try {
      await saveSupportedGym(
        {
          ...gym,
          isActive: !gym.isActive,
        },
        {
          coachPhone: contact?.coachPhone || '',
          coachEmail: contact?.coachEmail || '',
        },
        true
      );
      showToast(t.common.savedSuccess);
    } catch (err) {
      showToast(formatAppError(err, language, t.common.errorGeneric), 'error');
    }
  };

  const handleDeleteGym = async (gymId: string) => {
    try {
      await deleteSupportedGym(gymId);
      setConfirmDeleteGymId(null);
      if (editingGymId === gymId) resetGymForm();
      showToast(t.common.savedSuccess);
    } catch (err) {
      showToast(formatAppError(err, language, t.common.errorGeneric), 'error');
    }
  };

  const handleToggleUserBan = async (targetUid: string, currentlyBanned: boolean, labelName: string) => {
    if (targetUid === firebaseUser?.uid) return;
    setBusyBanUid(targetUid);
    try {
      const reason = currentlyBanned ? '' : (banReasonDrafts[targetUid] || '').trim();
      await developerSetCoachBanStatus(targetUid, !currentlyBanned, reason);
      showToast(
        !currentlyBanned
          ? isAr
            ? `تم حظر ومنع «${labelName}» من استخدام التطبيق`
            : `Banned ${labelName} from the app`
          : isAr
            ? `تم إلغاء الحظر عن «${labelName}»`
            : `Unbanned ${labelName}`
      );
    } catch (err) {
      showToast(formatAppError(err, language, t.common.errorGeneric), 'error');
    } finally {
      setBusyBanUid(null);
    }
  };

  const openCoachSubEditor = (coach: CoachSummaryRow) => {
    setEditingSubCoachUid(coach.uid);
    setCoachSubStatus('active');
    setCoachSubEndsAt(
      coach.subEndsAt && coach.subEndsAt > getLocalDateKey()
        ? addLocalDaysKey(30, coach.subEndsAt)
        : addLocalDaysKey(30)
    );
    setCoachSubPlan(coach.subPlan || (isAr ? 'اشتراك شهري للمدرب' : 'Monthly Coach Plan'));
    setCoachSubNotes(coach.subNotes || '');
  };

  const handleSaveCoachSub = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSubCoachUid) return;
    setSavingCoachSub(true);
    try {
      await developerRenewCoachSubscription(editingSubCoachUid, {
        status: coachSubStatus,
        endsAt: coachSubEndsAt,
        planLabel: coachSubPlan.trim() || (isAr ? 'اشتراك مدرب' : 'Coach Plan'),
        notes: coachSubNotes.trim(),
      });
      setEditingSubCoachUid(null);
      showToast(isAr ? 'تم تحديث وتجديد اشتراك المدرب بنجاح' : 'Coach subscription updated');
    } catch (err) {
      showToast(formatAppError(err, language, t.common.errorGeneric), 'error');
    } finally {
      setSavingCoachSub(false);
    }
  };

  const handleCreateMemberSub = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetCoachUid = memberCoachUid.trim() || coachRows[0]?.uid || firebaseUser?.uid || '';
    if (!targetCoachUid || !memberName.trim()) {
      showToast(isAr ? 'اختر المدرب واكتب اسم المشترك' : 'Select coach and enter member name', 'error');
      return;
    }
    setSavingMemberSub(true);
    try {
      const endDate = addLocalDaysKey(Math.max(1, memberDays), memberStartDate);
      const finalPaid =
        memberPaymentStatus === 'unpaid'
          ? 0
          : memberPaymentStatus === 'paid'
            ? memberPrice
            : Math.min(memberPrice, Math.max(0, memberPaid));
      await saveGymSubscription(
        targetCoachUid,
        {
          id: generateSafeId('gsub'),
          athleteUid: '',
          linkId: '',
          memberName: memberName.trim(),
          memberPhone: memberPhone.trim(),
          tierId: 'dev_manual',
          tierName: memberTierName.trim() || (isAr ? 'اشتراك قاعة' : 'Gym Pass'),
          tierPrice: memberPrice,
          amountPaid: finalPaid,
          currency: 'د.ع',
          paymentStatus: memberPaymentStatus,
          startDate: memberStartDate,
          endDate,
          status: endDate < getLocalDateKey() ? 'expired' : 'active',
          notes: isAr ? 'تحصيل وتجديد يدوي عبر المطور' : 'Manually collected & renewed by Developer',
        },
        false
      );
      setMemberName('');
      setMemberPhone('');
      showToast(isAr ? 'تم تسجيل وتجديد اشتراك المشترك' : 'Member subscription saved');
    } catch (err) {
      showToast(formatAppError(err, language, t.common.errorGeneric), 'error');
    } finally {
      setSavingMemberSub(false);
    }
  };

  const handleRenewMemberSub30d = async (sub: GymSubscriptionRecord) => {
    const todayKey = getLocalDateKey();
    const baseStart = sub.endDate >= todayKey ? sub.endDate : todayKey;
    const nextEnd = addLocalDaysKey(30, baseStart);
    try {
      await saveGymSubscription(
        sub.coachId,
        {
          ...sub,
          startDate: todayKey,
          endDate: nextEnd,
          amountPaid: sub.tierPrice,
          paymentStatus: 'paid',
          status: 'active',
        },
        true
      );
      showToast(isAr ? `تم تجديد اشتراك ${sub.memberName} 30 يوماً` : `Renewed ${sub.memberName} for 30 days`);
    } catch (err) {
      showToast(formatAppError(err, language, t.common.errorGeneric), 'error');
    }
  };

  const handleSaveOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    setSavingOrg(true);
    try {
      const orgId = activeOrg ? activeOrg.id : `org-${firebaseUser.uid.slice(0, 12)}`;
      await saveGymOrganization(
        {
          id: orgId,
          name: orgName.trim() || 'FORM Performance Club',
          ownerUid: firebaseUser.uid,
          defaultLanguage: orgLang,
          allowAthleteSelfProgram: allowSelfProgram,
          requireCoachApprovalForYouth: requireYouthApproval,
        },
        Boolean(activeOrg)
      );
      showToast(t.common.savedSuccess);
    } catch {
      showToast(t.common.errorGeneric, 'error');
    } finally {
      setSavingOrg(false);
    }
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrg || !memUid.trim() || !memName.trim()) return;
    setSavingMember(true);
    try {
      await saveOrganizationMember(
        {
          uid: memUid.trim(),
          organizationId: activeOrg.id,
          displayName: memName.trim(),
          role: memRole,
          status: 'active',
        },
        members.some((m) => m.uid === memUid.trim())
      );
      setMemUid('');
      setMemName('');
      showToast(t.common.savedSuccess);
    } catch {
      showToast(t.common.errorGeneric, 'error');
    } finally {
      setSavingMember(false);
    }
  };

  const handleMarkReviewed = async (flagId: string) => {
    try {
      await reviewExerciseFlag(flagId);
      showToast(t.common.savedSuccess);
    } catch (err) {
      showToast(formatAppError(err, language, t.common.errorGeneric), 'error');
    }
  };

  const handleUpdateMember = async (
    m: OrganizationMember,
    patch: Partial<Pick<OrganizationMember, 'role' | 'status'>>
  ) => {
    if (!activeOrg) return;
    try {
      await saveOrganizationMember(
        {
          uid: m.uid,
          organizationId: activeOrg.id,
          displayName: m.displayName,
          role: patch.role ?? m.role,
          status: patch.status ?? m.status,
        },
        true
      );
      showToast(t.common.savedSuccess);
    } catch (err) {
      showToast(formatAppError(err, language, t.common.errorGeneric), 'error');
    }
  };

  const handleRemoveMember = async (memberUid: string) => {
    if (!activeOrg) return;
    try {
      await deleteOrganizationMember(activeOrg.id, memberUid);
      setConfirmRemoveUid(null);
      showToast(t.common.savedSuccess);
    } catch (err) {
      showToast(formatAppError(err, language, t.common.errorGeneric), 'error');
    }
  };

  const formatTimestamp = (iso?: string) => {
    if (!iso) return '—';
    try {
      return new Intl.DateTimeFormat(isAr ? 'ar-IQ' : 'en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(iso));
    } catch {
      return iso.slice(0, 16).replace('T', ' ');
    }
  };

  const pendingReqCount = allJoinRequests.filter((r) => r.status === 'pending').length;

  return (
    <div className="space-y-6">
      {/* Private Developer Header */}
      <div className="bg-gradient-to-br from-white via-[#FAF8F3] to-emerald-50/40 dark:from-[#17171A] dark:via-[#17171A] dark:to-[#1E1A13] border border-neutral-200/85 dark:border-[#CFAF6B]/25 rounded-3xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
            <Shield className="w-4 h-4" />
            <span>
              {isAr ? 'واجهة المطور الحصرية' : 'Private Developer Console'} · {firebaseUser?.email}
            </span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <Building2 className="w-5 h-5 text-emerald-500" />
            {t.apex.adminTitle}
          </h1>
          <p className="text-xs sm:text-sm text-neutral-600 dark:text-neutral-400">
            {isAr
              ? 'إدارة المستخدمين والمدربين والاشتراكات والقاعات.'
              : 'Manage users, coaches, subscriptions & gyms.'}
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs tabular-nums shrink-0">
          <div className="px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#0F0F11] border border-emerald-500/35">
            <p className="text-neutral-500">{isAr ? 'نشط الآن' : 'Active Now'}</p>
            <p className="text-lg font-bold font-mono text-emerald-600 dark:text-emerald-400">
              {liveMetrics.activeNow}
            </p>
          </div>
          <div className="px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800">
            <p className="text-neutral-500">{isAr ? 'إجمالي الحسابات' : 'Total Users'}</p>
            <p className="text-lg font-bold font-mono">{liveMetrics.total}</p>
          </div>
          <div className="px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800">
            <p className="text-neutral-500">{isAr ? 'المدربون' : 'Coaches'}</p>
            <p className="text-lg font-bold font-mono text-amber-500">{coachRows.length}</p>
          </div>
          <div className="px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800">
            <p className="text-neutral-500">{isAr ? 'القاعات' : 'Gyms'}</p>
            <p className="text-lg font-bold font-mono">{supportedGyms.length}</p>
          </div>
        </div>
      </div>

      {/* Developer Mode Tabs */}
      <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-2xl bg-white dark:bg-[#17171A] border border-neutral-200 dark:border-neutral-800">
        <button
          type="button"
          onClick={() => setDevTab('live_users')}
          className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-2 cursor-pointer ${
            devTab === 'live_users'
              ? 'bg-emerald-600 text-white'
              : 'text-neutral-600 dark:text-neutral-400'
          }`}
        >
          <Activity className="w-4 h-4" />
          <span>{isAr ? `المستخدمون النشطون (${liveMetrics.activeNow})` : `Live Users (${liveMetrics.activeNow})`}</span>
        </button>
        <button
          type="button"
          onClick={() => setDevTab('coaches_subs')}
          className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-2 cursor-pointer ${
            devTab === 'coaches_subs'
              ? 'bg-emerald-600 text-white'
              : 'text-neutral-600 dark:text-neutral-400'
          }`}
        >
          <CreditCard className="w-4 h-4" />
          <span>{isAr ? `المدربون والاشتراكات (${coachRows.length})` : `Coaches & Renewals (${coachRows.length})`}</span>
        </button>
        <button
          type="button"
          onClick={() => setDevTab('gyms')}
          className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-2 cursor-pointer ${
            devTab === 'gyms'
              ? 'bg-emerald-600 text-white'
              : 'text-neutral-600 dark:text-neutral-400'
          }`}
        >
          <MapPin className="w-4 h-4" />
          <span>{isAr ? `القاعات (${supportedGyms.length})` : `Iraq Gyms (${supportedGyms.length})`}</span>
        </button>
        <button
          type="button"
          onClick={() => setDevTab('requests')}
          className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-2 cursor-pointer ${
            devTab === 'requests'
              ? 'bg-emerald-600 text-white'
              : 'text-neutral-600 dark:text-neutral-400'
          }`}
        >
          <UserCheck className="w-4 h-4" />
          <span>
            {isAr ? `طلبات الانضمام (${pendingReqCount})` : `Join Requests (${pendingReqCount})`}
          </span>
        </button>
        <button
          type="button"
          onClick={() => setDevTab('org_flags')}
          className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-2 cursor-pointer ${
            devTab === 'org_flags'
              ? 'bg-emerald-600 text-white'
              : 'text-neutral-600 dark:text-neutral-400'
          }`}
        >
          <Flag className="w-4 h-4" />
          <span>{isAr ? 'النادي والبلاغات' : 'Org & Flags'}</span>
        </button>
      </div>

      {/* TAB 1: Live Active Users (Zero manual assignment needed) */}
      {devTab === 'live_users' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3 text-xs tabular-nums">
            <div className="p-4 rounded-2xl bg-white dark:bg-[#17171A] border border-emerald-500/35 space-y-1">
              <p className="text-neutral-500">{isAr ? 'نشط الآن (آخر 15 د)' : 'Active Now (15m)'}</p>
              <p className="text-2xl font-bold font-mono text-emerald-600 dark:text-emerald-400">
                {liveMetrics.activeNow}
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-white dark:bg-[#17171A] border border-neutral-200 dark:border-neutral-800 space-y-1">
              <p className="text-neutral-500">{isAr ? 'نشط اليوم (24 ساعة)' : 'Active Today (24h)'}</p>
              <p className="text-2xl font-bold font-mono">{liveMetrics.activeToday}</p>
            </div>
            <div className="p-4 rounded-2xl bg-white dark:bg-[#17171A] border border-neutral-200 dark:border-neutral-800 space-y-1">
              <p className="text-neutral-500">{isAr ? 'اللاعبون' : 'Athletes'}</p>
              <p className="text-2xl font-bold font-mono">{liveMetrics.athletes}</p>
            </div>
            <div className="p-4 rounded-2xl bg-white dark:bg-[#17171A] border border-neutral-200 dark:border-neutral-800 space-y-1">
              <p className="text-neutral-500">{isAr ? 'المدربون' : 'Coaches'}</p>
              <p className="text-2xl font-bold font-mono text-amber-500">{liveMetrics.coaches}</p>
            </div>
            <div className="p-4 rounded-2xl bg-white dark:bg-[#17171A] border border-neutral-200 dark:border-neutral-800 space-y-1">
              <p className="text-neutral-500">{isAr ? 'حسابات محظورة' : 'Banned'}</p>
              <p className="text-2xl font-bold font-mono text-rose-500">{liveMetrics.banned}</p>
            </div>
          </div>

          <section className="bg-white dark:bg-[#17171A] border border-neutral-200/80 dark:border-white/[0.07] rounded-2xl p-5 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-neutral-400 absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder={
                    isAr ? 'ابحث بالاسم، الإيميل، @اليوزر أو UID...' : 'Search by name, email, @username or UID...'
                  }
                  className="w-full min-h-[42px] ps-10 pe-3.5 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-xs"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-neutral-100 dark:bg-[#0F0F11]">
                {(
                  [
                    ['all', isAr ? 'الكل' : 'All'],
                    ['online_now', isAr ? 'نشط الآن' : 'Online'],
                    ['coach', isAr ? 'مدربون' : 'Coaches'],
                    ['athlete', isAr ? 'لاعبون' : 'Athletes'],
                    ['banned', isAr ? 'محظورون' : 'Banned'],
                  ] as [typeof userFilter, string][]
                ).map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setUserFilter(k)}
                    className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold cursor-pointer ${
                      userFilter === k
                        ? 'bg-emerald-600 text-white'
                        : 'text-neutral-600 dark:text-neutral-400'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            {filteredUsers.length === 0 ? (
              <p className="text-xs text-neutral-500 py-6 text-center">{t.common.noResults}</p>
            ) : (
              <div className="space-y-2.5">
                {filteredUsers.map((u) => {
                  const online =
                    Boolean(u.lastActiveAtIso) &&
                    nowTick - new Date(u.lastActiveAtIso!).getTime() <= 15 * 60 * 1000;
                  const banned = u.accountStatus === 'banned';
                  const isSelf = u.uid === firebaseUser?.uid;
                  return (
                    <div
                      key={u.uid}
                      className="p-3.5 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              banned ? 'bg-rose-500' : online ? 'bg-emerald-500' : 'bg-neutral-400'
                            }`}
                          />
                          <strong className="text-sm">{u.displayName || (isAr ? 'مستخدم' : 'User')}</strong>
                          <span className="font-semibold text-neutral-500">
                            · {u.role === 'coach' ? (isAr ? 'مدرب' : 'Coach') : isAr ? 'رياضي' : 'Athlete'}
                          </span>
                          {u.coachUsername && (
                            <span className="font-mono text-amber-600 dark:text-amber-400">
                              @{u.coachUsername}
                            </span>
                          )}
                          {banned && (
                            <span className="font-bold text-rose-500">
                              · {isAr ? 'محظور' : 'BANNED'}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-neutral-500">
                          {u.email && (
                            <span className="font-mono" dir="ltr">
                              {u.email}
                            </span>
                          )}
                          <span className="font-mono">{u.uid}</span>
                          <span className={online ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : ''}>
                            · {formatRelativeTime(u.lastActiveAtIso)}
                          </span>
                        </div>
                      </div>

                      {!isSelf && (
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {!banned && (
                            <input
                              type="text"
                              value={banReasonDrafts[u.uid] || ''}
                              onChange={(e) =>
                                setBanReasonDrafts((prev) => ({ ...prev, [u.uid]: e.target.value }))
                              }
                              placeholder={isAr ? 'سبب الحظر (اختياري)' : 'Ban reason (optional)'}
                              className="min-h-[36px] px-2.5 rounded-lg bg-white dark:bg-[#17171A] border border-neutral-200 dark:border-neutral-800 text-[11px] w-44"
                            />
                          )}
                          <button
                            type="button"
                            disabled={busyBanUid === u.uid}
                            onClick={() =>
                              void handleToggleUserBan(u.uid, banned, u.displayName || u.email || u.uid)
                            }
                            className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                              banned
                                ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                                : 'border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/15 text-rose-600 dark:text-rose-300'
                            }`}
                          >
                            <Ban className="w-3.5 h-3.5" />
                            <span>{banned ? (isAr ? 'إلغاء الحظر' : 'Unban') : isAr ? 'حظر / منع' : 'Ban'}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: Coaches Moderation, Banning & Exclusive Manual Subscription Renewals */}
      {devTab === 'coaches_subs' && (
        <div className="space-y-6">
          <section className="bg-white dark:bg-[#17171A] border border-neutral-200/80 dark:border-white/[0.07] rounded-2xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-amber-500" />
                  {isAr ? 'إدارة المدربين، الحظر، وتجديد اشتراك المدرب (حصراً عند المطور)' : 'Coach Moderation, Bans & Platform Subscriptions'}
                </h2>
                <p className="text-xs text-neutral-500 mt-0.5">
                  {isAr
                    ? 'يمكنك حظر أو منع أي مدرب من التطبيق، أو تجديد اشتراكه يدوياً بعد استلام المبلغ.'
                    : 'Ban/unban coaches across the app and renew their subscriptions manually after manual fee collection.'}
                </p>
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="w-4 h-4 text-neutral-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={coachSearch}
                  onChange={(e) => setCoachSearch(e.target.value)}
                  placeholder={isAr ? 'بحث عن مدرب...' : 'Search coaches...'}
                  className="w-full min-h-[40px] ps-9 pe-3 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-xs"
                />
              </div>
            </div>

            {coachRows.length === 0 ? (
              <p className="text-xs text-neutral-500 py-6 text-center">{t.common.noResults}</p>
            ) : (
              <div className="space-y-3">
                {coachRows.map((c) => {
                  const isEditingThisSub = editingSubCoachUid === c.uid;
                  const isBanned = c.accountStatus === 'banned';
                  return (
                    <div
                      key={c.uid}
                      className={`p-4 rounded-2xl border space-y-3 ${
                        isBanned
                          ? 'bg-rose-500/6 border-rose-500/35'
                          : 'bg-neutral-50 dark:bg-[#0F0F11] border-neutral-200 dark:border-neutral-800'
                      }`}
                    >
                      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                        <div className="space-y-1 min-w-0 text-xs">
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                            <strong className="text-sm">{c.name}</strong>
                            {c.username && (
                              <span className="font-mono font-bold text-amber-600 dark:text-amber-400">
                                @{c.username}
                              </span>
                            )}
                            <span
                              className={`font-semibold ${
                                isBanned
                                  ? 'text-rose-500'
                                  : c.subStatus === 'active'
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-amber-600 dark:text-amber-400'
                              }`}
                            >
                              ·{' '}
                              {isBanned
                                ? isAr
                                  ? 'محظور من التطبيق'
                                  : 'Banned'
                                : c.subStatus === 'active'
                                  ? isAr
                                    ? 'اشتراك المدرب فعّال'
                                    : 'Subscription Active'
                                  : c.subStatus === 'expired'
                                    ? isAr
                                      ? 'الاشتراك منتهي'
                                      : 'Expired'
                                    : isAr
                                      ? 'موقوف مؤقتاً'
                                      : 'Suspended'}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-neutral-500">
                            {c.email && (
                              <span className="font-mono" dir="ltr">
                                {c.email}
                              </span>
                            )}
                            <span className="font-mono">{c.uid}</span>
                            {c.subEndsAt && (
                              <span className="font-mono tabular-nums">
                                · {isAr ? 'ينتهي:' : 'Ends:'} {c.subEndsAt}
                              </span>
                            )}
                            {c.lastActiveAtIso && (
                              <span>· {formatRelativeTime(c.lastActiveAtIso)}</span>
                            )}
                          </div>
                          {c.gyms.length > 0 && (
                            <p className="text-[11px] text-neutral-600 dark:text-neutral-300">
                              {isAr ? 'القاعات:' : 'Gyms:'} {c.gyms.map((g) => g.name).join(' · ')}
                            </p>
                          )}
                          {c.banReason && isBanned && (
                            <p className="text-[11px] text-rose-500">{c.banReason}</p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              isEditingThisSub ? setEditingSubCoachUid(null) : openCoachSubEditor(c)
                            }
                            className="min-h-[38px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            <span>{isAr ? 'تجديد / تعديل الاشتراك' : 'Renew / Status'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setCoachId(c.uid);
                              setCoachName(c.name);
                              if (c.email) setCoachEmail(c.email);
                              setDevTab('gyms');
                            }}
                            className="min-h-[38px] px-3 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#17171A] text-xs font-medium cursor-pointer"
                          >
                            {isAr ? 'تعيين قاعة' : 'Assign Gym'}
                          </button>
                          {c.uid !== firebaseUser?.uid && (
                            <button
                              type="button"
                              disabled={busyBanUid === c.uid}
                              onClick={() => void handleToggleUserBan(c.uid, isBanned, c.name)}
                              className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                                isBanned
                                  ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                                  : 'border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/15 text-rose-600 dark:text-rose-300'
                              }`}
                            >
                              <Ban className="w-3.5 h-3.5" />
                              <span>{isBanned ? (isAr ? 'إلغاء الحظر' : 'Unban') : isAr ? 'منع / حظر' : 'Ban Coach'}</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {!isBanned && (
                        <input
                          type="text"
                          value={banReasonDrafts[c.uid] || ''}
                          onChange={(e) =>
                            setBanReasonDrafts((prev) => ({ ...prev, [c.uid]: e.target.value }))
                          }
                          placeholder={isAr ? 'اكتب سبب المنع قبل الحظر (اختياري)...' : 'Optional ban reason...'}
                          className="w-full sm:w-80 min-h-[34px] px-3 rounded-lg bg-white dark:bg-[#17171A] border border-neutral-200 dark:border-neutral-800 text-[11px]"
                        />
                      )}

                      {isEditingThisSub && (
                        <form
                          onSubmit={handleSaveCoachSub}
                          className="p-4 rounded-xl bg-white dark:bg-[#17171A] border border-emerald-500/35 space-y-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                              {isAr ? `تجديد اشتراك المدرب: ${c.name}` : `Renew Coach Subscription: ${c.name}`}
                            </p>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {[30, 90, 365].map((days) => (
                                <button
                                  key={days}
                                  type="button"
                                  onClick={() => {
                                    setCoachSubStatus('active');
                                    setCoachSubEndsAt(addLocalDaysKey(days));
                                  }}
                                  className="min-h-[30px] px-2.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold cursor-pointer"
                                >
                                  +{days} {isAr ? 'يوم' : 'd'}
                                </button>
                              ))}
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                            <div className="space-y-1">
                              <label className="text-[11px] text-neutral-500">
                                {isAr ? 'الحالة' : 'Status'}
                              </label>
                              <select
                                value={coachSubStatus}
                                onChange={(e) =>
                                  setCoachSubStatus(e.target.value as 'active' | 'expired' | 'suspended')
                                }
                                className="w-full min-h-[38px] px-2.5 rounded-lg bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-xs"
                              >
                                <option value="active">{isAr ? 'فعّال' : 'Active'}</option>
                                <option value="expired">{isAr ? 'منتهي' : 'Expired'}</option>
                                <option value="suspended">{isAr ? 'موقوف' : 'Suspended'}</option>
                              </select>
                            </div>
                            <div className="space-y-1">
                              <label className="text-[11px] text-neutral-500">
                                {isAr ? 'تاريخ الانتهاء' : 'End Date'}
                              </label>
                              <input
                                type="date"
                                required
                                value={coachSubEndsAt}
                                onChange={(e) => setCoachSubEndsAt(e.target.value)}
                                className="w-full min-h-[38px] px-2.5 rounded-lg bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 font-mono text-xs"
                              />
                            </div>
                            <div className="space-y-1">
                              <label className="text-[11px] text-neutral-500">
                                {isAr ? 'اسم الباقة' : 'Plan Label'}
                              </label>
                              <input
                                type="text"
                                value={coachSubPlan}
                                onChange={(e) => setCoachSubPlan(e.target.value)}
                                className="w-full min-h-[38px] px-2.5 rounded-lg bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-xs"
                              />
                            </div>
                          </div>

                          <input
                            type="text"
                            value={coachSubNotes}
                            onChange={(e) => setCoachSubNotes(e.target.value)}
                            placeholder={isAr ? 'ملاحظات التحصيل اليدوي (اختياري)...' : 'Manual collection notes...'}
                            className="w-full min-h-[38px] px-3 rounded-lg bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-xs"
                          />

                          <div className="flex items-center gap-2">
                            <button
                              type="submit"
                              disabled={savingCoachSub}
                              className="min-h-[40px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
                            >
                              {savingCoachSub ? t.common.loading : isAr ? 'حفظ وتجديد الاشتراك' : 'Save & Renew'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingSubCoachUid(null)}
                              className="min-h-[40px] px-4 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs cursor-pointer"
                            >
                              {t.common.cancel}
                            </button>
                          </div>
                        </form>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Developer Overview of Gym Member Subscriptions Ledger */}
          <section className="bg-white dark:bg-[#17171A] border border-neutral-200/80 dark:border-white/[0.07] rounded-2xl p-5 space-y-4">
            <div>
              <h2 className="text-base font-bold flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-emerald-500" />
                {isAr
                  ? `سجل اشتراكات اللاعبين في القاعات (${allMemberSubs.length})`
                  : `Gym Member Subscriptions Ledger (${allMemberSubs.length})`}
              </h2>
              <p className="text-xs text-neutral-500 mt-0.5">
                {isAr
                  ? 'اشتراكات لاعبي القاعات. اشتراك الكابتن يتجدد من الأعلى.'
                  : 'Gym member subscriptions. Coach plans renew above.'}
              </p>
            </div>

            <form
              onSubmit={handleCreateMemberSub}
              className="p-4 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                <select
                  value={memberCoachUid}
                  onChange={(e) => setMemberCoachUid(e.target.value)}
                  className="min-h-[40px] px-3 rounded-xl bg-white dark:bg-[#17171A] border border-neutral-200 dark:border-neutral-800 text-xs"
                >
                  <option value="">
                    {coachRows.length > 0
                      ? isAr
                        ? `المدرب الافتراضي (${coachRows[0].name})`
                        : `Default Coach (${coachRows[0].name})`
                      : isAr
                        ? 'حساب المطور'
                        : 'Developer Account'}
                  </option>
                  {coachRows.map((c) => (
                    <option key={c.uid} value={c.uid}>
                      {c.name} {c.username ? `(@${c.username})` : ''}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  value={memberName}
                  onChange={(e) => setMemberName(e.target.value)}
                  placeholder={isAr ? 'اسم المشترك *' : 'Member Name *'}
                  className="min-h-[40px] px-3 rounded-xl bg-white dark:bg-[#17171A] border border-neutral-200 dark:border-neutral-800 text-xs"
                />
                <input
                  type="tel"
                  dir="ltr"
                  value={memberPhone}
                  onChange={(e) => setMemberPhone(e.target.value)}
                  placeholder={isAr ? 'رقم الهاتف' : 'Phone'}
                  className="min-h-[40px] px-3 rounded-xl bg-white dark:bg-[#17171A] border border-neutral-200 dark:border-neutral-800 font-mono text-xs"
                />
                <input
                  type="text"
                  value={memberTierName}
                  onChange={(e) => setMemberTierName(e.target.value)}
                  placeholder={isAr ? 'الفئة (مثال: شهري)' : 'Tier Name'}
                  className="min-h-[40px] px-3 rounded-xl bg-white dark:bg-[#17171A] border border-neutral-200 dark:border-neutral-800 text-xs"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 items-end">
                <div className="space-y-1">
                  <label className="text-[11px] text-neutral-500">{isAr ? 'السعر (د.ع)' : 'Price'}</label>
                  <NumericInput
                    value={memberPrice}
                    min={0}
                    fallbackValue={0}
                    onChange={(v) => {
                      setMemberPrice(v);
                      if (memberPaymentStatus === 'paid') setMemberPaid(v);
                    }}
                    className="w-full min-h-[38px] px-2.5 rounded-lg bg-white dark:bg-[#17171A] border border-neutral-200 dark:border-neutral-800 font-mono tabular-nums text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] text-neutral-500">{isAr ? 'المدة (يوم)' : 'Days'}</label>
                  <NumericInput
                    value={memberDays}
                    min={1}
                    max={1825}
                    fallbackValue={30}
                    onChange={(v) => setMemberDays(Math.round(v))}
                    className="w-full min-h-[38px] px-2.5 rounded-lg bg-white dark:bg-[#17171A] border border-neutral-200 dark:border-neutral-800 font-mono tabular-nums text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] text-neutral-500">{isAr ? 'تاريخ البدء' : 'Start'}</label>
                  <input
                    type="date"
                    value={memberStartDate}
                    onChange={(e) => setMemberStartDate(e.target.value)}
                    className="w-full min-h-[38px] px-2.5 rounded-lg bg-white dark:bg-[#17171A] border border-neutral-200 dark:border-neutral-800 font-mono text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] text-neutral-500">{isAr ? 'الدفع' : 'Payment'}</label>
                  <select
                    value={memberPaymentStatus}
                    onChange={(e) => setMemberPaymentStatus(e.target.value as SubscriptionPaymentStatus)}
                    className="w-full min-h-[38px] px-2.5 rounded-lg bg-white dark:bg-[#17171A] border border-neutral-200 dark:border-neutral-800 text-xs"
                  >
                    <option value="paid">{isAr ? 'مدفوع' : 'Paid'}</option>
                    <option value="partial">{isAr ? 'جزئي' : 'Partial'}</option>
                    <option value="unpaid">{isAr ? 'غير مدفوع' : 'Unpaid'}</option>
                  </select>
                </div>
                <button
                  type="submit"
                  disabled={savingMemberSub}
                  className="min-h-[38px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
                >
                  {savingMemberSub ? '...' : isAr ? 'إضافة / تجديد' : 'Add Record'}
                </button>
              </div>
            </form>

            {allMemberSubs.length === 0 ? (
              <p className="text-xs text-neutral-500 text-center py-4">
                {isAr ? 'لا توجد اشتراكات مسجلة بعد.' : 'No member subscriptions recorded yet.'}
              </p>
            ) : (
              <div className="space-y-2.5">
                {allMemberSubs.map((sub) => {
                  const info = evaluateSubscriptionExpiry(sub, getLocalDateKey());
                  return (
                    <div
                      key={sub.id}
                      className="p-3.5 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <strong className="text-sm">{sub.memberName}</strong>
                          <span className="font-mono text-neutral-500">{sub.tierName}</span>
                          <span
                            className={`font-semibold ${
                              info.state === 'expired'
                                ? 'text-rose-500'
                                : info.state === 'expiring_soon'
                                  ? 'text-amber-500'
                                  : 'text-emerald-500'
                            }`}
                          >
                            · {info.state === 'expired' ? (isAr ? 'منتهي' : 'Expired') : `${info.daysLeft}d`}
                          </span>
                        </div>
                        <p className="text-[11px] text-neutral-500 font-mono tabular-nums">
                          {sub.startDate} → {sub.endDate} · {sub.amountPaid.toLocaleString('en-US')}/
                          {sub.tierPrice.toLocaleString('en-US')} د.ع
                          {sub.memberPhone ? ` · ${sub.memberPhone}` : ''}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleRenewMemberSub30d(sub)}
                          className="min-h-[34px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold cursor-pointer"
                        >
                          {isAr ? 'تجديد +30 يوم' : 'Renew +30d'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void deleteGymSubscription(sub.id).then(() => showToast(t.common.savedSuccess))}
                          className="p-2 rounded-lg text-neutral-400 hover:text-rose-500 cursor-pointer"
                          aria-label={t.common.delete}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 3: Supported Gyms in Iraq (Zero Coordinate Inputs) */}
      {devTab === 'gyms' && (
        <div className="space-y-6">
          <form
            onSubmit={handleSaveGym}
            className="bg-white dark:bg-[#17171A] border border-neutral-200/80 dark:border-white/[0.07] rounded-2xl p-5 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold flex items-center gap-2">
                <Plus className="w-4 h-4 text-emerald-500" />
                {editingGymId
                  ? isAr
                    ? 'تعديل بيانات القاعة والكابتن'
                    : 'Edit Supported Gym & Coach'
                  : isAr
                    ? 'إضافة قاعة مدعومة وتعيين الكابتن المسؤول'
                    : 'Add Supported Gym & Assign Coach'}
              </h2>
              {editingGymId && (
                <button
                  type="button"
                  onClick={resetGymForm}
                  className="min-h-[38px] px-3 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  {t.common.cancel}
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-neutral-500 mb-1">
                  {isAr ? 'اسم القاعة *' : 'Gym Name *'}
                </label>
                <input
                  type="text"
                  required
                  value={gymName}
                  onChange={(e) => setGymName(e.target.value)}
                  placeholder={isAr ? 'مثال: قاعة الأبطال - الكرادة' : 'e.g. Champions Gym'}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs text-neutral-500 mb-1">
                  {isAr ? 'المحافظة (العراق) *' : 'Governorate (Iraq) *'}
                </label>
                <select
                  value={govId}
                  onChange={(e) => handleGovernorateChange(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-sm"
                >
                  {IRAQ_GOVERNORATES.map((g) => (
                    <option key={g.id} value={g.id}>
                      {isAr ? `${g.nameAr} (${g.nameEn})` : `${g.nameEn} (${g.nameAr})`}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs text-neutral-500 mb-1">
                  {isAr ? 'القضاء / المنطقة' : 'District / Area'}
                </label>
                <input
                  type="text"
                  value={district}
                  onChange={(e) => setDistrict(e.target.value)}
                  placeholder={isAr ? 'مثال: الكرادة، المنصور، المعقل...' : 'District / Neighborhood'}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-sm"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs text-neutral-500 mb-1">
                  {isAr ? 'العنوان التفصيلي' : 'Street / Landmark Address'}
                </label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder={isAr ? 'الشارع أو أقرب نقطة دالة' : 'Street or nearest landmark'}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs text-neutral-500 mb-1">
                  {isAr ? 'أوقات الدوام' : 'Working Hours'}
                </label>
                <input
                  type="text"
                  value={workingHours}
                  onChange={(e) => setWorkingHours(e.target.value)}
                  placeholder={isAr ? 'مثال: 7 صباحاً - 12 منتصف الليل' : 'e.g. 7 AM - 12 AM'}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-sm"
                />
              </div>
            </div>

            {/* One-tap Location Detection (No manual Lat/Lng inputs) */}
            <div className="p-3.5 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs space-y-0.5">
                <p className="font-semibold text-neutral-800 dark:text-neutral-200 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span>
                    {gpsCapturedExact
                      ? isAr
                        ? 'تم حفظ موقع القاعة الدقيق عبر GPS تلقائياً'
                        : 'Exact gym location captured via GPS'
                      : isAr
                        ? 'سيُعتمد موقع المحافظة المختارة تلقائياً لحساب أقرب قاعة'
                        : 'Selected governorate location is used automatically for nearby matching'}
                  </span>
                </p>
                <p className="text-[11px] text-neutral-500">
                  {isAr
                    ? 'إذا كنت داخل القاعة الآن يمكنك التقاط موقعها الدقيق بضغطة واحدة.'
                    : 'If you are at the gym, capture its exact location in one tap.'}
                </p>
              </div>
              <button
                type="button"
                onClick={handleCaptureGps}
                disabled={capturingGps}
                className="min-h-[42px] px-4 rounded-xl border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer shrink-0"
              >
                <LocateFixed className={`w-4 h-4 ${capturingGps ? 'animate-spin' : ''}`} />
                <span>
                  {capturingGps
                    ? t.common.loading
                    : isAr
                      ? 'تحديد موقع القاعة تلقائياً من جهازي'
                      : 'Auto-Detect Gym Location'}
                </span>
              </button>
            </div>

            <GoogleGymLocationPicker
              lat={internalLat}
              lng={internalLng}
              isAr={isAr}
              onPickLocation={(lat, lng) => {
                setInternalLat(lat);
                setInternalLng(lng);
                setGpsCapturedExact(true);
              }}
              onOutsideIraq={() => {
                showToast(
                  isAr
                    ? 'اختر موقعاً داخل العراق فقط.'
                    : 'Please pick a location inside Iraq only.',
                  'error'
                );
              }}
            />

            {/* Assigned Coach Section */}
            <div className="border-t border-neutral-200 dark:border-neutral-800 pt-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-emerald-700 dark:text-emerald-400">
                  {isAr ? 'بيانات الكابتن المسؤول عن القاعة' : 'Assigned Coach Profile'}
                </h3>
                {firebaseUser && (
                  <button
                    type="button"
                    onClick={() => {
                      setCoachId(firebaseUser.uid);
                      if (!coachName) setCoachName(firebaseUser.displayName || 'Developer Coach');
                      if (!coachEmail && firebaseUser.email) setCoachEmail(firebaseUser.email);
                    }}
                    className="min-h-[36px] px-3 rounded-lg border border-neutral-200 dark:border-neutral-700 text-[11px] font-medium hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                  >
                    {isAr ? 'تعبئة معرّف حسابي الحالي' : 'Use My UID'}
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-neutral-500 mb-1">
                    {isAr ? 'معرّف حساب الكابتن (Coach UID) *' : 'Coach Account UID *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={coachId}
                    onChange={(e) => setCoachId(e.target.value)}
                    placeholder="UID الخاص بحساب الكابتن"
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs text-neutral-500 mb-1">
                    {isAr ? 'اسم الكابتن الكامل *' : 'Coach Full Name *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={coachName}
                    onChange={(e) => setCoachName(e.target.value)}
                    placeholder={isAr ? 'مثال: كابتن علي الشمري' : 'Coach Full Name'}
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs text-neutral-500 mb-1">
                    {isAr ? 'التخصص التدريبي' : 'Coaching Specialty'}
                  </label>
                  <input
                    type="text"
                    value={coachSpecialty}
                    onChange={(e) => setCoachSpecialty(e.target.value)}
                    placeholder={isAr ? 'بناء الأجسام، القوة البدنية، تنشيف...' : 'Bodybuilding, Strength...'}
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs text-neutral-500 mb-1">
                    {isAr ? 'سنوات الخبرة / الشهادات' : 'Experience / Credentials'}
                  </label>
                  <input
                    type="text"
                    value={coachExperience}
                    onChange={(e) => setCoachExperience(e.target.value)}
                    placeholder={isAr ? 'مثال: 8 سنوات · مدرب معتمد' : 'e.g. 8 years · Certified'}
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs text-neutral-500 mb-1">
                    {isAr ? 'هاتف الكابتن' : 'Coach Phone'}
                  </label>
                  <input
                    type="text"
                    value={coachPhone}
                    onChange={(e) => setCoachPhone(e.target.value)}
                    placeholder="0770..."
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs text-neutral-500 mb-1">
                    {isAr ? 'البريد الإلكتروني للكابتن' : 'Coach Email'}
                  </label>
                  <input
                    type="email"
                    value={coachEmail}
                    onChange={(e) => setCoachEmail(e.target.value)}
                    placeholder="coach@example.com"
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 font-mono text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-neutral-500 mb-1">
                  {isAr ? 'نبذة عن الكابتن ونظام تدريبه' : 'Coach Bio & Methodology'}
                </label>
                <textarea
                  rows={2}
                  value={coachBio}
                  onChange={(e) => setCoachBio(e.target.value)}
                  placeholder={
                    isAr
                      ? 'تظهر هذه النبذة كاملة للمتدربين عند استعراض القاعة وإرسال طلب الانضمام...'
                      : 'Displayed in full to athletes browsing gyms...'
                  }
                  className="w-full p-3 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-sm"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={gymIsActive}
                    onChange={(e) => setGymIsActive(e.target.checked)}
                    className="w-4 h-4 accent-emerald-500"
                  />
                  <span>{isAr ? 'القاعة مفعّلة وتظهر للاعبين في البحث' : 'Gym is active & visible to athletes'}</span>
                </label>

                <button
                  type="submit"
                  disabled={savingGym}
                  className="min-h-[44px] px-6 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                >
                  {savingGym
                    ? t.common.loading
                    : editingGymId
                      ? isAr
                        ? 'حفظ تعديلات القاعة'
                        : 'Save Gym Changes'
                      : isAr
                        ? 'إضافة القاعة وتعيين الكابتن'
                        : 'Publish Supported Gym'}
                </button>
              </div>
            </div>
          </form>

          {/* Supported Gyms List */}
          <section className="bg-white dark:bg-[#17171A] border border-neutral-200/80 dark:border-white/[0.07] rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-bold">
                {isAr ? `القاعات المسجلة في النظام (${filteredGyms.length})` : `Supported Gyms (${filteredGyms.length})`}
              </h2>
              <select
                value={gymGovFilter}
                onChange={(e) => setGymGovFilter(e.target.value)}
                className="min-h-[40px] px-3 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-xs"
              >
                <option value="all">{isAr ? 'كل المحافظات (18)' : 'All Governorates (18)'}</option>
                {IRAQ_GOVERNORATES.map((g) => (
                  <option key={g.id} value={g.id}>
                    {isAr ? g.nameAr : g.nameEn}
                  </option>
                ))}
              </select>
            </div>

            {filteredGyms.length === 0 ? (
              <p className="text-xs text-neutral-500 py-4 text-center">
                {isAr ? 'لا توجد قاعات مضافة في هذا التصنيف بعد.' : 'No supported gyms added here yet.'}
              </p>
            ) : (
              <div className="space-y-3">
                {filteredGyms.map((gym) => {
                  const contact = contactByGymId.get(gym.id);
                  return (
                    <div
                      key={gym.id}
                      className="p-4 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                    >
                      <div className="space-y-1.5 min-w-0 text-xs">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <strong className="text-sm">{gym.name}</strong>
                          <span className={gym.isActive ? 'text-emerald-500 font-semibold' : 'text-amber-500 font-semibold'}>
                            · {gym.isActive ? (isAr ? 'مفعّلة' : 'Active') : isAr ? 'متوقفة' : 'Paused'}
                          </span>
                        </div>
                        <p className="text-neutral-500">
                          {isAr ? gym.governorateAr : gym.governorateEn}
                          {gym.district ? ` · ${gym.district}` : ''}
                          {gym.address ? ` · ${gym.address}` : ''}
                        </p>
                        <p className="text-neutral-700 dark:text-neutral-300 font-medium">
                          {isAr ? `الكابتن: ${gym.coachName}` : `Coach: ${gym.coachName}`}
                          {(gym.coachUsername || coachDirectory.find((c) => c.coachId === gym.coachId)?.username) && (
                            <span className="font-mono text-emerald-600 dark:text-emerald-400">
                              {' '}
                              @{gym.coachUsername || coachDirectory.find((c) => c.coachId === gym.coachId)?.username}
                            </span>
                          )}
                          <span className="font-mono text-neutral-500"> ({gym.coachId})</span>
                          {gym.coachSpecialty ? ` · ${gym.coachSpecialty}` : ''}
                        </p>
                        {(contact?.coachPhone || contact?.coachEmail) && (
                          <p className="text-neutral-500 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono">
                            {contact.coachPhone && (
                              <span className="inline-flex items-center gap-1">
                                <Phone className="w-3 h-3" />
                                {contact.coachPhone}
                              </span>
                            )}
                            {contact.coachEmail && (
                              <span className="inline-flex items-center gap-1">
                                <Mail className="w-3 h-3" />
                                {contact.coachEmail}
                              </span>
                            )}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => startEditGym(gym)}
                          className="min-h-[40px] px-3 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#17171A] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          {t.common.edit}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleGymActive(gym)}
                          className="min-h-[40px] px-3 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#17171A] text-xs font-medium cursor-pointer"
                        >
                          {gym.isActive ? (isAr ? 'إيقاف مؤقت' : 'Pause') : isAr ? 'تفعيل' : 'Activate'}
                        </button>
                        {confirmDeleteGymId === gym.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleDeleteGym(gym.id)}
                              className="min-h-[40px] px-3 rounded-xl bg-red-600 text-white text-xs font-semibold cursor-pointer"
                            >
                              {t.common.confirm}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteGymId(null)}
                              className="min-h-[40px] px-3 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs cursor-pointer"
                            >
                              {t.common.cancel}
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteGymId(gym.id)}
                            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-neutral-400 hover:text-red-500 border border-neutral-200 dark:border-neutral-700 cursor-pointer"
                            aria-label={t.common.delete}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 4: Join Requests */}
      {devTab === 'requests' && (
        <section className="bg-white dark:bg-[#17171A] border border-neutral-200/80 dark:border-white/[0.07] rounded-2xl p-5 space-y-4">
          <h2 className="text-base font-bold">
            {isAr ? `سجل طلبات الانضمام عبر المنصة (${allJoinRequests.length})` : `All Join Requests (${allJoinRequests.length})`}
          </h2>
          {allJoinRequests.length === 0 ? (
            <p className="text-xs text-neutral-500 py-4 text-center">
              {isAr ? 'لا توجد طلبات انضمام مسجلة بعد.' : 'No join requests recorded yet.'}
            </p>
          ) : (
            <div className="space-y-3">
              {allJoinRequests.map((req) => (
                <div
                  key={req.id}
                  className="p-4 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <strong className="text-sm">{req.athleteName}</strong>
                      <span className="font-mono text-neutral-500">· {req.athleteEmail}</span>
                      <span
                        className={`font-semibold ${
                          req.status === 'accepted'
                            ? 'text-emerald-500'
                            : req.status === 'rejected'
                              ? 'text-red-500'
                              : req.status === 'cancelled'
                                ? 'text-neutral-400'
                                : 'text-amber-500'
                        }`}
                      >
                        · {req.status}
                      </span>
                    </div>
                    <p className="text-neutral-600 dark:text-neutral-400">
                      {req.gymName} ({isAr ? req.governorateAr : req.governorateEn}) · {isAr ? 'الكابتن:' : 'Coach:'}{' '}
                      {req.coachName}
                    </p>
                    <p className="text-neutral-500 inline-flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5" />
                      <span>{formatTimestamp(req.requestedAtIso)}</span>
                    </p>
                    {req.note && <p className="text-neutral-500 italic">{req.note}</p>}
                  </div>
                  {req.status === 'pending' && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void respondToCoachJoinRequest(req, 'accepted').then(() => showToast(t.common.savedSuccess))}
                        className="min-h-[40px] px-3.5 rounded-xl bg-emerald-600 text-white font-semibold cursor-pointer"
                      >
                        {isAr ? 'قبول' : 'Accept'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void respondToCoachJoinRequest(req, 'rejected').then(() => showToast(t.common.savedSuccess))}
                        className="min-h-[40px] px-3.5 rounded-xl border border-red-500/40 text-red-500 font-semibold cursor-pointer"
                      >
                        {isAr ? 'رفض' : 'Decline'}
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* TAB 5: Org Settings & Exercise Flags */}
      {devTab === 'org_flags' && (
        <div className="space-y-6">
          <form
            onSubmit={handleSaveOrg}
            className="bg-white dark:bg-[#17171A] border border-neutral-200/80 dark:border-white/[0.07] rounded-2xl p-5 space-y-4"
          >
            <h2 className="text-base font-bold">{t.apex.orgSettingsTitle}</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-neutral-500 mb-1">
                  {language === 'ar' ? 'اسم النادي / المؤسسة' : 'Club / Organization Name'}
                </label>
                <input
                  type="text"
                  required
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  className="w-full min-h-[42px] px-3.5 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-neutral-500 mb-1">{t.profile.language}</label>
                <select
                  value={orgLang}
                  onChange={(e) => setOrgLang(e.target.value as Language)}
                  className="w-full min-h-[42px] px-3.5 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-sm"
                >
                  <option value="en">English</option>
                  <option value="ar">العربية</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="p-3 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-2 text-xs cursor-pointer">
                <span>
                  {language === 'ar'
                    ? 'السماح للرياضيين بإنشاء برامجهم الخاصة'
                    : 'Allow athletes to self-build programs'}
                </span>
                <input
                  type="checkbox"
                  checked={allowSelfProgram}
                  onChange={(e) => setAllowSelfProgram(e.target.checked)}
                  className="w-4 h-4 accent-emerald-500"
                />
              </label>
              <label className="p-3 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-2 text-xs cursor-pointer">
                <span>
                  {language === 'ar'
                    ? 'اشتراط إشراف مدرب لفئة الناشئين'
                    : 'Require coach oversight for youth profiles'}
                </span>
                <input
                  type="checkbox"
                  checked={requireYouthApproval}
                  onChange={(e) => setRequireYouthApproval(e.target.checked)}
                  className="w-4 h-4 accent-emerald-500"
                />
              </label>
            </div>

            <button
              type="submit"
              disabled={savingOrg}
              className="min-h-[42px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
            >
              {savingOrg ? t.common.loading : t.common.save}
            </button>
          </form>

          <section className="bg-white dark:bg-[#17171A] border border-neutral-200/80 dark:border-white/[0.07] rounded-2xl p-5 space-y-4">
            <h2 className="text-base font-bold flex items-center gap-2">
              <Users className="w-4 h-4 text-emerald-500" />
              {t.apex.memberRolesTitle}
            </h2>
            {!activeOrg ? (
              <p className="text-xs text-neutral-500">
                {language === 'ar'
                  ? 'احفظ إعدادات المؤسسة أعلاه أولاً لإدارة الأعضاء.'
                  : 'Save your organization settings above first to register members.'}
              </p>
            ) : (
              <>
                <form onSubmit={handleAddMember} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                  <input
                    type="text"
                    required
                    value={memUid}
                    onChange={(e) => setMemUid(e.target.value)}
                    placeholder={language === 'ar' ? 'معرّف العضو (UID)' : 'Member UID'}
                    className="min-h-[40px] px-3 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 font-mono text-xs"
                  />
                  <input
                    type="text"
                    required
                    value={memName}
                    onChange={(e) => setMemName(e.target.value)}
                    placeholder={t.profile.displayName}
                    className="min-h-[40px] px-3 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-xs"
                  />
                  <select
                    value={memRole}
                    onChange={(e) => setMemRole(e.target.value as UserRole)}
                    className="min-h-[40px] px-3 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-xs"
                  >
                    <option value="coach">{t.apex.roleCoach}</option>
                    <option value="athlete">{t.apex.roleAthlete}</option>
                    <option value="gym_admin">{t.apex.roleAdmin}</option>
                  </select>
                  <button
                    type="submit"
                    disabled={savingMember}
                    className="min-h-[40px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {t.common.add}
                  </button>
                </form>

                {members.length > 0 && (
                  <div className="divide-y divide-neutral-200 dark:divide-neutral-800">
                    {members.map((m) => (
                      <div
                        key={m.uid}
                        className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <strong className="text-sm block truncate">{m.displayName}</strong>
                          <span className="font-mono text-neutral-500 break-all">{m.uid}</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <select
                            value={m.role}
                            onChange={(e) =>
                              handleUpdateMember(m, { role: e.target.value as UserRole })
                            }
                            className="min-h-[34px] px-2.5 rounded-lg bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-xs"
                          >
                            <option value="coach">{t.apex.roleCoach}</option>
                            <option value="athlete">{t.apex.roleAthlete}</option>
                            <option value="gym_admin">{t.apex.roleAdmin}</option>
                          </select>
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateMember(m, {
                                status: m.status === 'suspended' ? 'active' : 'suspended',
                              })
                            }
                            className={`min-h-[34px] px-3 rounded-lg border text-xs font-medium cursor-pointer ${
                              m.status === 'suspended'
                                ? 'border-amber-500/40 text-amber-500'
                                : 'border-emerald-500/40 text-emerald-600 dark:text-emerald-400'
                            }`}
                          >
                            {m.status === 'suspended'
                              ? language === 'ar'
                                ? 'موقوف'
                                : 'Suspended'
                              : t.apex.statusActive}
                          </button>
                          {confirmRemoveUid === m.uid ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleRemoveMember(m.uid)}
                                className="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-500 text-white text-[11px] font-semibold cursor-pointer"
                              >
                                {t.common.confirm}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmRemoveUid(null)}
                                className="px-2.5 py-1 rounded-lg border border-neutral-200 dark:border-neutral-800 text-[11px] cursor-pointer"
                              >
                                {t.common.cancel}
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmRemoveUid(m.uid)}
                              className="p-2 rounded-lg text-neutral-400 hover:text-red-500 cursor-pointer"
                              aria-label={t.common.delete}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </section>

          <section className="bg-white dark:bg-[#17171A] border border-neutral-200/80 dark:border-white/[0.07] rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-bold flex items-center gap-2">
                <Flag className="w-4 h-4 text-amber-500" />
                {t.apex.flaggedContentTitle} ({filteredFlags.length})
              </h2>
              <div className="flex items-center gap-1 p-1 rounded-xl bg-neutral-100 dark:bg-[#0F0F11]">
                {(
                  [
                    ['all', t.common.all],
                    ['open', language === 'ar' ? 'مفتوح' : 'Open'],
                    ['reviewed', language === 'ar' ? 'تمت المراجعة' : 'Reviewed'],
                  ] as ['all' | 'open' | 'reviewed', string][]
                ).map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setFlagFilter(k)}
                    className={`px-3 py-1 rounded-lg text-xs font-medium cursor-pointer ${
                      flagFilter === k
                        ? 'bg-white dark:bg-[#202024] shadow-xs'
                        : 'text-neutral-500'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            {filteredFlags.length === 0 ? (
              <div className="py-4 text-center space-y-2">
                <p className="text-xs text-neutral-500">{t.common.noResults}</p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredFlags.map((f) => (
                  <div
                    key={f.id}
                    className="p-3.5 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 text-xs">
                      <div className="flex items-center gap-2">
                        <strong className="text-sm">{f.exerciseName}</strong>
                        <span
                          className={`font-semibold ${
                            f.status === 'reviewed' ? 'text-emerald-500' : 'text-amber-500'
                          }`}
                        >
                          ·{' '}
                          {f.status === 'reviewed'
                            ? language === 'ar'
                              ? 'تمت المراجعة'
                              : 'Reviewed'
                            : language === 'ar'
                              ? 'مفتوح'
                              : 'Open'}
                        </span>
                      </div>
                      <p className="text-neutral-600 dark:text-neutral-300">{f.reason}</p>
                      <p className="text-neutral-400">{f.userName}</p>
                    </div>
                    {f.status === 'open' && (
                      <button
                        type="button"
                        onClick={() => handleMarkReviewed(f.id)}
                        className="min-h-[38px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {language === 'ar' ? 'تمت المراجعة' : 'Mark Reviewed'}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
