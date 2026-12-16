import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Copy,
  Dumbbell,
  Eye,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { CURATED_PROGRAM_TEMPLATES, localizeTemplateNote } from '../../data/programTemplates';
import {
  DIFFICULTY_LABELS,
  GOAL_LABELS,
  MUSCLE_LABELS,
  SPLIT_LABELS,
  tLabel,
  WEEKDAYS,
} from '../../i18n/translations';
import {
  dismissCoachAssignment,
  generateSafeId,
  sendCoachAssignment,
  updateCoachingLink,
} from '../../services/firestoreService';
import {
  CoachAssignment,
  CoachingLink,
  DifficultyLevel,
  MuscleGroup,
  SetTechnique,
  SplitType,
  TrainingGoal,
  WorkoutExerciseItem,
  WorkoutTemplate,
} from '../../types/ironlog';
import { getLocalDateKey, toDisplayWeight, toStorageKg } from '../../utils/calculations';
import { formatAppError } from '../../utils/errorMessages';
import { NumericInput } from '../common/NumericInput';
import { ExerciseThumbnail } from '../exercises/ExerciseThumbnail';
import { AthleteBundle } from './coachHelpers';

interface CustomCourseModalProps {
  link: CoachingLink;
  existingAssignment?: CoachAssignment | null;
  athleteBundle?: AthleteBundle | null;
  onClose: () => void;
  onAssigned: (link: CoachingLink, programName: string) => void;
}

interface DayDraft {
  dayIndex: number;
  isRestDay: boolean;
  workoutName: string;
  exercises: WorkoutExerciseItem[];
}

function buildBlankDays(isAr: boolean): DayDraft[] {
  // Default Friday (index 4) as rest in Arabic, Weekend (5,6) in English
  return WEEKDAYS.map((wd) => ({
    dayIndex: wd.index,
    isRestDay: isAr ? wd.index === 4 : wd.index >= 5,
    workoutName: '',
    exercises: [],
  }));
}

