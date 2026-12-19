import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Briefcase,
  Building2,
  Check,
  Clock,
  ExternalLink,
  LocateFixed,
  Mail,
  Map as MapIcon,
  MapPin,
  Navigation,
  Phone,
  Search,
  Send,
  Sparkles,
  UserCheck,
  XCircle,
} from 'lucide-react';
import {
  findNearestGovernorate,
  getGovernorateById,
  haversineDistanceKm,
  IRAQ_GOVERNORATES,
  isWithinIraqBounds,
} from '../../data/iraqGovernorates';
import { useApp } from '../../context/AppContext';
import {
  cancelCoachJoinRequest,
  normalizeCoachUsername,
  sendCoachJoinRequest,
} from '../../services/firestoreService';
import {
  CoachJoinRequest,
  CoachUsernameDirectoryEntry,
  SupportedGym,
} from '../../types/ironlog';
import { formatAppError } from '../../utils/errorMessages';
import {
  DEFAULT_IRAQ_CENTER,
  GOOGLE_MAPS_API_KEY,
  GoogleGymsMap,
} from '../maps/GoogleGymsMap';

interface NearbyGymsDiscoveryCardProps {
  mode: 'preview' | 'select';
  compact?: boolean;
  /** Optional controlled selection for RoleOnboardingScreen */
  selectedGymId?: string;
  onSelectGymForOnboarding?: (gym: SupportedGym | null, note: string) => void;
  selectedCoachId?: string;
  onSelectCoachForOnboarding?: (coach: CoachUsernameDirectoryEntry | null, note: string) => void;
  /** Optional callback when user wants to jump to sign-in/register on preview mode */
  onRequestAuthAction?: () => void;
}

