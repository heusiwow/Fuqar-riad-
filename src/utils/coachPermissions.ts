import { CoachPermissionMode, CoachPermissions, UserProfile } from '../types/ironlog';

export const COACH_ONLY_PRESET: CoachPermissions = {
  mode: 'coach_only',
  manageAthletes: true,
  manageCourses: true,
  manageFinance: false,
  manageTeam: false,
  manageBroadcasts: true,
  manageQr: true,
};

export const COACH_OWNER_PRESET: CoachPermissions = {
  mode: 'coach_owner',
  manageAthletes: true,
  manageCourses: true,
  manageFinance: true,
  manageTeam: true,
  manageBroadcasts: true,
  manageQr: true,
};

export const DEFAULT_COACH_PERMISSIONS: CoachPermissions = COACH_OWNER_PRESET;

export function buildCoachPermissionPreset(mode: CoachPermissionMode): CoachPermissions {
  if (mode === 'coach_only') return { ...COACH_ONLY_PRESET };
  if (mode === 'coach_owner') return { ...COACH_OWNER_PRESET };
  return { ...COACH_OWNER_PRESET, mode: 'custom' };
}

export function resolveCoachPermissions(
  profile: UserProfile | null | undefined,
  isAdmin = false
): CoachPermissions {
  if (isAdmin && !profile?.coachPermissions) {
    return { ...COACH_OWNER_PRESET };
  }
  const raw = profile?.coachPermissions;
  if (!raw) {
    return { ...DEFAULT_COACH_PERMISSIONS };
  }
  const mode = raw.mode ?? 'coach_owner';
  return {
    mode,
    manageAthletes: raw.manageAthletes !== false,
    manageCourses: raw.manageCourses !== false,
    manageFinance: mode === 'coach_owner' ? true : Boolean(raw.manageFinance),
    manageTeam: raw.manageTeam !== false,
    manageBroadcasts: raw.manageBroadcasts !== false,
    manageQr: raw.manageQr !== false,
  };
}