export const CustomCourseModal: React.FC<CustomCourseModalProps> = ({
  link,
  existingAssignment,
  athleteBundle,
  onClose,
  onAssigned,
}) => {
  const {
    firebaseUser,
    profile,
    language,
    unit,
    t,
    allExercises,
    programs,
    workouts,
    coachAssignments,
    openExercisePreview,
    showToast,
  } = useApp();

  const isAr = language === 'ar';
  const unitText = unit === 'lb' ? t.common.lb : t.common.kg;

  // Iraqi / Arabic gym week starts on Saturday (index 5 -> 6 -> 0..4) while preserving canonical dayIndex (0=Mon..6=Sun)
  const orderedWeekdays = useMemo(() => {
    const order = isAr ? [5, 6, 0, 1, 2, 3, 4] : [0, 1, 2, 3, 4, 5, 6];
    return order.map((idx) => WEEKDAYS.find((w) => w.index === idx)!);
  }, [isAr]);

  const latestAthleteAssignment = useMemo(() => {
    if (existingAssignment) return existingAssignment;
    return (
      coachAssignments.find(
        (a) => a.linkId === link.id || (link.athleteUid && a.athleteUid === link.athleteUid)
      ) ?? null
    );
  }, [existingAssignment, coachAssignments, link.id, link.athleteUid]);

  const bundleCurrentProgram = useMemo(() => {
    if (!athleteBundle?.programs?.length) return null;
    return (
      athleteBundle.programs.find((p) => p.status === 'active') ||
      athleteBundle.programs.find((p) => p.status !== 'archived') ||
      null
    );
  }, [athleteBundle]);

  const editableCurrentSource = useMemo(() => {
    if (latestAthleteAssignment) {
      return {
        name: latestAthleteAssignment.programName,
        programData: latestAthleteAssignment.programData,
        workoutsPool: [
          ...(latestAthleteAssignment.workoutsData || []),
          ...(athleteBundle?.workouts || []),
        ],
        notes: latestAthleteAssignment.notes || '',
      };
    }
    if (bundleCurrentProgram) {
      return {
        name: bundleCurrentProgram.name,
        programData: bundleCurrentProgram,
        workoutsPool: athleteBundle?.workouts || [],
        notes: bundleCurrentProgram.originNote || '',
      };
    }
    return null;
  }, [latestAthleteAssignment, bundleCurrentProgram, athleteBundle]);

  const [sourceTab, setSourceTab] = useState<'custom' | 'curated' | 'my'>('custom');
  const [courseName, setCourseName] = useState('');
  const [durationWeeks, setDurationWeeks] = useState(6);
  const [goal, setGoal] = useState<TrainingGoal>('hypertrophy');
  const [level, setLevel] = useState<DifficultyLevel>(link.experienceLevel || 'intermediate');
  const [coachNotes, setCoachNotes] = useState('');

  // Custom 7-day builder state (indexed strictly by canonical weekday.index 0..6)
  const [selectedDayIdx, setSelectedDayIdx] = useState<number>(isAr ? 5 : 0);
  const [days, setDays] = useState<DayDraft[]>(() => buildBlankDays(isAr));
  const [pickerOpen, setPickerOpen] = useState(false);
  const [exSearch, setExSearch] = useState('');
  const [exMuscleFilter, setExMuscleFilter] = useState<MuscleGroup | 'all'>('all');
  const [copyTargetDayIdx, setCopyTargetDayIdx] = useState<number | ''>('');

  // Library / Saved programs state
  const [selectedTplId, setSelectedTplId] = useState(CURATED_PROGRAM_TEMPLATES[0].id);
  const [selectedMyProgId, setSelectedMyProgId] = useState(programs[0]?.id || '');

  const [submitting, setSubmitting] = useState(false);
  const [confirmUnassign, setConfirmUnassign] = useState(false);
  const [unassigning, setUnassigning] = useState(false);

  const activeDay = days[selectedDayIdx] ?? days[0];

  const filteredExercises = useMemo(() => {
    const q = exSearch.trim().toLowerCase();
    return allExercises
      .filter((ex) => {
        if (exMuscleFilter !== 'all' && !ex.primaryMuscles.includes(exMuscleFilter)) {
          return false;
        }
        if (q) {
          const hay = `${ex.nameEn} ${ex.nameAr}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .slice(0, 60);
  }, [allExercises, exSearch, exMuscleFilter]);

  const handleLoadFromCurrentCourse = () => {
    if (!editableCurrentSource) return;
    setSourceTab('custom');
    setCourseName(editableCurrentSource.name || '');
    setDurationWeeks(Math.max(1, Math.min(52, editableCurrentSource.programData.durationWeeks || 6)));
    setGoal(editableCurrentSource.programData.goal || 'hypertrophy');
    setLevel(editableCurrentSource.programData.level || 'intermediate');
    setCoachNotes(editableCurrentSource.notes || '');

    const workoutsMap = new Map(
      editableCurrentSource.workoutsPool.map((w) => [w.id, w])
    );

    const nextDays = WEEKDAYS.map((wd) => {
      const sched = editableCurrentSource.programData.scheduledDays.find(
        (s) => s.dayIndex === wd.index
      );
      const matchedWorkout = sched?.workoutId
        ? workoutsMap.get(sched.workoutId) ??
          (sched.workoutName
            ? editableCurrentSource.workoutsPool.find((w) => w.name === sched.workoutName)
            : undefined)
        : undefined;
      if (!sched || sched.isRestDay || !matchedWorkout) {
        return {
          dayIndex: wd.index,
          isRestDay: true,
          workoutName: '',
          exercises: [],
        };
      }
      return {
        dayIndex: wd.index,
        isRestDay: false,
        workoutName: matchedWorkout.name || sched.workoutName || '',
        exercises: matchedWorkout.exercises.map((ex) => ({
          ...ex,
          itemId: generateSafeId('wex'),
        })),
      };
    });
    setDays(nextDays);
    const firstTrain = orderedWeekdays.find((wd) => !nextDays[wd.index]?.isRestDay);
    if (firstTrain) setSelectedDayIdx(firstTrain.index);
    showToast(
      isAr ? 'تم تحميل الكورس الحالي للتعديل عليه بسهولة' : 'Loaded current course for editing',
      'info'
    );
  };

  const handleClearDays = () => {
    setDays(buildBlankDays(isAr));
    showToast(isAr ? 'تم تصفير جدول الأيام للبدء من جديد' : 'Cleared weekly schedule draft', 'info');
  };

  const handleUnassignCurrentCourse = async () => {
    setUnassigning(true);
    try {
      const activeAssigned = coachAssignments.filter(
        (a) =>
          a.status !== 'archived' &&
          (a.linkId === link.id || (link.athleteUid && a.athleteUid === link.athleteUid))
      );
      await Promise.allSettled(activeAssigned.map((a) => dismissCoachAssignment(a.id)));
      await updateCoachingLink(link.id, { assignedProgramName: '', assignedAssignmentId: '' });
      onAssigned(link, '');
      showToast(
        isAr ? 'تم إلغاء تعيين الكورس من ملف اللاعب' : 'Unassigned course from athlete profile',
        'success'
      );
      onClose();
    } catch (err) {
      showToast(formatAppError(err, language, t.common.errorGeneric), 'error');
    } finally {
      setUnassigning(false);
    }
  };

  const handlePrefillFromTemplate = (tplId: string) => {
    if (!tplId) return;
    const tpl = CURATED_PROGRAM_TEMPLATES.find((c) => c.id === tplId);
    if (!tpl) return;
    if (!courseName.trim()) {
      setCourseName(isAr ? tpl.nameAr : tpl.nameEn);
    }
    setDurationWeeks(tpl.durationWeeks);
    setGoal(tpl.goal);
    setLevel(tpl.level);

    const nextDays = WEEKDAYS.map((wd) => {
      const matched = tpl.workouts.find((w) => w.dayIndex === wd.index);
      if (!matched) {
        return {
          dayIndex: wd.index,
          isRestDay: true,
          workoutName: '',
          exercises: [],
        };
      }
      return {
        dayIndex: wd.index,
        isRestDay: false,
        workoutName: isAr ? matched.workoutNameAr : matched.workoutNameEn,
        exercises: matched.exercises.map((ex) => ({
          ...ex,
          itemId: generateSafeId('wex'),
          notes: localizeTemplateNote(ex.notes, language),
        })),
      };
    });
    setDays(nextDays);
    const firstTrain = orderedWeekdays.find((wd) => !nextDays[wd.index]?.isRestDay);
    if (firstTrain) setSelectedDayIdx(firstTrain.index);
  };

  const patchDay = (dayIdx: number, patch: Partial<DayDraft>) => {
    setDays((prev) => prev.map((d) => (d.dayIndex === dayIdx ? { ...d, ...patch } : d)));
  };

  const handleCopyDayTo = (targetIdx: number) => {
    if (targetIdx === selectedDayIdx) return;
    const source = days[selectedDayIdx];
    const targetWd = WEEKDAYS.find((w) => w.index === targetIdx);
    if (!source) return;
    setDays((prev) =>
      prev.map((d) =>
        d.dayIndex === targetIdx
          ? {
              ...d,
              isRestDay: source.isRestDay,
              workoutName: source.workoutName,
              exercises: source.exercises.map((ex) => ({
                ...ex,
                itemId: generateSafeId('wex'),
              })),
            }
          : d
      )
    );
    setCopyTargetDayIdx('');
    showToast(
      isAr
        ? `تم نسخ التمرين إلى يوم ${targetWd?.ar ?? ''}`
        : `Copied day to ${targetWd?.en ?? ''}`,
      'info'
    );
  };

  const handleAddExerciseToActiveDay = (exerciseId: string) => {
    const refEx = allExercises.find((e) => e.id === exerciseId);
    if (!refEx) return;
    const wd = WEEKDAYS.find((w) => w.index === selectedDayIdx);
    const newItem: WorkoutExerciseItem = {
      itemId: generateSafeId('wex'),
      exerciseId: refEx.id,
      exerciseNameEn: refEx.nameEn,
      exerciseNameAr: refEx.nameAr,
      sets: 3,
      warmupSets: 0,
      targetRepsMin: 8,
      targetRepsMax: 12,
      restSeconds: 90,
      technique: 'standard',
      notes: '',
    };
    setDays((prev) =>
      prev.map((d) =>
        d.dayIndex === selectedDayIdx
          ? {
              ...d,
              isRestDay: false,
              workoutName:
                d.workoutName ||
                (isAr ? `تمرين ${wd?.ar ?? ''}` : `${wd?.en ?? ''} Session`),
              exercises: [...d.exercises, newItem],
            }
          : d
      )
    );
  };

  const updateExerciseItem = (itemId: string, patch: Partial<WorkoutExerciseItem>) => {
    setDays((prev) =>
      prev.map((d) =>
        d.dayIndex === selectedDayIdx
          ? {
              ...d,
              exercises: d.exercises.map((ex) =>
                ex.itemId === itemId ? { ...ex, ...patch } : ex
              ),
            }
          : d
      )
    );
  };

  const moveExerciseItem = (idx: number, dir: -1 | 1) => {
    setDays((prev) =>
      prev.map((d) => {
        if (d.dayIndex !== selectedDayIdx) return d;
        const targetIdx = idx + dir;
        if (targetIdx < 0 || targetIdx >= d.exercises.length) return d;
        const copy = [...d.exercises];
        const [removed] = copy.splice(idx, 1);
        copy.splice(targetIdx, 0, removed);
        return { ...d, exercises: copy };
      })
    );
  };

  const removeExerciseItem = (itemId: string) => {
    setDays((prev) =>
      prev.map((d) =>
        d.dayIndex === selectedDayIdx
          ? { ...d, exercises: d.exercises.filter((ex) => ex.itemId !== itemId) }
          : d
      )
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    if (!link.athleteUid || link.status !== 'active') {
      showToast(
        isAr
          ? 'لا يمكن إرسال الكورس قبل أن يقبل المتدرب الدعوة ويربط حسابه الفعلي.'
          : 'Cannot send a course until the trainee accepts the invite and links their account.',
        'error'
      );
      return;
    }
    setSubmitting(true);
    try {
      const coachDisplayName = profile?.displayName || (isAr ? 'الكابتن' : 'Coach');
      const targetAthleteUid = link.athleteUid;

      if (sourceTab === 'custom') {
        const activeTrainingDays = days.filter((d) => !d.isRestDay && d.exercises.length > 0);
        if (activeTrainingDays.length === 0) {
          showToast(
            isAr
              ? 'أضف تمريناً واحداً على الأقل في أحد أيام الكورس قبل الإرسال.'
              : 'Add at least one training day with exercises before sending.',
            'error'
          );
          setSubmitting(false);
          return;
        }

        const workoutsData: Omit<WorkoutTemplate, 'userId' | 'createdAt' | 'updatedAt'>[] = [];
        const scheduledDays = WEEKDAYS.map((wd) => {
          const draft = days[wd.index];
          if (!draft || draft.isRestDay || draft.exercises.length === 0) {
            return {
              dayIndex: wd.index,
              label: wd.en,
              isRestDay: true,
              workoutId: '',
              workoutName: '',
            };
          }
          const wId = generateSafeId('cw');
          const wName =
            draft.workoutName.trim() || (isAr ? `تمرين ${wd.ar}` : `${wd.en} Workout`);
          workoutsData.push({
            id: wId,
            name: wName,
            description: coachNotes.trim(),
            exercises: draft.exercises.map((ex) => {
              const safeMin = Math.max(1, Math.min(200, Math.round(ex.targetRepsMin || 8)));
              const safeMax = Math.max(safeMin, Math.min(200, Math.round(ex.targetRepsMax || safeMin)));
              return {
                ...ex,
                itemId: generateSafeId('wex'),
                sets: Math.max(1, Math.min(30, Math.round(ex.sets || 3))),
                warmupSets: Math.max(0, Math.min(10, Math.round(ex.warmupSets || 0))),
                targetRepsMin: safeMin,
                targetRepsMax: safeMax,
                restSeconds: Math.max(15, Math.min(600, Math.round(ex.restSeconds || 90))),
              };
            }),
          });
          return {
            dayIndex: wd.index,
            label: wd.en,
            isRestDay: false,
            workoutId: wId,
            workoutName: wName,
          };
        });

        const finalName =
          courseName.trim() ||
          (isAr ? `كورس مخصص — ${link.athleteName}` : `Custom Course — ${link.athleteName}`);

        const freq = Math.max(1, Math.min(7, activeTrainingDays.length));
        const inferredSplit: SplitType =
          freq >= 5 ? 'push_pull_legs' : freq === 4 ? 'upper_lower' : 'custom';

        await sendCoachAssignment({
          id: generateSafeId('asgn'),
          coachId: firebaseUser.uid,
          coachName: coachDisplayName,
          athleteUid: targetAthleteUid,
          linkId: link.id,
          groupId: link.groupId || '',
          programName: finalName,
          programData: {
            id: generateSafeId('cp'),
            name: finalName,
            durationWeeks: Math.max(1, Math.min(52, Math.round(durationWeeks || 6))),
            goal,
            level,
            weeklyFrequency: freq,
            splitType: inferredSplit,
            status: 'active',
            scheduledDays,
            completedSessions: 0,
            startDate: getLocalDateKey(),
          },
          workoutsData,
          notes: coachNotes.trim(),
          status: 'assigned',
        });

        onAssigned(link, finalName);
        showToast(
          targetAthleteUid
            ? isAr
              ? `تم إرسال وتفعيل «${finalName}» لدى ${link.athleteName} مع إشعار فوري`
              : `Sent "${finalName}" to ${link.athleteName} with auto-activation`
            : isAr
              ? `تم حفظ «${finalName}» في ملف ${link.athleteName} وسيُفعل بمجرد ربط حسابه`
              : `Saved "${finalName}" to ${link.athleteName}'s profile`
        );
        onClose();
        return;
      }

      if (sourceTab === 'curated') {
        const tpl =
          CURATED_PROGRAM_TEMPLATES.find((c) => c.id === selectedTplId) ||
          CURATED_PROGRAM_TEMPLATES[0];
        const workoutsData: Omit<WorkoutTemplate, 'userId' | 'createdAt' | 'updatedAt'>[] = [];
        const scheduledDays = WEEKDAYS.map((wd) => ({
          dayIndex: wd.index,
          label: wd.en,
          isRestDay: true,
          workoutId: '',
          workoutName: '',
        }));
        for (const w of tpl.workouts) {
          const wId = generateSafeId('cw');
          const wName = isAr ? w.workoutNameAr : w.workoutNameEn;
          workoutsData.push({
            id: wId,
            name: wName,
            description: isAr ? w.descriptionAr : w.descriptionEn,
            exercises: w.exercises.map((ex) => ({
              ...ex,
              itemId: generateSafeId('wex'),
              notes: localizeTemplateNote(ex.notes, language),
            })),
          });
          if (scheduledDays[w.dayIndex]) {
            scheduledDays[w.dayIndex] = {
              dayIndex: w.dayIndex,
              label: WEEKDAYS[w.dayIndex].en,
              isRestDay: false,
              workoutId: wId,
              workoutName: wName,
            };
          }
        }
        const finalName = courseName.trim() || (isAr ? tpl.nameAr : tpl.nameEn);
        await sendCoachAssignment({
          id: generateSafeId('asgn'),
          coachId: firebaseUser.uid,
          coachName: coachDisplayName,
          athleteUid: targetAthleteUid,
          linkId: link.id,
          groupId: link.groupId || '',
          programName: finalName,
          programData: {
            id: generateSafeId('cp'),
            name: finalName,
            durationWeeks: tpl.durationWeeks,
            goal: tpl.goal,
            level: tpl.level,
            weeklyFrequency: tpl.weeklyFrequency,
            splitType: tpl.splitType,
            status: 'active',
            philosophy: tpl.philosophy,
            sourceTemplateId: tpl.id,
            originNote: isAr
              ? `${tpl.originCreatorAr} — ${tpl.apexAdaptationAr}`
              : `${tpl.originCreatorEn} — ${tpl.apexAdaptationEn}`,
            scheduledDays,
            completedSessions: 0,
            startDate: getLocalDateKey(),
            progressionApproach: isAr ? tpl.progressionApproachAr : tpl.progressionApproachEn,
            deloadGuidance: isAr ? tpl.deloadGuidanceAr : tpl.deloadGuidanceEn,
            intensityGuidance: isAr ? tpl.intensityGuidanceAr : tpl.intensityGuidanceEn,
          },
          workoutsData,
          notes: coachNotes.trim(),
          status: 'assigned',
        });

        onAssigned(link, finalName);
        showToast(
          isAr
            ? `تم إرسال وتفعيل «${finalName}» لدى ${link.athleteName}`
            : `Sent "${finalName}" to ${link.athleteName}`
        );
        onClose();
        return;
      }

      // sourceTab === 'my'
      const prog = programs.find((p) => p.id === selectedMyProgId) || programs[0];
      if (!prog) {
        showToast(t.programs.noPrograms, 'error');
        setSubmitting(false);
        return;
      }
      const linkedWorkoutIds = new Set(
        prog.scheduledDays.filter((d) => !d.isRestDay && d.workoutId).map((d) => d.workoutId!)
      );
      const workoutsData = workouts
        .filter((w) => linkedWorkoutIds.has(w.id))
        .map(({ userId: _u, createdAt: _c, updatedAt: _up, ...rest }) => rest);
      const finalName = courseName.trim() || prog.name;
      const { userId: _pu, createdAt: _pc, updatedAt: _pup, ...progRest } = prog;

      await sendCoachAssignment({
        id: generateSafeId('asgn'),
        coachId: firebaseUser.uid,
        coachName: coachDisplayName,
        athleteUid: targetAthleteUid,
        linkId: link.id,
        groupId: link.groupId || '',
        programName: finalName,
        programData: { ...progRest, name: finalName },
        workoutsData,
        notes: coachNotes.trim(),
        status: 'assigned',
      });

      onAssigned(link, finalName);
      showToast(
        isAr
          ? `تم إرسال وتفعيل «${finalName}» لدى ${link.athleteName}`
          : `Sent "${finalName}" to ${link.athleteName}`
      );
      onClose();
    } catch (err) {
      showToast(formatAppError(err, language, t.common.errorGeneric), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="w-full max-w-4xl bg-white dark:bg-[#17171A] border border-neutral-200/80 dark:border-white/[0.07] rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.03)] dark:shadow-none max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-neutral-200 dark:border-neutral-800 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-bold truncate">
              {t.apex.coachCustomCourseTitle}: {link.athleteName}
            </h3>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5 leading-relaxed">
              {link.athleteUid && link.status === 'active'
                ? t.apex.coachCustomCourseSubtitle
                : isAr
                  ? 'هذه البطاقة بانتظار قبول المتدرب للدعوة. يجب ارتباط حسابه أولاً ليتم استلام الكورس.'
                  : 'This invite is pending acceptance. The trainee must link their account before receiving a course.'}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {editableCurrentSource && (
              <button
                type="button"
                onClick={handleLoadFromCurrentCourse}
                className="min-h-[34px] px-3 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{isAr ? 'تعديل الكورس الحالي' : 'Edit Current Course'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer shrink-0"
              aria-label={t.common.close}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {(editableCurrentSource || link.assignedProgramName) && (
            <div className="p-3 rounded-xl bg-emerald-500/8 border border-emerald-500/25 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="min-w-0">
                <p className="font-semibold text-emerald-800 dark:text-emerald-200 truncate">
                  {isAr
                    ? `الكورس الحالي: ${editableCurrentSource?.name || link.assignedProgramName}`
                    : `Current course: ${editableCurrentSource?.name || link.assignedProgramName}`}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                {editableCurrentSource && (
                  <button
                    type="button"
                    onClick={handleLoadFromCurrentCourse}
                    className="min-h-[30px] px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold cursor-pointer"
                  >
                    {isAr ? 'تحميل للتعديل' : 'Load to Edit'}
                  </button>
                )}
                {confirmUnassign ? (
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      disabled={unassigning}
                      onClick={() => void handleUnassignCurrentCourse()}
                      className="min-h-[30px] px-2.5 rounded-lg bg-red-600 hover:bg-red-500 text-white font-semibold cursor-pointer"
                    >
                      {unassigning ? '...' : isAr ? 'تأكيد الإلغاء' : 'Confirm'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmUnassign(false)}
                      className="min-h-[30px] px-2 rounded-lg border border-neutral-300 dark:border-neutral-700 cursor-pointer"
                    >
                      {t.common.cancel}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmUnassign(true)}
                    className="min-h-[30px] px-2.5 rounded-lg border border-red-500/35 text-red-600 dark:text-red-400 hover:bg-red-500/10 font-medium cursor-pointer"
                  >
                    {isAr ? 'إلغاء التعيين' : 'Unassign'}
                  </button>
                )}
              </div>
            </div>
          )}
          {/* Source Switch */}
          <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-neutral-100 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800">
            <button
              type="button"
              onClick={() => setSourceTab('custom')}
              className={`min-h-[38px] px-2 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                sourceTab === 'custom'
                  ? 'bg-emerald-600 text-white'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100'
              }`}
            >
              {isAr ? 'تصميم كورس مخصص' : 'Custom Builder'}
            </button>
            <button
              type="button"
              onClick={() => setSourceTab('curated')}
              className={`min-h-[38px] px-2 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                sourceTab === 'curated'
                  ? 'bg-emerald-600 text-white'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100'
              }`}
            >
              {t.apex.programLibraryTab}
            </button>
            <button
              type="button"
              onClick={() => setSourceTab('my')}
              className={`min-h-[38px] px-2 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                sourceTab === 'my'
                  ? 'bg-emerald-600 text-white'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100'
              }`}
            >
              {t.apex.myProgramsTab}
            </button>
          </div>

          {/* Course Name */}
          <div className="space-y-1">
            <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400">
              {t.apex.coachCourseNameLabel}
            </label>
            <input
              type="text"
              value={courseName}
              onChange={(e) => setCourseName(e.target.value)}
              placeholder={
                isAr
                  ? `مثال: كورس تضخيم مخصص لـ ${link.athleteName}`
                  : `e.g., Custom Hypertrophy Plan for ${link.athleteName}`
              }
              className="w-full min-h-[42px] px-3.5 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-sm focus:outline-none focus:border-emerald-500"
            />
          </div>

          {sourceTab === 'custom' && (
            <div className="space-y-4">
              {/* Metadata & Prefill */}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                <select
                  value={goal}
                  onChange={(e) => setGoal(e.target.value as TrainingGoal)}
                  className="min-h-[42px] px-3 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-xs"
                >
                  {(Object.keys(GOAL_LABELS) as TrainingGoal[]).map((g) => (
                    <option key={g} value={g}>
                      {tLabel(GOAL_LABELS[g], language)}
                    </option>
                  ))}
                </select>
                <select
                  value={level}
                  onChange={(e) => setLevel(e.target.value as DifficultyLevel)}
                  className="min-h-[42px] px-3 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-xs"
                >
                  {(Object.keys(DIFFICULTY_LABELS) as DifficultyLevel[]).map((l) => (
                    <option key={l} value={l}>
                      {tLabel(DIFFICULTY_LABELS[l], language)}
                    </option>
                  ))}
                </select>
                <div className="flex items-center gap-2 min-h-[42px] px-3 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-xs">
                  <span className="text-neutral-500 shrink-0">
                    {isAr ? 'الأسابيع:' : 'Weeks:'}
                  </span>
                  <NumericInput
                    min={1}
                    max={52}
                    fallbackValue={6}
                    value={durationWeeks}
                    onChange={(val) => setDurationWeeks(val)}
                    showSteppers
                    stepperClassName="h-7 w-7 text-xs"
                    className="w-full min-h-[28px] bg-transparent font-mono font-bold tabular-nums text-center focus:outline-none"
                  />
                </div>
                <select
                  defaultValue=""
                  onChange={(e) => {
                    handlePrefillFromTemplate(e.target.value);
                    e.target.value = '';
                  }}
                  className="min-h-[42px] px-3 rounded-xl bg-emerald-500/8 border border-emerald-500/30 text-xs font-medium text-emerald-700 dark:text-emerald-300"
                >
                  <option value="">{t.apex.coachLoadFromTemplate}</option>
                  {CURATED_PROGRAM_TEMPLATES.map((tpl) => (
                    <option key={tpl.id} value={tpl.id}>
                      {isAr ? tpl.nameAr : tpl.nameEn}
                    </option>
                  ))}
                </select>
              </div>

              {/* 7-Day Schedule Strip (Saturday-first in Arabic while preserving canonical wd.index) */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {orderedWeekdays.map((wd) => {
                    const d = days[wd.index];
                    const isSel = selectedDayIdx === wd.index;
                    const activeExCount = d.isRestDay ? 0 : d.exercises.length;
                    return (
                      <button
                        key={wd.index}
                        type="button"
                        onClick={() => setSelectedDayIdx(wd.index)}
                        className={`min-h-[38px] px-3 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                          isSel
                            ? 'bg-emerald-600 border-emerald-500 text-white'
                            : activeExCount > 0
                              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                              : 'bg-neutral-50 dark:bg-[#0F0F11] border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400'
                        }`}
                      >
                        <span>{isAr ? wd.ar : wd.shortEn}</span>
                        {activeExCount > 0 && (
                          <span className="font-mono text-[10px] opacity-85 tabular-nums">
                            ({activeExCount})
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={handleClearDays}
                  className="min-h-[34px] px-2.5 rounded-lg border border-neutral-200 dark:border-neutral-800 text-[11px] font-medium text-neutral-500 hover:text-red-500 hover:border-red-500/40 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  {isAr ? 'تصفير الأيام' : 'Clear Days'}
                </button>
              </div>

              {/* Active Day Editor */}
              <div className="p-4 rounded-2xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold">
                      {isAr
                        ? WEEKDAYS.find((w) => w.index === selectedDayIdx)?.ar
                        : WEEKDAYS.find((w) => w.index === selectedDayIdx)?.en}
                    </span>
                    <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer px-2.5 py-1 rounded-lg bg-white dark:bg-[#17171A] border border-neutral-200 dark:border-neutral-800">
                      <input
                        type="checkbox"
                        checked={activeDay.isRestDay}
                        onChange={(e) =>
                          patchDay(selectedDayIdx, { isRestDay: e.target.checked })
                        }
                        className="accent-emerald-600"
                      />
                      <span>{t.programs.restDay}</span>
                    </label>
                    {!activeDay.isRestDay && activeDay.exercises.length > 0 && (
                      <div className="inline-flex items-center gap-1">
                        <Copy className="w-3.5 h-3.5 text-neutral-400" />
                        <select
                          value={copyTargetDayIdx}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val !== '') handleCopyDayTo(Number(val));
                          }}
                          className="min-h-[30px] px-2 rounded-lg bg-white dark:bg-[#17171A] border border-neutral-200 dark:border-neutral-800 text-[11px]"
                        >
                          <option value="">
                            {isAr ? 'نسخ إلى يوم...' : 'Copy day to...'}
                          </option>
                          {orderedWeekdays
                            .filter((w) => w.index !== selectedDayIdx)
                            .map((w) => (
                              <option key={w.index} value={w.index}>
                                {isAr ? w.ar : w.en}
                              </option>
                            ))}
                        </select>
                      </div>
                    )}
                  </div>

                  {!activeDay.isRestDay && (
                    <button
                      type="button"
                      onClick={() => setPickerOpen((o) => !o)}
                      className="min-h-[36px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      {t.apex.coachAddExerciseToDay}
                    </button>
                  )}
                </div>

                {!activeDay.isRestDay && (
                  <>
                    <input
                      type="text"
                      value={activeDay.workoutName}
                      onChange={(e) =>
                        patchDay(selectedDayIdx, { workoutName: e.target.value })
                      }
                      placeholder={t.apex.coachDayWorkoutPlaceholder}
                      className="w-full min-h-[40px] px-3 rounded-xl bg-white dark:bg-[#17171A] border border-neutral-200 dark:border-neutral-800 text-xs font-medium"
                    />

                    {/* Inline Exercise Search Picker */}
                    {pickerOpen && (
                      <div className="p-3 rounded-xl bg-white dark:bg-[#17171A] border border-emerald-500/40 space-y-2.5">
                        <div className="flex flex-col sm:flex-row gap-2">
                          <div className="relative flex-1">
                            <Search className="w-3.5 h-3.5 text-neutral-400 absolute start-3 top-1/2 -translate-y-1/2" />
                            <input
                              type="text"
                              autoFocus
                              value={exSearch}
                              onChange={(e) => setExSearch(e.target.value)}
                              placeholder={t.common.searchPlaceholder}
                              className="w-full min-h-[36px] ps-8 pe-3 rounded-lg bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-xs"
                            />
                          </div>
                          <select
                            value={exMuscleFilter}
                            onChange={(e) =>
                              setExMuscleFilter(e.target.value as MuscleGroup | 'all')
                            }
                            className="min-h-[36px] px-2.5 rounded-lg bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-xs"
                          >
                            <option value="all">{t.common.all}</option>
                            {(Object.keys(MUSCLE_LABELS) as MuscleGroup[]).map((m) => (
                              <option key={m} value={m}>
                                {tLabel(MUSCLE_LABELS[m], language)}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="max-h-60 overflow-y-auto divide-y divide-neutral-100 dark:divide-neutral-800/70">
                          {filteredExercises.length === 0 ? (
                            <div className="py-6 text-center space-y-2 text-xs text-neutral-500">
                              <p>{t.common.noResults}</p>
                              <button
                                type="button"
                                onClick={() => {
                                  setExSearch('');
                                  setExMuscleFilter('all');
                                }}
                                className="px-3 py-1 rounded-lg bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 font-semibold cursor-pointer"
                              >
                                {isAr ? 'مسح الفلاتر' : 'Reset Filters'}
                              </button>
                            </div>
                          ) : (
                            filteredExercises.map((ex) => {
                              const isAdded = activeDay.exercises.some(
                                (item) => item.exerciseId === ex.id
                              );
                              return (
                                <div
                                  key={ex.id}
                                  className="py-2 px-2 hover:bg-neutral-50 dark:hover:bg-[#0F0F11] flex items-center justify-between gap-2.5 text-xs"
                                >
                                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                    <ExerciseThumbnail
                                      exercise={ex}
                                      size="sm"
                                      onClick={() => openExercisePreview(ex.id)}
                                    />
                                    <button
                                      type="button"
                                      onClick={() => handleAddExerciseToActiveDay(ex.id)}
                                      className="min-w-0 flex-1 text-start cursor-pointer"
                                    >
                                      <p className="font-medium truncate">
                                        {isAr ? ex.nameAr : ex.nameEn}
                                      </p>
                                      <p className="text-[11px] text-neutral-500 truncate">
                                        {isAr ? ex.nameEn : ex.nameAr}
                                      </p>
                                    </button>
                                  </div>
                                  <div className="flex items-center gap-1 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => openExercisePreview(ex.id)}
                                      title={isAr ? 'تفاصيل التمرين' : 'Exercise details'}
                                      className="p-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-500 hover:text-emerald-500 cursor-pointer"
                                    >
                                      <Eye className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleAddExerciseToActiveDay(ex.id)}
                                      className="min-h-[30px] px-2.5 rounded-lg bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 font-semibold inline-flex items-center gap-1 cursor-pointer"
                                    >
                                      <Plus className="w-3 h-3" />
                                      {isAdded ? (isAr ? 'مضاف +' : 'Added +') : t.common.add}
                                    </button>
                                  </div>
                                </div>
                              );
                            })
                          )}
                        </div>
                        <div className="pt-2 border-t border-neutral-100 dark:border-neutral-800 flex items-center justify-between gap-2 text-[11px]">
                          <span className="text-neutral-500 tabular-nums">
                            {isAr
                              ? `تمت إضافة ${activeDay.exercises.length} تمرين لهذا اليوم`
                              : `${activeDay.exercises.length} exercises in this day`}
                          </span>
                          <button
                            type="button"
                            onClick={() => setPickerOpen(false)}
                            className="min-h-[30px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold cursor-pointer"
                          >
                            {isAr ? 'تم / إغلاق القائمة' : 'Done'}
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Ordered Exercise List for Active Day */}
                    {activeDay.exercises.length === 0 ? (
                      <div className="py-6 text-center border border-dashed border-neutral-200 dark:border-neutral-800 rounded-xl space-y-2">
                        <Dumbbell className="w-5 h-5 text-neutral-400 mx-auto" />
                        <p className="text-xs text-neutral-500">
                          {isAr
                            ? 'لا توجد تمارين في هذا اليوم بعد. اضغط «إضافة تمرين» لبناء الترتيب.'
                            : 'No exercises added to this day yet.'}
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {activeDay.exercises.map((item, idx) => (
                          <div
                            key={item.itemId}
                            className="p-3.5 rounded-xl bg-white dark:bg-[#17171A] border border-neutral-200 dark:border-neutral-800 space-y-2.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <span className="w-6 h-6 rounded-lg bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 font-mono text-xs font-bold flex items-center justify-center shrink-0 tabular-nums">
                                  {idx + 1}
                                </span>
                                <ExerciseThumbnail
                                  exerciseId={item.exerciseId}
                                  size="sm"
                                  onClick={() => openExercisePreview(item.exerciseId)}
                                />
                                <button
                                  type="button"
                                  onClick={() => openExercisePreview(item.exerciseId)}
                                  className="text-start text-xs sm:text-sm font-semibold truncate hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors cursor-pointer"
                                >
                                  {isAr ? item.exerciseNameAr : item.exerciseNameEn}
                                </button>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={() => moveExerciseItem(idx, -1)}
                                  className="p-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 disabled:opacity-30 cursor-pointer"
                                  aria-label={t.workouts.moveUp}
                                >
                                  <ArrowUp className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === activeDay.exercises.length - 1}
                                  onClick={() => moveExerciseItem(idx, 1)}
                                  className="p-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 disabled:opacity-30 cursor-pointer"
                                  aria-label={t.workouts.moveDown}
                                >
                                  <ArrowDown className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => removeExerciseItem(item.itemId)}
                                  className="p-1.5 rounded-lg text-neutral-400 hover:text-red-500 cursor-pointer"
                                  aria-label={t.common.delete}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 text-[11px]">
                              <div>
                                <span className="text-neutral-500 block mb-1">
                                  {t.workouts.targetSets}
                                </span>
                                <NumericInput
                                  min={1}
                                  max={25}
                                  fallbackValue={3}
                                  value={item.sets}
                                  onChange={(val) =>
                                    updateExerciseItem(item.itemId, { sets: val })
                                  }
                                  showSteppers
                                  stepperClassName="h-[34px] w-7"
                                  className="w-full min-h-[34px] px-1.5 rounded-lg bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 font-mono tabular-nums text-center"
                                />
                              </div>
                              <div>
                                <span className="text-neutral-500 block mb-1">
                                  {isAr ? 'أقل عدّات' : 'Min Reps'}
                                </span>
                                <NumericInput
                                  min={1}
                                  max={150}
                                  fallbackValue={8}
                                  value={item.targetRepsMin}
                                  onChange={(val) =>
                                    updateExerciseItem(item.itemId, { targetRepsMin: val })
                                  }
                                  className="w-full min-h-[34px] px-2 rounded-lg bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 font-mono tabular-nums text-center"
                                />
                              </div>
                              <div>
                                <span className="text-neutral-500 block mb-1">
                                  {isAr ? 'أعلى عدّات' : 'Max Reps'}
                                </span>
                                <NumericInput
                                  min={1}
                                  max={150}
                                  fallbackValue={12}
                                  value={item.targetRepsMax}
                                  onChange={(val) =>
                                    updateExerciseItem(item.itemId, { targetRepsMax: val })
                                  }
                                  className="w-full min-h-[34px] px-2 rounded-lg bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 font-mono tabular-nums text-center"
                                />
                              </div>
                              <div>
                                <span className="text-neutral-500 block mb-1">
                                  {t.apex.targetWeight} ({unitText})
                                </span>
                                <NumericInput
                                  allowDecimal
                                  allowEmpty
                                  min={0}
                                  max={1000}
                                  placeholder="—"
                                  value={
                                    item.targetWeightKg !== undefined && item.targetWeightKg > 0
                                      ? toDisplayWeight(item.targetWeightKg, unit)
                                      : ''
                                  }
                                  onChange={(val) =>
                                    updateExerciseItem(item.itemId, {
                                      targetWeightKg: val > 0 ? toStorageKg(val, unit) : undefined,
                                    })
                                  }
                                  onOptionalChange={(val) =>
                                    updateExerciseItem(item.itemId, {
                                      targetWeightKg:
                                        val !== undefined && val > 0
                                          ? toStorageKg(val, unit)
                                          : undefined,
                                    })
                                  }
                                  className="w-full min-h-[34px] px-2 rounded-lg bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 font-mono tabular-nums text-center"
                                />
                              </div>
                              <div>
                                <span className="text-neutral-500 block mb-1">
                                  {t.workouts.restSeconds}
                                </span>
                                <NumericInput
                                  min={15}
                                  max={600}
                                  step={15}
                                  fallbackValue={90}
                                  value={item.restSeconds}
                                  onChange={(val) =>
                                    updateExerciseItem(item.itemId, { restSeconds: val })
                                  }
                                  showSteppers
                                  stepperClassName="h-[34px] w-7"
                                  className="w-full min-h-[34px] px-1.5 rounded-lg bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 font-mono tabular-nums text-center"
                                />
                              </div>
                              <div>
                                <span className="text-neutral-500 block mb-1">
                                  {t.apex.techniqueLabel}
                                </span>
                                <select
                                  value={item.technique ?? 'standard'}
                                  onChange={(e) =>
                                    updateExerciseItem(item.itemId, {
                                      technique: e.target.value as SetTechnique,
                                    })
                                  }
                                  className="w-full min-h-[34px] px-2 rounded-lg bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-[11px]"
                                >
                                  <option value="standard">{t.apex.techStandard}</option>
                                  <option value="superset">{t.apex.techSuperset}</option>
                                  <option value="circuit">{t.apex.techCircuit}</option>
                                  <option value="drop_set">{t.apex.techDropSet}</option>
                                </select>
                              </div>
                            </div>

                            <input
                              type="text"
                              value={item.notes}
                              onChange={(e) =>
                                updateExerciseItem(item.itemId, { notes: e.target.value })
                              }
                              placeholder={t.workouts.exerciseNotes}
                              className="w-full min-h-[32px] px-2.5 rounded-lg bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-[11px]"
                            />
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          )}

          {sourceTab === 'curated' && (
            <div className="space-y-2.5">
              <select
                value={selectedTplId}
                onChange={(e) => setSelectedTplId(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-xs"
              >
                {CURATED_PROGRAM_TEMPLATES.map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>
                    {isAr ? tpl.nameAr : tpl.nameEn}
                  </option>
                ))}
              </select>
              {(() => {
                const tpl = CURATED_PROGRAM_TEMPLATES.find((c) => c.id === selectedTplId);
                if (!tpl) return null;
                return (
                  <div className="p-3.5 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 space-y-1.5 text-xs">
                    <p className="font-semibold">
                      {isAr ? tpl.nameAr : tpl.nameEn} · {tpl.weeklyFrequency}{' '}
                      {isAr ? 'أيام/أسبوع' : 'days/wk'} ·{' '}
                      {tLabel(SPLIT_LABELS[tpl.splitType], language)}
                    </p>
                    <p className="text-neutral-500 leading-relaxed">
                      {isAr ? tpl.summaryAr : tpl.summaryEn}
                    </p>
                  </div>
                );
              })()}
            </div>
          )}

          {sourceTab === 'my' && (
            <select
              value={selectedMyProgId}
              onChange={(e) => setSelectedMyProgId(e.target.value)}
              className="w-full min-h-[42px] px-3 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-xs"
            >
              {programs.length === 0 ? (
                <option value="">{t.programs.noPrograms}</option>
              ) : (
                programs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))
              )}
            </select>
          )}

          {/* Coach Instructions / Notification Message */}
          <div className="space-y-1">
            <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400">
              {isAr
                ? 'رسالة وتوجيهات الكابتن للاعب (تظهر مع التنبيه الفوري)'
                : 'Coach Instructions (shown with instant notification)'}
            </label>
            <textarea
              rows={2}
              value={coachNotes}
              onChange={(e) => setCoachNotes(e.target.value)}
              placeholder={
                isAr
                  ? 'مثال: ركّز على النزول البطيء في البنش واسترح 3 دقائق بين الجولات الثقيلة.'
                  : 'e.g., Control eccentric tempo and take full rest between heavy sets.'
              }
              className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-xs"
            />
          </div>

          <button
            type="submit"
            disabled={submitting || (sourceTab === 'my' && programs.length === 0)}
            className="w-full min-h-[46px] rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" />
            {submitting ? t.common.loading : t.apex.coachSendCourseToAthlete}
          </button>
        </form>
      </div>
    </div>
  );
};
