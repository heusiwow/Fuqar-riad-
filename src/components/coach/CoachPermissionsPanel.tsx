import React from 'react';
import {
  Building2,
  Check,
  Dumbbell,
  Megaphone,
  QrCode,
  ShieldCheck,
  SlidersHorizontal,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { CoachPermissionMode, CoachPermissions } from '../../types/ironlog';
import { buildCoachPermissionPreset } from '../../utils/coachPermissions';

interface CoachPermissionsPanelProps {
  value: CoachPermissions;
  onChange: (next: CoachPermissions) => void;
  compact?: boolean;
  saving?: boolean;
}

type PermissionKey = keyof Omit<CoachPermissions, 'mode'>;

export const CoachPermissionsPanel: React.FC<CoachPermissionsPanelProps> = ({
  value,
  onChange,
  compact = false,
  saving = false,
}) => {
  const { language } = useApp();
  const isAr = language === 'ar';

  const modes: {
    id: CoachPermissionMode;
    title: string;
    desc: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    {
      id: 'coach_only',
      title: isAr ? 'مدرب تدريب فقط' : 'Training Coach Only',
      desc: isAr
        ? 'يركز على اللاعبين والكورسات والرسائل والباركود بدون أقسام المالية والفريق.'
        : 'Focuses on athletes, custom courses, messages & QR without finance or staff tabs.',
      icon: Dumbbell,
    },
    {
      id: 'coach_owner',
      title: isAr ? 'مدرب + مشرف قاعة' : 'Coach & Hall Supervisor',
      desc: isAr
        ? 'صلاحية كاملة تشمل اللاعبين، الكورسات، اشتراكات القاعة، إدارة فريق المدربين، التعميمات والباركود.'
        : 'Full coaching access including athletes, custom courses, gym subscriptions, staff team, broadcasts & QR.',
      icon: Building2,
    },
    {
      id: 'custom',
      title: isAr ? 'تخصيص الصلاحيات' : 'Custom Permissions',
      desc: isAr
        ? 'اختر الأقسام التي تظهر في لوحة المدرب يدوياً حسب دورك في القاعة.'
        : 'Choose individually which workspace tools appear in your Coach console.',
      icon: SlidersHorizontal,
    },
  ];

  const permissionItems: {
    key: PermissionKey;
    label: string;
    desc: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    {
      key: 'manageAthletes',
      label: isAr ? 'تسجيل ونقل وإدارة اللاعبين' : 'Register, Migrate & Manage Athletes',
      desc: isAr
        ? 'إضافة لاعبين جدد، نقل اللاعبين القدامى، وإدارة المجموعات وسجل المتدربين.'
        : 'Add new athletes, migrate legacy members, and manage squads & roster.',
      icon: UserPlus,
    },
    {
      key: 'manageCourses',
      label: isAr ? 'تصميم وإرسال الكورسات المخصصة' : 'Custom Courses & Workouts',
      desc: isAr
        ? 'بناء الجداول الأسبوعية وإرسال الكورسات وتعديلها للاعبين.'
        : 'Build weekly split programs and assign/edit courses for athletes.',
      icon: Dumbbell,
    },
    {
      key: 'manageFinance',
      label: isAr ? 'حسابات واشتراكات القاعة' : 'Gym Accounts & Subscriptions',
      desc: isAr
        ? 'تسجيل اللاعبين في القاعة، تثبيت الفئات والأسعار بالدينار، وتجديد اشتراكات القاعة.'
        : 'Register gym members, set fixed IQD categories, and manage gym subscriptions.',
      icon: Wallet,
    },
    {
      key: 'manageTeam',
      label: isAr ? 'فريق المدربين والفنيين' : 'Staff & Coaching Team',
      desc: isAr
        ? 'تعيين مسؤول فريق واحد مع مدربين وفنيين وتوزيع ساعات العمل.'
        : 'Assign 1 team supervisor plus assistant coaches and floor technicians.',
      icon: Users,
    },
    {
      key: 'manageBroadcasts',
      label: isAr ? 'التعميمات والرسائل الجماعية' : 'Team Broadcasts & Messaging',
      desc: isAr
        ? 'إرسال إعلانات جماعية للمجموعات أو لكل اللاعبين النشطين.'
        : 'Send team-wide announcements to squads or all active athletes.',
      icon: Megaphone,
    },
    {
      key: 'manageQr',
      label: isAr ? 'باركود القاعة وروابط الدعوة' : 'Gym QR Code & Invite Links',
      desc: isAr
        ? 'إصدار باركود القاعة القابل للطباعة وروابط تسجيل اللاعبين.'
        : 'Generate printable hall QR poster and direct player join codes.',
      icon: QrCode,
    },
  ];

  const handleModeSelect = (mode: CoachPermissionMode) => {
    if (mode === 'custom') {
      onChange({ ...value, mode: 'custom' });
    } else {
      onChange(buildCoachPermissionPreset(mode));
    }
  };

  const handleToggleKey = (key: PermissionKey) => {
    onChange({
      ...value,
      mode: 'custom',
      [key]: !value[key],
    });
  };

  return (
    <div
      className={`rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-[#0F0F11]/70 ${
        compact ? 'p-4 space-y-3.5' : 'p-4 sm:p-5 space-y-4'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <p className="text-xs font-bold text-neutral-900 dark:text-neutral-100 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
            <span>
              {isAr ? 'تخصيص صلاحيات حساب المدرب' : 'Coach Workspace Permissions'}
            </span>
          </p>
          <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
            {isAr
              ? 'الأقسام المفعّلة فقط ستظهر في واجهة الكابتن، والأقسام غير المحددة تبقى مخفية.'
              : 'Only enabled modules appear in your Coach Console; unchecked sections stay hidden.'}
          </p>
        </div>
        {saving && (
          <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
            {isAr ? 'جاري الحفظ...' : 'Saving...'}
          </span>
        )}
      </div>

      {/* Mode Presets */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        {modes.map((m) => {
          const Icon = m.icon;
          const active = value.mode === m.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => handleModeSelect(m.id)}
              className={`text-start rounded-xl border p-3 transition-colors cursor-pointer flex flex-col gap-1.5 ${
                active
                  ? 'border-emerald-500 bg-emerald-500/10 text-neutral-900 dark:text-white'
                  : 'border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#17171A] hover:border-neutral-300 dark:hover:border-neutral-700'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold">
                  <Icon className={`w-3.5 h-3.5 ${active ? 'text-emerald-500' : 'text-neutral-500'}`} />
                  <span>{m.title}</span>
                </span>
                {active && (
                  <span className="w-4 h-4 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0">
                    <Check className="w-2.5 h-2.5" />
                  </span>
                )}
              </div>
              {!compact && (
                <p className="text-[11px] text-neutral-500 dark:text-neutral-400 leading-relaxed">
                  {m.desc}
                </p>
              )}
            </button>
          );
        })}
      </div>

      {/* Individual Module Toggles */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {permissionItems.map((item) => {
          const Icon = item.icon;
          const enabled = value[item.key];
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => handleToggleKey(item.key)}
              aria-pressed={enabled}
              className={`text-start rounded-xl border p-3 transition-colors cursor-pointer flex items-start justify-between gap-3 ${
                enabled
                  ? 'border-emerald-500/40 bg-white dark:bg-[#17171A]'
                  : 'border-neutral-200 dark:border-neutral-800 bg-neutral-100/60 dark:bg-[#0D0F12] opacity-75'
              }`}
            >
              <div className="min-w-0 space-y-0.5">
                <p className="text-xs font-semibold flex items-center gap-1.5">
                  <Icon
                    className={`w-3.5 h-3.5 shrink-0 ${
                      enabled ? 'text-emerald-500' : 'text-neutral-400'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </p>
                {!compact && (
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400 leading-snug">
                    {item.desc}
                  </p>
                )}
              </div>
              <span
                className={`mt-0.5 w-9 h-5 rounded-full transition-colors relative shrink-0 ${
                  enabled ? 'bg-emerald-600' : 'bg-neutral-300 dark:bg-neutral-700'
                }`}
              >
                <span
                  className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-transform ${
                    enabled
                      ? isAr
                        ? 'left-0.5'
                        : 'right-0.5'
                      : isAr
                        ? 'right-0.5'
                        : 'left-0.5'
                  }`}
                />
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