export const NearbyGymsDiscoveryCard: React.FC<NearbyGymsDiscoveryCardProps> = ({
  mode,
  compact = false,
  selectedGymId,
  onSelectGymForOnboarding,
  selectedCoachId,
  onSelectCoachForOnboarding,
  onRequestAuthAction,
}) => {
  const {
    firebaseUser,
    profile,
    language,
    supportedGyms,
    supportedGymContacts,
    coachDirectory,
    athleteJoinRequests,
    athleteCoachLink,
    showToast,
    t,
  } = useApp();
  const isAr = language === 'ar';

  const [govFilter, setGovFilter] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState('');
  const [geoPermissionState, setGeoPermissionState] = useState<'granted' | 'prompt' | 'denied' | 'unknown'>('unknown');
  const [expandedGymId, setExpandedGymId] = useState<string | null>(null);
  const [noteByGym, setNoteByGym] = useState<Record<string, string>>({});
  const [busyGymId, setBusyGymId] = useState<string | null>(null);
  const [showGoogleMap, setShowGoogleMap] = useState<boolean>(Boolean(GOOGLE_MAPS_API_KEY));
  const hasCoordsRef = useRef(false);

  const contactByGymId = useMemo(() => {
    const map = new Map<string, (typeof supportedGymContacts)[number]>();
    for (const c of supportedGymContacts) {
      map.set(c.gymId, c);
    }
    return map;
  }, [supportedGymContacts]);

  const reqByGymId = useMemo(() => {
    const map = new Map<string, CoachJoinRequest>();
    for (const req of athleteJoinRequests) {
      if (!map.has(req.gymId)) {
        map.set(req.gymId, req);
      }
    }
    return map;
  }, [athleteJoinRequests]);

  const coachByUid = useMemo(() => {
    const map = new Map<string, CoachUsernameDirectoryEntry>();
    for (const entry of coachDirectory) {
      if (entry.isActive !== false) {
        map.set(entry.coachId, entry);
      }
    }
    return map;
  }, [coachDirectory]);

  const reqByCoachId = useMemo(() => {
    const map = new Map<string, CoachJoinRequest>();
    for (const req of athleteJoinRequests) {
      if (!map.has(req.coachId)) {
        map.set(req.coachId, req);
      }
    }
    return map;
  }, [athleteJoinRequests]);

  const applyDetectedCoords = (lat: number, lng: number) => {
    hasCoordsRef.current = true;
    setGeoPermissionState('granted');
    setLocating(false);
    if (!isWithinIraqBounds(lat, lng)) {
      setUserCoords(null);
      setGovFilter('all');
      setLocationError(
        isAr
          ? 'موقعك خارج العراق — التطبيق مخصص لقاعات العراق.'
          : 'You are outside Iraq — this app covers Iraq gyms only.'
      );
      return;
    }
    setUserCoords({ lat, lng });
    const nearestGov = findNearestGovernorate(lat, lng);
    const hasResultsInNearestGov =
      supportedGyms.some((g) => g.isActive !== false && g.governorateId === nearestGov.id) ||
      coachDirectory.some((c) => c.isActive !== false && c.governorateId === nearestGov.id);
    setGovFilter(hasResultsInNearestGov ? nearestGov.id : 'all');
    setLocationError('');
  };

  const handleDetectLocation = (silent = false) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      if (!silent) {
        setLocationError(
          isAr ? 'الموقع غير مدعوم — اختر محافظتك.' : 'Location unavailable — pick a governorate.'
        );
      }
      return;
    }
    setLocating(true);
    setLocationError('');
    navigator.geolocation.getCurrentPosition(
      (pos) => applyDetectedCoords(pos.coords.latitude, pos.coords.longitude),
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setGeoPermissionState('denied');
          setLocating(false);
          if (!silent) {
            setLocationError(
              isAr
                ? 'إذن الموقع مرفوض. فعّله من إعدادات المتصفح ثم اضغط إعادة المحاولة.'
                : 'Location blocked. Allow it in browser settings and retry.'
            );
          }
          return;
        }
        // Fallback retry with high accuracy when quick network location times out
        navigator.geolocation.getCurrentPosition(
          (pos2) => applyDetectedCoords(pos2.coords.latitude, pos2.coords.longitude),
          () => {
            setLocating(false);
            if (!silent) {
              setLocationError(
                isAr ? 'ما قدرنا نحدد موقعك — اختر محافظتك.' : 'Could not detect location — pick your governorate.'
              );
            }
          },
          { enableHighAccuracy: true, timeout: 7000, maximumAge: 300000 }
        );
      },
      { enableHighAccuracy: false, timeout: 4500, maximumAge: 180000 }
    );
  };

  // Monitor permission status, auto-detect on entry, and auto-retry when user grants permission
  useEffect(() => {
    let cancelled = false;
    let permStatus: PermissionStatus | null = null;

    const queryAndSync = (autoDetectIfGranted: boolean) => {
      if (typeof navigator === 'undefined' || !navigator.permissions?.query) return;
      navigator.permissions
        .query({ name: 'geolocation' as PermissionName })
        .then((status) => {
          if (cancelled) return;
          permStatus = status;
          setGeoPermissionState(status.state);
          if (autoDetectIfGranted && status.state === 'granted') {
            handleDetectLocation(true);
          }
          status.onchange = () => {
            if (cancelled) return;
            setGeoPermissionState(status.state);
            if (status.state === 'granted') {
              handleDetectLocation(true);
            }
          };
        })
        .catch(() => {});
    };

    queryAndSync(false);
    handleDetectLocation(true);

    const handleFocusReturn = () => {
      if (!hasCoordsRef.current) {
        queryAndSync(true);
      }
    };
    window.addEventListener('focus', handleFocusReturn);

    return () => {
      cancelled = true;
      window.removeEventListener('focus', handleFocusReturn);
      if (permStatus) {
        permStatus.onchange = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const referencePoint = useMemo(() => {
    if (userCoords) return userCoords;
    if (govFilter !== 'all') {
      const gov = getGovernorateById(govFilter);
      if (gov) return { lat: gov.latitude, lng: gov.longitude };
    }
    return null;
  }, [userCoords, govFilter]);

  const rankedGyms = useMemo(() => {
    const active = supportedGyms.filter((g) => g.isActive !== false);
    const qRaw = searchTerm.trim().toLowerCase();
    const qCleanUsername = normalizeCoachUsername(searchTerm);
    const filtered = active.filter((g) => {
      if (govFilter !== 'all' && g.governorateId !== govFilter && !qRaw) return false;
      if (qRaw) {
        const uname = normalizeCoachUsername(
          g.coachUsername || coachByUid.get(g.coachId)?.username || ''
        );
        const hay = `${g.name} ${g.governorateAr} ${g.governorateEn} ${g.district || ''} ${g.coachName} ${g.coachSpecialty || ''} ${uname}`.toLowerCase();
        const matchesHay = hay.includes(qRaw) || (qCleanUsername ? hay.includes(qCleanUsername) : false);
        if (!matchesHay) return false;
      }
      return true;
    });

    return filtered
      .map((gym) => {
        const dist = referencePoint
          ? haversineDistanceKm(referencePoint.lat, referencePoint.lng, gym.latitude, gym.longitude)
          : null;
        return { gym, distanceKm: dist };
      })
      .sort((a, b) => {
        if (a.distanceKm !== null && b.distanceKm !== null) {
          return a.distanceKm - b.distanceKm;
        }
        if (a.distanceKm !== null) return -1;
        if (b.distanceKm !== null) return 1;
        return a.gym.name.localeCompare(b.gym.name);
      });
  }, [supportedGyms, coachByUid, govFilter, searchTerm, referencePoint]);

  const matchingStandaloneCoaches = useMemo(() => {
    const qRaw = searchTerm.trim().toLowerCase();
    const qCleanUsername = normalizeCoachUsername(searchTerm);
    const gymCoachIds = new Set(rankedGyms.map((r) => r.gym.coachId));

    return coachDirectory.filter((c) => {
      if (c.isActive === false) return false;
      if (gymCoachIds.has(c.coachId)) return false;
      if (qRaw) {
        const hay = `${c.username} @${c.username} ${c.coachName} ${c.gymName || ''} ${c.coachSpecialty || ''} ${c.governorateAr || ''} ${c.governorateEn || ''}`.toLowerCase();
        return hay.includes(qRaw) || (qCleanUsername ? c.username.includes(qCleanUsername) : false);
      }
      if (govFilter !== 'all' && c.governorateId) {
        return c.governorateId === govFilter;
      }
      return true;
    });
  }, [coachDirectory, rankedGyms, searchTerm, govFilter]);

  const formatTimestamp = (iso?: string) => {
    if (!iso) return '';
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

  const handleSendRequest = async (gym: SupportedGym) => {
    if (!firebaseUser?.emailVerified || !profile) {
      onRequestAuthAction?.();
      return;
    }
    setBusyGymId(gym.id);
    try {
      const contact = contactByGymId.get(gym.id);
      const email =
        firebaseUser.email ||
        (profile.uid ? `${profile.uid.slice(0, 12)}@form.iq` : 'athlete@form.iq');
      await sendCoachJoinRequest({
        gym,
        contact,
        athleteUid: firebaseUser.uid,
        athleteName: profile.displayName || firebaseUser.displayName || (isAr ? 'متدرب' : 'Athlete'),
        athleteEmail: email,
        note: noteByGym[gym.id] || '',
      });
      showToast(
        isAr
          ? `تم إرسال طلب الانضمام إلى الكابتن ${gym.coachName} — بانتظار موافقته`
          : `Join request sent to Coach ${gym.coachName} — awaiting approval`,
        'success'
      );
    } catch (err) {
      showToast(formatAppError(err, language, t.common.errorGeneric), 'error');
    } finally {
      setBusyGymId(null);
    }
  };

  const handleSendCoachRequest = async (coachEntry: CoachUsernameDirectoryEntry) => {
    if (!firebaseUser?.emailVerified || !profile) {
      onRequestAuthAction?.();
      return;
    }
    const cardKey = `coach_${coachEntry.coachId}`;
    setBusyGymId(cardKey);
    try {
      const email =
        firebaseUser.email ||
        (profile.uid ? `${profile.uid.slice(0, 12)}@form.iq` : 'athlete@form.iq');
      await sendCoachJoinRequest({
        coachEntry,
        athleteUid: firebaseUser.uid,
        athleteName: profile.displayName || firebaseUser.displayName || (isAr ? 'متدرب' : 'Athlete'),
        athleteEmail: email,
        note: noteByGym[cardKey] || '',
      });
      showToast(
        isAr
          ? `تم إرسال طلب الانضمام للكابتن ${coachEntry.coachName} (@${coachEntry.username})`
          : `Join request sent to Coach ${coachEntry.coachName} (@${coachEntry.username})`,
        'success'
      );
    } catch (err) {
      showToast(formatAppError(err, language, t.common.errorGeneric), 'error');
    } finally {
      setBusyGymId(null);
    }
  };

  const handleCancelRequest = async (req: CoachJoinRequest, keyOverride?: string) => {
    setBusyGymId(keyOverride || req.gymId);
    try {
      await cancelCoachJoinRequest(req.id);
      showToast(isAr ? 'تم إلغاء الطلب' : 'Request cancelled');
    } catch (err) {
      showToast(formatAppError(err, language, t.common.errorGeneric), 'error');
    } finally {
      setBusyGymId(null);
    }
  };

  const detectedGov = useMemo(
    () => (userCoords ? findNearestGovernorate(userCoords.lat, userCoords.lng) : null),
    [userCoords]
  );

  const visibleList = compact ? rankedGyms.slice(0, 4) : rankedGyms;
  const visibleCoaches = compact ? matchingStandaloneCoaches.slice(0, 3) : matchingStandaloneCoaches;

  const focusedGym = useMemo(
    () =>
      rankedGyms.find((r) => r.gym.id === (selectedGymId || expandedGymId))?.gym || null,
    [rankedGyms, selectedGymId, expandedGymId]
  );

  const mapFocus = useMemo(() => {
    if (focusedGym) {
      return { lat: focusedGym.latitude, lng: focusedGym.longitude, zoom: 14 };
    }
    if (userCoords) {
      return { lat: userCoords.lat, lng: userCoords.lng, zoom: 12 };
    }
    if (govFilter !== 'all') {
      const gov = getGovernorateById(govFilter);
      if (gov) return { lat: gov.latitude, lng: gov.longitude, zoom: 11 };
    }
    if (rankedGyms.length > 0) {
      return { lat: rankedGyms[0].gym.latitude, lng: rankedGyms[0].gym.longitude, zoom: 11 };
    }
    return { lat: DEFAULT_IRAQ_CENTER.lat, lng: DEFAULT_IRAQ_CENTER.lng, zoom: 6 };
  }, [focusedGym, userCoords, govFilter, rankedGyms]);

  return (
    <div className="bg-white dark:bg-[#17171A] border border-neutral-200/85 dark:border-white/[0.08] rounded-2xl p-4 sm:p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
            <MapPin className="w-4 h-4 shrink-0" />
            <span>
              {isAr ? 'أقرب القاعات والكباتن (العراق)' : 'Nearest Gyms & Coaches (Iraq)'}
            </span>
          </div>
          <p className="text-[11px] sm:text-xs text-neutral-600 dark:text-neutral-400">
            {isAr
              ? 'اختر قاعتك أو ابحث عن الكابتن بالاسم أو @اليوزر.'
              : 'Pick your gym or search coaches by name or @username.'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {GOOGLE_MAPS_API_KEY ? (
            <button
              type="button"
              onClick={() => setShowGoogleMap((v) => !v)}
              className="min-h-[44px] px-3.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#0F0F11] hover:bg-neutral-100 dark:hover:bg-neutral-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <MapIcon className="w-4 h-4 text-emerald-500" />
              <span>
                {showGoogleMap
                  ? isAr
                    ? 'إخفاء الخريطة'
                    : 'Hide Map'
                  : isAr
                    ? 'خرائط Google'
                    : 'Google Map'}
              </span>
            </button>
          ) : (
            <a
              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                focusedGym
                  ? `${focusedGym.latitude},${focusedGym.longitude}`
                  : userCoords
                    ? `${userCoords.lat},${userCoords.lng}`
                    : `${DEFAULT_IRAQ_CENTER.lat},${DEFAULT_IRAQ_CENTER.lng}`
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[44px] px-3.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#0F0F11] hover:bg-neutral-100 dark:hover:bg-neutral-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
            >
              <ExternalLink className="w-4 h-4 text-emerald-500" />
              <span>{isAr ? 'فتح الخريطة' : 'Open Map'}</span>
            </a>
          )}
          <button
            type="button"
            onClick={() => handleDetectLocation(false)}
            disabled={locating}
            className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer"
          >
            <LocateFixed className={`w-4 h-4 ${locating ? 'animate-spin' : ''}`} />
            <span>
              {locating
                ? isAr
                  ? 'جاري التحديد...'
                  : 'Locating...'
                : isAr
                  ? 'تحديد موقعي'
                  : 'Use GPS'}
            </span>
          </button>
        </div>
      </div>

      {detectedGov && (
        <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-700 dark:text-emerald-300">
          <Navigation className="w-3.5 h-3.5 shrink-0" />
          <span>
            {isAr
              ? `موقعك: ${detectedGov.nameAr} — مرتبة للأقرب`
              : `Location: ${detectedGov.nameEn} — sorted nearest`}
          </span>
        </div>
      )}

      {!detectedGov && !locating && (
        <button
          type="button"
          onClick={() => handleDetectLocation(false)}
          className={`w-full min-h-[44px] px-3.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 cursor-pointer transition-colors ${
            geoPermissionState === 'denied'
              ? 'bg-amber-500/10 hover:bg-amber-500/15 border-amber-500/30 text-amber-700 dark:text-amber-300'
              : 'bg-emerald-500/10 hover:bg-emerald-500/15 border-emerald-500/25 text-emerald-700 dark:text-emerald-300'
          }`}
        >
          <span className="inline-flex items-center gap-2 text-start">
            <Navigation className="w-3.5 h-3.5 shrink-0" />
            {geoPermissionState === 'denied'
              ? isAr
                ? 'إذن الموقع غير مفعّل — اسمح بالموقع من المتصفح أو الهاتف ثم اضغط هنا'
                : 'Location blocked — allow location in browser/phone settings and tap here'
              : isAr
                ? 'اسمح بالوصول لموقعك لعرض أقرب قاعة تلقائياً'
                : 'Allow location access to sort nearest gyms'}
          </span>
          <span className="underline shrink-0">
            {geoPermissionState === 'denied'
              ? isAr
                ? 'إعادة المحاولة'
                : 'Retry'
              : isAr
                ? 'تفعيل الآن'
                : 'Enable'}
          </span>
        </button>
      )}

      {locationError && (
        <div className="px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-700 dark:text-amber-300">
          {locationError}
        </div>
      )}

      {/* Governorate Selector (All 18 Iraq Governorates) + Search */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <select
          value={govFilter}
          onChange={(e) => setGovFilter(e.target.value)}
          aria-label={isAr ? 'اختر المحافظة' : 'Select Governorate'}
          className="w-full min-h-[44px] px-3 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-xs sm:text-sm focus:outline-none focus:border-emerald-500"
        >
          <option value="all">
            {isAr ? 'كل المحافظات (18)' : 'All 18 Governorates'}
          </option>
          {IRAQ_GOVERNORATES.map((gov) => (
            <option key={gov.id} value={gov.id}>
              {isAr ? gov.nameAr : gov.nameEn}
            </option>
          ))}
        </select>

        <div className="relative">
          <Search className="w-4 h-4 text-neutral-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder={
              isAr ? 'ابحث بالقاعة أو الكابتن أو @اليوزر...' : 'Search gym, coach, or @username...'
            }
            className="w-full min-h-[44px] ps-9 pe-3 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-xs sm:text-sm focus:outline-none focus:border-emerald-500"
          />
        </div>
      </div>

      {/* Interactive Google Map View */}
      {GOOGLE_MAPS_API_KEY && showGoogleMap && (
        <GoogleGymsMap
          gyms={rankedGyms}
          userCoords={userCoords}
          focusLat={mapFocus.lat}
          focusLng={mapFocus.lng}
          focusZoom={mapFocus.zoom}
          selectedGymId={selectedGymId || expandedGymId || undefined}
          isAr={isAr}
          locating={locating}
          onRequestMyLocation={() => handleDetectLocation(false)}
          onSelectGym={(gym) => {
            setExpandedGymId(gym.id);
            if (mode === 'select' && onSelectGymForOnboarding) {
              onSelectGymForOnboarding(gym, noteByGym[gym.id] || '');
            }
          }}
        />
      )}

      {!GOOGLE_MAPS_API_KEY && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-[11px] text-neutral-600 dark:text-neutral-400">
          <span>
            {isAr
              ? 'الخريطة المدمجة غير مفعّلة حالياً. الفرز حسب الأقرب وفتح رابط الخريطة يشتغلون.'
              : 'Embedded map is unavailable right now. GPS sorting and direct map links work.'}
          </span>
        </div>
      )}

      {/* Gyms & Coaches List */}
      {visibleList.length === 0 && visibleCoaches.length === 0 ? (
        <div className="p-4 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-dashed border-neutral-200 dark:border-neutral-800 text-center space-y-1.5">
          <Building2 className="w-6 h-6 text-neutral-400 mx-auto" />
          <p className="text-xs font-medium text-neutral-600 dark:text-neutral-400">
            {supportedGyms.length === 0 && coachDirectory.length === 0
              ? isAr
                ? 'لا توجد قاعات أو كباتن مضافة بعد.'
                : 'No gyms or coaches listed yet.'
              : isAr
                ? 'لا توجد نتائج مطابقة. جرّب «كل المحافظات» أو @اليوزر.'
                : 'No matches found. Try All Governorates or another @username.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {visibleList.map(({ gym, distanceKm }) => {
            const contact = contactByGymId.get(gym.id);
            const req = reqByGymId.get(gym.id);
            const isExpanded = expandedGymId === gym.id || selectedGymId === gym.id;
            const isLinkedCoach =
              Boolean(profile?.coachId && profile.coachId === gym.coachId && athleteCoachLink?.status === 'active');
            const isOnboardingSelected = Boolean(onSelectGymForOnboarding && selectedGymId === gym.id);

            return (
              <div
                key={gym.id}
                className={`rounded-2xl border p-4 transition-colors space-y-3 ${
                  isOnboardingSelected || isLinkedCoach
                    ? 'border-emerald-500 bg-emerald-500/[0.04]'
                    : 'border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-[#0F0F11]/80'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <h3 className="text-sm sm:text-base font-bold truncate">{gym.name}</h3>
                      {distanceKm !== null && (
                        <span className="text-xs font-mono font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                          · {distanceKm} {isAr ? 'كم' : 'km'}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-neutral-600 dark:text-neutral-400">
                      <span>{isAr ? gym.governorateAr : gym.governorateEn}</span>
                      {gym.district ? <span> · {gym.district}</span> : null}
                      {gym.address ? <span> · {gym.address}</span> : null}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {mode === 'select' && onSelectGymForOnboarding ? (
                      <button
                        type="button"
                        onClick={() => {
                          if (isOnboardingSelected) {
                            onSelectGymForOnboarding(null, '');
                          } else {
                            setExpandedGymId(gym.id);
                            onSelectGymForOnboarding(gym, noteByGym[gym.id] || '');
                          }
                        }}
                        className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                          isOnboardingSelected
                            ? 'bg-emerald-600 text-white'
                            : 'bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900'
                        }`}
                      >
                        {isOnboardingSelected && <Check className="w-3.5 h-3.5" />}
                        <span>
                          {isOnboardingSelected
                            ? isAr
                              ? 'مختارة للطلب'
                              : 'Selected'
                            : isAr
                              ? 'اختيار القاعة'
                              : 'Select Gym'}
                        </span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setExpandedGymId(isExpanded ? null : gym.id)}
                        className="min-h-[44px] px-3.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#17171A] text-xs font-semibold cursor-pointer"
                      >
                        {isExpanded
                          ? isAr
                            ? 'إخفاء التفاصيل'
                            : 'Hide Details'
                          : isAr
                            ? 'تفاصيل الكابتن والطلب'
                            : 'Coach Info & Join'}
                      </button>
                    )}
                  </div>
                </div>

                {/* Assigned Coach Summary Line */}
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-neutral-700 dark:text-neutral-300 border-t border-neutral-200/70 dark:border-neutral-800/80 pt-2.5">
                  <span className="font-semibold text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1.5">
                    <UserCheck className="w-3.5 h-3.5" />
                    {isAr ? `الكابتن: ${gym.coachName}` : `Coach: ${gym.coachName}`}
                  </span>
                  {(gym.coachUsername || coachByUid.get(gym.coachId)?.username) && (
                    <span className="font-mono text-[11px] text-emerald-600 dark:text-emerald-400">
                      @{gym.coachUsername || coachByUid.get(gym.coachId)?.username}
                    </span>
                  )}
                  {gym.coachSpecialty && (
                    <span className="text-neutral-500">· {gym.coachSpecialty}</span>
                  )}
                  {gym.coachExperience && (
                    <span className="text-neutral-500">· {gym.coachExperience}</span>
                  )}
                </div>

                {/* Full Coach & Gym Details Panel */}
                {isExpanded && (
                  <div className="rounded-xl bg-white dark:bg-[#17171A] border border-neutral-200/80 dark:border-neutral-800 p-3.5 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                      {gym.coachSpecialty && (
                        <div className="flex items-start gap-2">
                          <Award className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                          <div>
                            <p className="text-[11px] text-neutral-500">{isAr ? 'التخصص' : 'Specialty'}</p>
                            <p className="font-medium">{gym.coachSpecialty}</p>
                          </div>
                        </div>
                      )}
                      {gym.coachExperience && (
                        <div className="flex items-start gap-2">
                          <Briefcase className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                          <div>
                            <p className="text-[11px] text-neutral-500">{isAr ? 'الخبرة' : 'Experience'}</p>
                            <p className="font-medium">{gym.coachExperience}</p>
                          </div>
                        </div>
                      )}
                      {gym.workingHours && (
                        <div className="flex items-start gap-2">
                          <Clock className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                          <div>
                            <p className="text-[11px] text-neutral-500">{isAr ? 'أوقات الدوام' : 'Hours'}</p>
                            <p className="font-medium">{gym.workingHours}</p>
                          </div>
                        </div>
                      )}
                      {(contact?.coachPhone || contact?.coachEmail) && (
                        <div className="flex items-start gap-2">
                          <Phone className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                          <div className="space-y-0.5 min-w-0">
                            <p className="text-[11px] text-neutral-500">{isAr ? 'تواصل الكابتن' : 'Coach Contact'}</p>
                            {contact.coachPhone && <p className="font-mono">{contact.coachPhone}</p>}
                            {contact.coachEmail && (
                              <p className="font-mono text-[11px] text-neutral-500 truncate flex items-center gap-1">
                                <Mail className="w-3 h-3 shrink-0" />
                                <span>{contact.coachEmail}</span>
                              </p>
                            )}
                          </div>
                        </div>
                      )}
                    </div>

                    {gym.coachBio && (
                      <p className="text-xs text-neutral-600 dark:text-neutral-300 leading-relaxed border-t border-neutral-100 dark:border-neutral-800 pt-2">
                        {gym.coachBio}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-emerald-500/8 border border-emerald-500/20 text-[11px] text-emerald-700 dark:text-emerald-300">
                      <span className="inline-flex items-center gap-2">
                        <Sparkles className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {isAr
                            ? 'الاشتراك يشمل الكورس والمتابعة الشخصية فقط.'
                            : 'Subscription covers your training course & personal coaching only.'}
                        </span>
                      </span>
                      <a
                        href={`https://www.google.com/maps/dir/?api=1&destination=${gym.latitude},${gym.longitude}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold underline shrink-0"
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span>{isAr ? 'خرائط Google' : 'Google Maps'}</span>
                      </a>
                    </div>

                    {mode === 'preview' ? (
                      <button
                        type="button"
                        onClick={onRequestAuthAction}
                        className="w-full min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <Send className="w-4 h-4" />
                        <span>
                          {isAr ? 'سجّل الدخول لإرسال طلب الانضمام' : 'Sign in to Send Join Request'}
                        </span>
                      </button>
                    ) : onSelectGymForOnboarding ? (
                      <div className="space-y-2">
                        <input
                          type="text"
                          value={noteByGym[gym.id] || ''}
                          onChange={(e) => {
                            const val = e.target.value;
                            setNoteByGym((prev) => ({ ...prev, [gym.id]: val }));
                            if (selectedGymId === gym.id) {
                              onSelectGymForOnboarding(gym, val);
                            }
                          }}
                          placeholder={
                            isAr ? 'ملاحظة اختيارية للكابتن...' : 'Optional note to coach...'
                          }
                          className="w-full min-h-[44px] px-3 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-xs focus:outline-none focus:border-emerald-500"
                        />
                      </div>
                    ) : isLinkedCoach ? (
                      <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-emerald-600/10 border border-emerald-500/30 text-xs text-emerald-700 dark:text-emerald-300 font-semibold">
                        <span className="inline-flex items-center gap-1.5">
                          <Check className="w-4 h-4" />
                          {isAr ? 'مشترك مع هذا الكابتن' : 'Active with this coach'}
                        </span>
                      </div>
                    ) : req && req.status === 'pending' ? (
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs">
                        <div className="space-y-0.5">
                          <p className="font-semibold text-amber-700 dark:text-amber-300">
                            {isAr ? 'بانتظار موافقة الكابتن' : 'Pending coach approval'}
                          </p>
                          <p className="text-[11px] text-neutral-500">
                            {formatTimestamp(req.requestedAtIso)}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={busyGymId === gym.id}
                          onClick={() => handleCancelRequest(req)}
                          className="min-h-[44px] px-3.5 rounded-xl border border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-500/10 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>{isAr ? 'إلغاء' : 'Cancel'}</span>
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {req?.status === 'rejected' && (
                          <p className="text-[11px] text-red-500 font-medium">
                            {isAr
                              ? `تم الرفض (${formatTimestamp(req.respondedAtIso)}) — أرسل طلباً جديداً.`
                              : `Declined (${formatTimestamp(req.respondedAtIso)}).`}
                          </p>
                        )}
                        <input
                          type="text"
                          value={noteByGym[gym.id] || ''}
                          onChange={(e) => setNoteByGym((prev) => ({ ...prev, [gym.id]: e.target.value }))}
                          placeholder={isAr ? 'رسالة مختصرة للكابتن...' : 'Short note to coach...'}
                          className="w-full min-h-[44px] px-3 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-xs focus:outline-none focus:border-emerald-500"
                        />
                        <button
                          type="button"
                          disabled={busyGymId === gym.id}
                          onClick={() => handleSendRequest(gym)}
                          className="w-full min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                        >
                          <Send className="w-4 h-4" />
                          <span>
                            {busyGymId === gym.id
                              ? t.common.loading
                              : isAr
                                ? 'إرسال طلب انضمام للكابتن'
                                : 'Send Join Request'}
                          </span>
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {/* Coaches Registered by @username (without a gym card above) */}
          {visibleCoaches.map((coach) => {
            const cardKey = `coach_${coach.coachId}`;
            const req = reqByCoachId.get(coach.coachId);
            const isExpanded = expandedGymId === cardKey || selectedCoachId === coach.coachId;
            const isLinkedCoach =
              Boolean(profile?.coachId && profile.coachId === coach.coachId && athleteCoachLink?.status === 'active');
            const isOnboardingSelected = Boolean(onSelectCoachForOnboarding && selectedCoachId === coach.coachId);

            return (
              <div
                key={coach.username}
                className={`rounded-2xl border p-4 transition-colors space-y-3 ${
                  isOnboardingSelected || isLinkedCoach
                    ? 'border-emerald-500 bg-emerald-500/[0.04]'
                    : 'border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-[#0F0F11]/80'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="inline-flex items-center gap-1.5 font-bold text-sm sm:text-base">
                        <UserCheck className="w-4 h-4 text-emerald-500 shrink-0" />
                        {coach.coachName}
                      </span>
                      <span className="font-mono text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                        @{coach.username}
                      </span>
                    </div>
                    <p className="text-xs text-neutral-600 dark:text-neutral-400">
                      {coach.gymName || (isAr ? 'مدرب شخصي' : 'Personal Coach')}
                      {(isAr ? coach.governorateAr : coach.governorateEn)
                        ? ` · ${isAr ? coach.governorateAr : coach.governorateEn}`
                        : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {mode === 'select' && onSelectCoachForOnboarding ? (
                      <button
                        type="button"
                        onClick={() => {
                          if (isOnboardingSelected) {
                            onSelectCoachForOnboarding(null, '');
                          } else {
                            setExpandedGymId(cardKey);
                            onSelectCoachForOnboarding(coach, noteByGym[cardKey] || '');
                          }
                        }}
                        className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                          isOnboardingSelected
                            ? 'bg-emerald-600 text-white'
                            : 'bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900'
                        }`}
                      >
                        {isOnboardingSelected && <Check className="w-3.5 h-3.5" />}
                        <span>
                          {isOnboardingSelected
                            ? isAr
                              ? 'مختار للطلب'
                              : 'Selected'
                            : isAr
                              ? 'اختيار الكابتن'
                              : 'Select Coach'}
                        </span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setExpandedGymId(isExpanded ? null : cardKey)}
                        className="min-h-[44px] px-3.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#17171A] text-xs font-semibold cursor-pointer"
                      >
                        {isExpanded
                          ? isAr
                            ? 'إخفاء'
                            : 'Hide'
                          : isAr
                            ? 'تفاصيل الكابتن والطلب'
                            : 'Coach Info & Join'}
                      </button>
                    )}
                  </div>
                </div>

                {isExpanded && (
                  <div className="rounded-xl bg-white dark:bg-[#17171A] border border-neutral-200/80 dark:border-neutral-800 p-3.5 space-y-3">
                    {(coach.coachSpecialty || coach.coachExperience || coach.coachBio) && (
                      <div className="space-y-1.5 text-xs">
                        {coach.coachSpecialty && (
                          <p className="text-neutral-700 dark:text-neutral-300">
                            <span className="text-neutral-500">{isAr ? 'التخصص: ' : 'Specialty: '}</span>
                            {coach.coachSpecialty}
                          </p>
                        )}
                        {coach.coachExperience && (
                          <p className="text-neutral-700 dark:text-neutral-300">
                            <span className="text-neutral-500">{isAr ? 'الخبرة: ' : 'Experience: '}</span>
                            {coach.coachExperience}
                          </p>
                        )}
                        {coach.coachBio && (
                          <p className="text-neutral-600 dark:text-neutral-300 leading-relaxed">
                            {coach.coachBio}
                          </p>
                        )}
                      </div>
                    )}

                    <div className="flex items-start gap-2 p-2.5 rounded-lg bg-emerald-500/8 border border-emerald-500/20 text-[11px] text-emerald-700 dark:text-emerald-300">
                      <Sparkles className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>
                        {isAr
                          ? 'الاشتراك يشمل الكورس والمتابعة الشخصية فقط.'
                          : 'Subscription covers your training course & personal coaching only.'}
                      </span>
                    </div>

                    {mode === 'preview' ? (
                      <button
                        type="button"
                        onClick={onRequestAuthAction}
                        className="w-full min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <Send className="w-4 h-4" />
                        <span>
                          {isAr ? 'سجّل الدخول لإرسال طلب الانضمام' : 'Sign in to Send Join Request'}
                        </span>
                      </button>
                    ) : onSelectCoachForOnboarding ? (
                      <input
                        type="text"
                        value={noteByGym[cardKey] || ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          setNoteByGym((prev) => ({ ...prev, [cardKey]: val }));
                          if (selectedCoachId === coach.coachId) {
                            onSelectCoachForOnboarding(coach, val);
                          }
                        }}
                        placeholder={isAr ? 'ملاحظة اختيارية للكابتن...' : 'Optional note to coach...'}
                        className="w-full min-h-[44px] px-3 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-xs focus:outline-none focus:border-emerald-500"
                      />
                    ) : isLinkedCoach ? (
                      <div className="flex items-center gap-2 p-3 rounded-xl bg-emerald-600/10 border border-emerald-500/30 text-xs text-emerald-700 dark:text-emerald-300 font-semibold">
                        <Check className="w-4 h-4" />
                        <span>{isAr ? 'مشترك مع هذا الكابتن' : 'Active with this coach'}</span>
                      </div>
                    ) : req && req.status === 'pending' ? (
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs">
                        <div className="space-y-0.5">
                          <p className="font-semibold text-amber-700 dark:text-amber-300">
                            {isAr ? 'بانتظار موافقة الكابتن' : 'Pending coach approval'}
                          </p>
                          <p className="text-[11px] text-neutral-500">
                            {formatTimestamp(req.requestedAtIso)}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={busyGymId === cardKey}
                          onClick={() => handleCancelRequest(req, cardKey)}
                          className="min-h-[44px] px-3.5 rounded-xl border border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-500/10 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>{isAr ? 'إلغاء' : 'Cancel'}</span>
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <input
                          type="text"
                          value={noteByGym[cardKey] || ''}
                          onChange={(e) => setNoteByGym((prev) => ({ ...prev, [cardKey]: e.target.value }))}
                          placeholder={isAr ? 'رسالة مختصرة للكابتن...' : 'Short note to coach...'}
                          className="w-full min-h-[44px] px-3 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-xs focus:outline-none focus:border-emerald-500"
                        />
                        <button
                          type="button"
                          disabled={busyGymId === cardKey}
                          onClick={() => handleSendCoachRequest(coach)}
                          className="w-full min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                        >
                          <Send className="w-4 h-4" />
                          <span>
                            {busyGymId === cardKey
                              ? t.common.loading
                              : isAr
                                ? 'إرسال طلب انضمام للكابتن'
                                : 'Send Join Request'}
                          </span>
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
