import React, { useMemo, useState } from 'react';
import {
  Crown,
  Edit3,
  Phone,
  Plus,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  deleteCoachTeamMember,
  generateSafeId,
  saveCoachTeamMember,
} from '../../services/firestoreService';
import {
  CoachTeamMember,
  CoachTeamMemberPermissions,
  CoachTeamRole,
} from '../../types/ironlog';
import { formatAppError } from '../../utils/errorMessages';

type StaffFilter = 'all' | 'coach' | 'technician';

const DEFAULT_STAFF_PERMS: CoachTeamMemberPermissions = {
  canRegisterAthletes: true,
  canAssignCourses: true,
  canViewFinance: false,
  canManageTeam: false,
};

export const CoachTeamView: React.FC = () => {
  const { firebaseUser, language, t, coachTeamMembers, showToast } = useApp();
  const isAr = language === 'ar';

  const [roleFilter, setRoleFilter] = useState<StaffFilter>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<CoachTeamMember | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Form drafts
  const [displayName, setDisplayName] = useState('');
  const [teamRole, setTeamRole] = useState<CoachTeamRole>('coach');
  const [phone, setPhone] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [shiftLabel, setShiftLabel] = useState('');
  const [status, setStatus] = useState<'active' | 'inactive'>('active');
  const [notes, setNotes] = useState('');
  const [perms, setPerms] = useState<CoachTeamMemberPermissions>({ ...DEFAULT_STAFF_PERMS });

  const supervisor = useMemo(
    () => coachTeamMembers.find((m) => m.teamRole === 'supervisor') || null,
    [coachTeamMembers]
  );

  const staffMembers = useMemo(
    () =>
      coachTeamMembers.filter((m) => {
        if (m.teamRole === 'supervisor') return false;
        if (roleFilter === 'all') return true;
        return m.teamRole === roleFilter;
      }),
    [coachTeamMembers, roleFilter]
  );

  const stats = useMemo(() => {
    const coaches = coachTeamMembers.filter((m) => m.teamRole === 'coach').length;
    const technicians = coachTeamMembers.filter((m) => m.teamRole === 'technician').length;
    const activeCount = coachTeamMembers.filter((m) => m.status === 'active').length;
    return {
      total: coachTeamMembers.length,
      hasSupervisor: Boolean(supervisor),
      coaches,
      technicians,
      activeCount,
    };
  }, [coachTeamMembers, supervisor]);

  const openAddModal = (presetRole: CoachTeamRole = 'coach') => {
    setEditingMember(null);
    setDisplayName('');
    setTeamRole(presetRole);
    setPhone('');
    setSpecialty('');
    setShiftLabel(isAr ? 'الفترة المسائية' : 'Evening Shift');
    setStatus('active');
    setNotes('');
    setPerms(
      presetRole === 'supervisor'
        ? {
            canRegisterAthletes: true,
            canAssignCourses: true,
            canViewFinance: true,
            canManageTeam: true,
          }
        : presetRole === 'technician'
          ? {
              canRegisterAthletes: true,
              canAssignCourses: false,
              canViewFinance: false,
              canManageTeam: false,
            }
          : { ...DEFAULT_STAFF_PERMS }
    );
    setModalOpen(true);
  };

  const openEditModal = (member: CoachTeamMember) => {
    setEditingMember(member);
    setDisplayName(member.displayName);
    setTeamRole(member.teamRole);
    setPhone(member.phone || '');
    setSpecialty(member.specialty || '');
    setShiftLabel(member.shiftLabel || '');
    setStatus(member.status);
    setNotes(member.notes || '');
    setPerms({
      canRegisterAthletes: Boolean(member.permissions?.canRegisterAthletes),
      canAssignCourses: Boolean(member.permissions?.canAssignCourses),
      canViewFinance: Boolean(member.permissions?.canViewFinance),
      canManageTeam: member.teamRole === 'supervisor' || Boolean(member.permissions?.canManageTeam),
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !displayName.trim()) return;
    setSaving(true);
    try {
      await saveCoachTeamMember(
        firebaseUser.uid,
        {
          id: editingMember?.id || generateSafeId('staff'),
          displayName: displayName.trim(),
          teamRole,
          phone: phone.trim(),
          specialty: specialty.trim(),
          shiftLabel: shiftLabel.trim(),
          status,
          permissions:
            teamRole === 'supervisor'
              ? {
                  canRegisterAthletes: true,
                  canAssignCourses: true,
                  canViewFinance: true,
                  canManageTeam: true,
                }
              : {
                  ...perms,
                  canManageTeam: false,
                },
          notes: notes.trim(),
        },
        Boolean(editingMember),
        coachTeamMembers
      );
      setModalOpen(false);
      showToast(t.common.savedSuccess);
    } catch (err) {
      showToast(formatAppError(err, language, t.common.errorGeneric), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handlePromoteSupervisor = async (member: CoachTeamMember) => {
    if (!firebaseUser) return;
    try {
      await saveCoachTeamMember(
        firebaseUser.uid,
        {
          ...member,
          teamRole: 'supervisor',
          permissions: {
            canRegisterAthletes: true,
            canAssignCourses: true,
            canViewFinance: true,
            canManageTeam: true,
          },
        },
        true,
        coachTeamMembers
      );
      showToast(
        isAr
          ? `تم تعيين ${member.displayName} مسؤولاً للفريق`
          : `${member.displayName} is now Team Supervisor`
      );
    } catch (err) {
      showToast(formatAppError(err, language, t.common.errorGeneric), 'error');
    }
  };

  const handleToggleActive = async (member: CoachTeamMember) => {
    if (!firebaseUser) return;
    try {
      await saveCoachTeamMember(
        firebaseUser.uid,
        {
          ...member,
          status: member.status === 'active' ? 'inactive' : 'active',
        },
        true,
        coachTeamMembers
      );
      showToast(t.common.savedSuccess);
    } catch (err) {
      showToast(formatAppError(err, language, t.common.errorGeneric), 'error');
    }
  };

  const handleDelete = async (memberId: string) => {
    try {
      await deleteCoachTeamMember(memberId);
      setConfirmDeleteId(null);
      showToast(t.common.savedSuccess);
    } catch (err) {
      showToast(formatAppError(err, language, t.common.errorGeneric), 'error');
    }
  };

  const roleLabel = (role: CoachTeamRole) => {
    if (role === 'supervisor') return isAr ? 'مسؤول الفريق' : 'Team Supervisor';
    if (role === 'technician') return isAr ? 'فني / مشرف صالة' : 'Technician / Floor Staff';
    return isAr ? 'مدرب' : 'Coach';
  };

  const permSummaryText = (m: CoachTeamMember) => {
    if (m.teamRole === 'supervisor') {
      return isAr
        ? 'صلاحية إشراف كاملة على الفريق، تسجيل اللاعبين، الكورسات والمالية'
        : 'Full authority over staff, athlete intake, courses & gym finance';
    }
    const list: string[] = [];
    if (m.permissions?.canRegisterAthletes) list.push(isAr ? 'تسجيل اللاعبين' : 'Intake');
    if (m.permissions?.canAssignCourses) list.push(isAr ? 'الكورسات' : 'Courses');
    if (m.permissions?.canViewFinance) list.push(isAr ? 'المالية' : 'Finance');
    return list.length > 0
      ? list.join(' · ')
      : isAr
        ? 'متابعة ميدانية بدون صلاحيات تعديل'
        : 'Floor assistance only';
  };

  return (
    <div className="space-y-5">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-[#17171A] border border-neutral-200/80 dark:border-white/[0.07] rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.03)] dark:shadow-none p-4 sm:p-5">
        <div className="space-y-1">
          <h2 className="text-lg font-bold flex items-center gap-2">
            <Users className="w-5 h-5 text-emerald-500" />
            {isAr ? 'فريق التدريب والإشراف' : 'Coaching Team & Floor Staff'}
          </h2>
          <p className="text-xs text-neutral-500 dark:text-neutral-400">
            {isAr
              ? 'عيّن مسؤولاً واحداً لديه صلاحيات الإشراف على الفريق، ووزّع باقي الأعضاء إلى مدربين وفنيين.'
              : 'Assign 1 Team Supervisor with oversight authority, and organize remaining staff as Coaches or Technicians.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!supervisor && (
            <button
              type="button"
              onClick={() => openAddModal('supervisor')}
              className="min-h-[42px] px-3.5 rounded-xl border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/15 text-amber-700 dark:text-amber-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Crown className="w-4 h-4" />
              {isAr ? 'تعيين مسؤول الفريق' : 'Assign Supervisor'}
            </button>
          )}
          <button
            type="button"
            onClick={() => openAddModal('coach')}
            className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {isAr ? 'إضافة عضو للفريق' : 'Add Team Member'}
          </button>
        </div>
      </div>

      {/* 3-Card Summary */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white dark:bg-[#17171A] border border-neutral-200/80 dark:border-white/[0.07] rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.03)] dark:shadow-none p-4 space-y-1">
          <p className="text-xs text-neutral-500">{isAr ? 'إجمالي الكادر' : 'Total Staff'}</p>
          <p className="text-2xl font-bold font-mono tabular-nums">{stats.total}</p>
          <p className="text-[11px] text-neutral-500 font-mono tabular-nums">
            {isAr ? `النشطون حالياً: ${stats.activeCount}` : `Active now: ${stats.activeCount}`}
          </p>
        </div>

        <div className="bg-white dark:bg-[#17171A] border border-neutral-200/80 dark:border-white/[0.07] rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.03)] dark:shadow-none p-4 space-y-1">
          <p className="text-xs text-neutral-500">{isAr ? 'مسؤول الفريق (الحد الأقصى 1)' : 'Team Supervisor (Max 1)'}</p>
          <p className="text-base font-bold truncate text-amber-600 dark:text-amber-400">
            {supervisor ? supervisor.displayName : isAr ? 'غير معيّن بعد' : 'Not Assigned'}
          </p>
          <p className="text-[11px] text-neutral-500">
            {supervisor
              ? supervisor.shiftLabel || (isAr ? 'صلاحية كاملة على الفريق' : 'Full team authority')
              : isAr
                ? 'يمكنك تعيين عضو واحد كمسؤول'
                : 'Designate 1 member as supervisor'}
          </p>
        </div>

        <div className="bg-white dark:bg-[#17171A] border border-neutral-200/80 dark:border-white/[0.07] rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.03)] dark:shadow-none p-4 space-y-1">
          <p className="text-xs text-neutral-500">{isAr ? 'توزيع الفريق الميداني' : 'Role Distribution'}</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
            {stats.coaches} <span className="text-xs font-sans font-normal text-neutral-500">{isAr ? 'مدرب' : 'Coaches'}</span> · {stats.technicians}{' '}
            <span className="text-xs font-sans font-normal text-neutral-500">{isAr ? 'فني' : 'Tech'}</span>
          </p>
          <p className="text-[11px] text-neutral-500">
            {isAr ? 'توزيع الصلاحيات والشفتات' : 'Shift & permission assignments'}
          </p>
        </div>
      </section>

      {/* Highlighted Single Supervisor Slot */}
      {supervisor && (
        <section className="bg-white dark:bg-[#17171A] border border-amber-500/40 rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs text-amber-600 dark:text-amber-400 font-semibold">
                <Crown className="w-4 h-4 shrink-0" />
                <span>{isAr ? 'المسؤول الأول عن الفريق' : 'Lead Team Supervisor'}</span>
                <span aria-hidden="true">·</span>
                <span className={supervisor.status === 'active' ? 'text-emerald-600 dark:text-emerald-400' : 'text-neutral-500'}>
                  {supervisor.status === 'active'
                    ? isAr
                      ? 'على رأس العمل'
                      : 'Active'
                    : isAr
                      ? 'متوقف مؤقتاً'
                      : 'Inactive'}
                </span>
              </div>
              <h3 className="text-base font-bold truncate">{supervisor.displayName}</h3>
              <p className="text-xs text-neutral-600 dark:text-neutral-400">
                {permSummaryText(supervisor)}
              </p>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-neutral-500 pt-0.5">
                {supervisor.phone && (
                  <span className="inline-flex items-center gap-1 font-mono" dir="ltr">
                    <Phone className="w-3 h-3" />
                    {supervisor.phone}
                  </span>
                )}
                {supervisor.specialty && <span>· {supervisor.specialty}</span>}
                {supervisor.shiftLabel && <span>· {supervisor.shiftLabel}</span>}
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => openEditModal(supervisor)}
                className="min-h-[38px] px-3 rounded-xl border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
                {t.common.edit}
              </button>
              {confirmDeleteId === supervisor.id ? (
                <div className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => void handleDelete(supervisor.id)}
                    className="min-h-[38px] px-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-semibold cursor-pointer"
                  >
                    {t.common.confirm}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(null)}
                    className="min-h-[38px] px-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 text-xs cursor-pointer"
                  >
                    {t.common.cancel}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(supervisor.id)}
                  className="min-h-[38px] px-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 hover:bg-rose-500/10 text-rose-500 cursor-pointer"
                  aria-label={t.common.delete}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Filter Bar for Coaches & Technicians */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-white dark:bg-[#17171A] border border-neutral-200 dark:border-neutral-800">
          {(
            [
              ['all', isAr ? `الكل (${stats.coaches + stats.technicians})` : `All (${stats.coaches + stats.technicians})`],
              ['coach', isAr ? `مدربون (${stats.coaches})` : `Coaches (${stats.coaches})`],
              ['technician', isAr ? `فنيون (${stats.technicians})` : `Technicians (${stats.technicians})`],
            ] as [StaffFilter, string][]
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setRoleFilter(key)}
              className={`min-h-[34px] px-3 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                roleFilter === key
                  ? 'bg-emerald-600 text-white'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Staff List */}
      {coachTeamMembers.length === 0 ? (
        <div className="bg-white dark:bg-[#17171A] border border-dashed border-neutral-300 dark:border-neutral-800 rounded-2xl p-10 text-center space-y-3">
          <Users className="w-8 h-8 text-emerald-500 mx-auto opacity-80" />
          <p className="text-sm font-semibold">
            {isAr ? 'لم تضف أعضاء لفريقك التدريبي بعد' : 'No team members added yet'}
          </p>
          <p className="text-xs text-neutral-500 max-w-md mx-auto">
            {isAr
              ? 'أضف مسؤول فريق واحد بصلاحيات كاملة، ثم أضف المدربين والفنيين مع تحديد فترة العمل لكل عضو.'
              : 'Add 1 Team Supervisor with oversight permissions, plus Coaches and Technicians with shift schedules.'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => openAddModal('supervisor')}
              className="min-h-[42px] px-4 rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Crown className="w-4 h-4" />
              {isAr ? 'إضافة مسؤول الفريق' : 'Add Team Supervisor'}
            </button>
            <button
              type="button"
              onClick={() => openAddModal('coach')}
              className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {isAr ? 'إضافة مدرب / فني' : 'Add Coach / Technician'}
            </button>
          </div>
        </div>
      ) : staffMembers.length === 0 ? (
        <div className="bg-white dark:bg-[#17171A] border border-neutral-200/80 dark:border-white/[0.07] rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.03)] dark:shadow-none p-8 text-center text-xs text-neutral-500 space-y-2.5">
          <p>
            {isAr
              ? 'لا يوجد أعضاء تحت هذا الفلتر حالياً.'
              : 'No staff members match the selected filter.'}
          </p>
          {roleFilter !== 'all' && (
            <button
              type="button"
              onClick={() => setRoleFilter('all')}
              className="min-h-[34px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
            >
              {isAr ? 'عرض كل الأعضاء' : 'Show All Staff'}
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {staffMembers.map((member) => (
            <div
              key={member.id}
              className={`bg-white dark:bg-[#17171A] border border-neutral-200/80 dark:border-white/[0.07] rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.03)] dark:shadow-none p-4 flex flex-col justify-between gap-3 ${
                member.status === 'inactive' ? 'opacity-70' : ''
              }`}
            >
              <div className="space-y-1.5 min-w-0">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h4 className="text-sm font-bold truncate">{member.displayName}</h4>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-neutral-500 mt-0.5">
                      <span className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
                        {member.teamRole === 'technician' ? (
                          <Wrench className="w-3 h-3" />
                        ) : (
                          <UserCheck className="w-3 h-3" />
                        )}
                        {roleLabel(member.teamRole)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {member.status === 'active'
                          ? isAr
                            ? 'نشط'
                            : 'Active'
                          : isAr
                            ? 'متوقف'
                            : 'Inactive'}
                      </span>
                      {member.shiftLabel && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{member.shiftLabel}</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <p className="text-xs text-neutral-600 dark:text-neutral-300">
                  {permSummaryText(member)}
                </p>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-neutral-500">
                  {member.phone && (
                    <span className="font-mono" dir="ltr">
                      {member.phone}
                    </span>
                  )}
                  {member.specialty && <span>· {member.specialty}</span>}
                  {member.notes && <span className="truncate max-w-xs">· {member.notes}</span>}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-neutral-100 dark:border-neutral-800/80">
                <button
                  type="button"
                  onClick={() => void handlePromoteSupervisor(member)}
                  className="min-h-[34px] px-2.5 rounded-lg border border-amber-500/35 hover:bg-amber-500/10 text-amber-700 dark:text-amber-300 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Crown className="w-3 h-3" />
                  {isAr ? 'ترقية لمسؤول' : 'Make Supervisor'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleToggleActive(member)}
                  className="min-h-[34px] px-2.5 rounded-lg border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-[11px] font-medium cursor-pointer"
                >
                  {member.status === 'active'
                    ? isAr
                      ? 'إيقاف مؤقت'
                      : 'Pause'
                    : isAr
                      ? 'تفعيل'
                      : 'Activate'}
                </button>
                <button
                  type="button"
                  onClick={() => openEditModal(member)}
                  className="min-h-[34px] px-2.5 rounded-lg border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-[11px] inline-flex items-center gap-1 cursor-pointer"
                >
                  <Edit3 className="w-3 h-3" />
                  {t.common.edit}
                </button>
                {confirmDeleteId === member.id ? (
                  <div className="inline-flex items-center gap-1 ms-auto">
                    <button
                      type="button"
                      onClick={() => void handleDelete(member.id)}
                      className="min-h-[34px] px-2.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-[11px] font-semibold cursor-pointer"
                    >
                      {t.common.confirm}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="min-h-[34px] px-2.5 rounded-lg border border-neutral-200 dark:border-neutral-800 text-[11px] cursor-pointer"
                    >
                      {t.common.cancel}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(member.id)}
                    className="min-h-[34px] px-2.5 rounded-lg border border-neutral-200 dark:border-neutral-800 hover:bg-rose-500/10 text-rose-500 cursor-pointer ms-auto"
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

      {/* Add / Edit Team Member Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white dark:bg-[#17171A] border border-neutral-200/80 dark:border-white/[0.07] rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.03)] dark:shadow-none p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">
                {editingMember
                  ? isAr
                    ? 'تعديل بيانات عضو الفريق'
                    : 'Edit Team Member'
                  : isAr
                    ? 'إضافة عضو جديد للفريق'
                    : 'Add New Team Member'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-2 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4">
              {/* Role Selector */}
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-neutral-500">
                  {isAr ? 'الدور داخل الفريق:' : 'Team Role:'}
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      ['supervisor', isAr ? 'مسؤول الفريق (1)' : 'Supervisor (1)'],
                      ['coach', isAr ? 'مدرب' : 'Coach'],
                      ['technician', isAr ? 'فني / صالة' : 'Technician'],
                    ] as [CoachTeamRole, string][]
                  ).map(([rKey, lbl]) => (
                    <button
                      key={rKey}
                      type="button"
                      onClick={() => {
                        setTeamRole(rKey);
                        if (rKey === 'supervisor') {
                          setPerms({
                            canRegisterAthletes: true,
                            canAssignCourses: true,
                            canViewFinance: true,
                            canManageTeam: true,
                          });
                        } else {
                          setPerms((prev) => ({ ...prev, canManageTeam: false }));
                        }
                      }}
                      className={`min-h-[40px] px-2 rounded-xl border text-xs font-semibold cursor-pointer ${
                        teamRole === rKey
                          ? rKey === 'supervisor'
                            ? 'bg-amber-500/15 border-amber-500 text-amber-700 dark:text-amber-300'
                            : 'bg-emerald-600 border-emerald-500 text-white'
                          : 'bg-neutral-50 dark:bg-[#0F0F11] border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
                {teamRole === 'supervisor' && supervisor && supervisor.id !== editingMember?.id && (
                  <p className="text-[11px] text-amber-600 dark:text-amber-400">
                    {isAr
                      ? `ملاحظة: اختيار «مسؤول» سينقل ${supervisor.displayName} تلقائياً إلى دور «مدرب» ليبقى مسؤول واحد فقط.`
                      : `Note: Assigning Supervisor automatically demotes ${supervisor.displayName} to Coach so only 1 supervisor exists.`}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-neutral-500">
                    {isAr ? 'الاسم الكامل *' : 'Full Name *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder={isAr ? 'مثال: كابتن حسام' : 'Staff full name'}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-neutral-500">
                    {isAr ? 'رقم الهاتف' : 'Phone Number'}
                  </label>
                  <input
                    type="tel"
                    dir="ltr"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="0770..."
                    className="w-full min-h-[42px] px-3 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 font-mono text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-neutral-500">
                    {isAr ? 'التخصص' : 'Specialty'}
                  </label>
                  <input
                    type="text"
                    value={specialty}
                    onChange={(e) => setSpecialty(e.target.value)}
                    placeholder={isAr ? 'مثال: تضخيم / صيانة / تغذية' : 'e.g. Strength / Floor'}
                    className="w-full min-h-[40px] px-3 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-neutral-500">
                    {isAr ? 'فترة الدوام (الشفت)' : 'Work Shift'}
                  </label>
                  <input
                    type="text"
                    value={shiftLabel}
                    onChange={(e) => setShiftLabel(e.target.value)}
                    placeholder={isAr ? 'صباحي / مسائي' : 'Morning / Evening'}
                    className="w-full min-h-[40px] px-3 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-xs"
                  />
                </div>
              </div>

              {/* Staff Permissions */}
              <div className="space-y-2 p-3.5 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800">
                <p className="text-xs font-semibold flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                  {isAr ? 'صلاحيات العضو:' : 'Member Permissions:'}
                </p>
                {teamRole === 'supervisor' ? (
                  <p className="text-[11px] text-amber-600 dark:text-amber-300">
                    {isAr
                      ? 'المسؤول يملك كافة الصلاحيات تلقائياً على المدربين والفنيين واللاعبين والحسابات.'
                      : 'Team Supervisor automatically holds full oversight over coaches, technicians, athletes, and accounts.'}
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {(
                      [
                        ['canRegisterAthletes', isAr ? 'تسجيل اللاعبين' : 'Register Athletes'],
                        ['canAssignCourses', isAr ? 'إدارة الكورسات' : 'Assign Courses'],
                        ['canViewFinance', isAr ? 'عرض المالية' : 'View Finance'],
                      ] as const
                    ).map(([pKey, pLabel]) => (
                      <label
                        key={pKey}
                        className="p-2.5 rounded-lg bg-white dark:bg-[#17171A] border border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <span className="text-[11px] font-medium">{pLabel}</span>
                        <input
                          type="checkbox"
                          checked={perms[pKey]}
                          onChange={(e) =>
                            setPerms((prev) => ({ ...prev, [pKey]: e.target.checked }))
                          }
                          className="w-4 h-4 accent-emerald-500"
                        />
                      </label>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as 'active' | 'inactive')}
                  className="min-h-[40px] px-3 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-xs"
                >
                  <option value="active">{isAr ? 'نشط على رأس العمل' : 'Active'}</option>
                  <option value="inactive">{isAr ? 'إجازة / متوقف' : 'Inactive'}</option>
                </select>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={isAr ? 'ملاحظات إدارية...' : 'Admin notes...'}
                  className="min-h-[40px] px-3 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-xs"
                />
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
              >
                {saving ? t.common.loading : t.common.save}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
