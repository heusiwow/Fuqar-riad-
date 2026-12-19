import React, { useEffect, useMemo, useState } from 'react';
import Body, { type ExtendedBodyPart, type Slug } from 'react-muscle-highlighter';
import { MUSCLE_LABELS, tLabel } from '../../i18n/translations';
import { Language, MovementPattern, MuscleGroup } from '../../types/ironlog';
import { ANATOMY_MUSCLES, explainMuscleRole } from '../../data/anatomyMuscles';

interface MuscleDiagramProps {
  primaryMuscles: MuscleGroup[];
  secondaryMuscles: MuscleGroup[];
  stabilizerMuscles?: MuscleGroup[];
  movementPattern?: MovementPattern;
  language: Language;
  compact?: boolean;
  showInspector?: boolean;
  activeMuscle?: MuscleGroup | null;
  onHoverMuscle?: (muscle: MuscleGroup | null) => void;
}

type ViewMode = 'both' | 'front' | 'back';
type MuscleRole = 'primary' | 'secondary' | 'stabilizer' | 'neutral';

const MUSCLE_TO_SLUGS: Record<MuscleGroup, Slug[]> = {
  chest: ['chest'],
  shoulders: ['deltoids'],
  biceps: ['biceps'],
  triceps: ['triceps'],
  forearms: ['forearm'],
  abdominals: ['abs', 'obliques'],
  back: ['upper-back', 'lower-back', 'trapezius'],
  glutes: ['gluteal'],
  quadriceps: ['quadriceps'],
  hamstrings: ['hamstring'],
  calves: ['calves', 'tibialis'],
};

const SLUG_TO_MUSCLE: Partial<Record<Slug, MuscleGroup>> = {
  chest: 'chest',
  deltoids: 'shoulders',
  biceps: 'biceps',
  triceps: 'triceps',
  forearm: 'forearms',
  abs: 'abdominals',
  obliques: 'abdominals',
  'upper-back': 'back',
  'lower-back': 'back',
  trapezius: 'back',
  gluteal: 'glutes',
  quadriceps: 'quadriceps',
  hamstring: 'hamstrings',
  calves: 'calves',
  tibialis: 'calves',
};

function useIsDarkTheme(): boolean {
  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof document === 'undefined') return true;
    return document.documentElement.classList.contains('dark');
  });

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    const sync = () => setIsDark(root.classList.contains('dark'));
    sync();

    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  return isDark;
}

interface Palette {
  defaultFill: string;
  border: string;
  headFill: string;
  hairFill: string;
  minorFill: string;
  primary: string;
  primaryFocus: string;
  primaryStroke: string;
  secondary: string;
  secondaryFocus: string;
  secondaryStroke: string;
  stabilizer: string;
  stabilizerFocus: string;
  stabilizerStroke: string;
  neutralFocus: string;
  neutralStroke: string;
}

const DARK_PALETTE: Palette = {
  defaultFill: '#2B323E',
  border: '#3C4452',
  headFill: '#37404E',
  hairFill: '#1B2028',
  minorFill: '#242A35',
  primary: '#10B981',
  primaryFocus: '#34D399',
  primaryStroke: '#A7F3D0',
  secondary: '#F59E0B',
  secondaryFocus: '#FBBF24',
  secondaryStroke: '#FDE68A',
  stabilizer: '#38BDF8',
  stabilizerFocus: '#7DD3FC',
  stabilizerStroke: '#E0F2FE',
  neutralFocus: '#475569',
  neutralStroke: '#94A3B8',
};

const LIGHT_PALETTE: Palette = {
  defaultFill: '#CFD6E0',
  border: '#B8C2D0',
  headFill: '#C2CAD6',
  hairFill: '#64748B',
  minorFill: '#DCE2EA',
  primary: '#059669',
  primaryFocus: '#10B981',
  primaryStroke: '#065F46',
  secondary: '#D97706',
  secondaryFocus: '#F59E0B',
  secondaryStroke: '#92400E',
  stabilizer: '#0284C7',
  stabilizerFocus: '#0EA5E9',
  stabilizerStroke: '#075985',
  neutralFocus: '#94A3B8',
  neutralStroke: '#475569',
};

export const MuscleDiagram: React.FC<MuscleDiagramProps> = ({
  primaryMuscles,
  secondaryMuscles,
  stabilizerMuscles = [],
  movementPattern,
  language,
  compact = false,
  showInspector = true,
  activeMuscle = null,
  onHoverMuscle,
}) => {
  const isDark = useIsDarkTheme();
  const palette = isDark ? DARK_PALETTE : LIGHT_PALETTE;

  const [internalHovered, setInternalHovered] = useState<MuscleGroup | null>(null);
  const [selectedMuscle, setSelectedMuscle] = useState<MuscleGroup | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>('both');

  const focused = activeMuscle ?? internalHovered ?? selectedMuscle;

  const handleHover = (m: MuscleGroup | null) => {
    setInternalHovered(m);
    onHoverMuscle?.(m);
  };

  const handleSelect = (m: MuscleGroup) => {
    const next = selectedMuscle === m ? null : m;
    setSelectedMuscle(next);
    onHoverMuscle?.(next);
  };

  const getRole = (muscle: MuscleGroup): MuscleRole => {
    if (primaryMuscles.includes(muscle)) return 'primary';
    if (secondaryMuscles.includes(muscle)) return 'secondary';
    if (stabilizerMuscles.includes(muscle)) return 'stabilizer';
    return 'neutral';
  };

  const bodyData = useMemo<ExtendedBodyPart[]>(() => {
    const slugMap = new Map<Slug, ExtendedBodyPart>();

    // Subtle styling for non-interactive structural anatomy so figure looks polished
    slugMap.set('head', { slug: 'head', color: palette.headFill });
    slugMap.set('hair', { slug: 'hair', color: palette.hairFill });
    slugMap.set('neck', { slug: 'neck', color: palette.minorFill });
    slugMap.set('knees', { slug: 'knees', color: palette.minorFill });
    slugMap.set('ankles', { slug: 'ankles', color: palette.minorFill });
    slugMap.set('feet', { slug: 'feet', color: palette.minorFill });
    slugMap.set('hands', { slug: 'hands', color: palette.minorFill });
    slugMap.set('adductors', { slug: 'adductors', color: palette.defaultFill });

    const applyMuscle = (muscle: MuscleGroup, role: MuscleRole) => {
      const isFocused = focused === muscle;
      for (const slug of MUSCLE_TO_SLUGS[muscle]) {
        if (role === 'primary') {
          slugMap.set(slug, {
            slug,
            styles: {
              fill: isFocused ? palette.primaryFocus : palette.primary,
              stroke: isFocused ? palette.primaryStroke : 'none',
              strokeWidth: isFocused ? 5 : 0,
            },
          });
        } else if (role === 'secondary') {
          slugMap.set(slug, {
            slug,
            styles: {
              fill: isFocused ? palette.secondaryFocus : palette.secondary,
              stroke: isFocused ? palette.secondaryStroke : 'none',
              strokeWidth: isFocused ? 5 : 0,
            },
          });
        } else if (role === 'stabilizer') {
          slugMap.set(slug, {
            slug,
            styles: {
              fill: isFocused ? palette.stabilizerFocus : palette.stabilizer,
              stroke: isFocused ? palette.stabilizerStroke : 'none',
              strokeWidth: isFocused ? 5 : 0,
            },
          });
        } else if (isFocused) {
          slugMap.set(slug, {
            slug,
            styles: {
              fill: palette.neutralFocus,
              stroke: palette.neutralStroke,
              strokeWidth: 4,
            },
          });
        }
      }
    };

    // Apply lowest priority first so primary always wins over secondary/stabilizer
    stabilizerMuscles.forEach((m) => applyMuscle(m, 'stabilizer'));
    secondaryMuscles.forEach((m) => applyMuscle(m, 'secondary'));
    primaryMuscles.forEach((m) => applyMuscle(m, 'primary'));

    if (focused && getRole(focused) === 'neutral') {
      applyMuscle(focused, 'neutral');
    }

    return Array.from(slugMap.values());
  }, [primaryMuscles, secondaryMuscles, stabilizerMuscles, focused, palette]);

  const handleSvgMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as Element | null;
    const rawId = target?.getAttribute('id') as Slug | null;
    const mapped = rawId ? SLUG_TO_MUSCLE[rawId] ?? null : null;
    if (mapped !== internalHovered) {
      handleHover(mapped);
    }
  };

  const handleBodyPartPress = (part: ExtendedBodyPart) => {
    const mapped = part.slug ? SLUG_TO_MUSCLE[part.slug] : undefined;
    if (mapped) handleSelect(mapped);
  };

  const frontTitle = language === 'ar' ? 'الأمام' : 'Front';
  const backTitle = language === 'ar' ? 'الخلف' : 'Back';
  const primaryLabel = language === 'ar' ? 'أساسية' : 'Primary';
  const secondaryLabel = language === 'ar' ? 'مساعدة' : 'Assisting';
  const stabilizerLabel = language === 'ar' ? 'مثبّتة' : 'Stabilizer';

  const heightClass =
    viewMode === 'both'
      ? compact
        ? 'h-56 sm:h-64'
        : 'h-72 sm:h-[340px]'
      : compact
        ? 'h-64 sm:h-72'
        : 'h-[340px] sm:h-[400px]';

  const inspectorMuscle = focused ?? primaryMuscles[0] ?? null;
  const inspectorRole = inspectorMuscle ? getRole(inspectorMuscle) : 'neutral';
  const inspectorInfo = inspectorMuscle ? ANATOMY_MUSCLES[inspectorMuscle] : null;

  const renderFigure = (side: 'front' | 'back', label: string) => (
    <div className="flex flex-col items-center w-full rounded-xl border border-neutral-200 dark:border-white/[0.07] bg-neutral-50/90 dark:bg-[#111317] px-2 pt-2.5 pb-2">
      <span className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400 mb-1">
        {label}
      </span>
      <div
        className={`${heightClass} aspect-[1/2] max-w-full flex items-center justify-center [&_svg]:w-full [&_svg]:h-full [&_svg]:block [&_path]:transition-colors [&_path]:duration-150`}
        onMouseMove={handleSvgMouseMove}
        onMouseLeave={() => handleHover(null)}
        role="img"
        aria-label={label}
      >
        <Body
          data={bodyData}
          side={side}
          gender="male"
          scale={1}
          border={palette.border}
          defaultFill={palette.defaultFill}
          onBodyPartPress={handleBodyPartPress}
        />
      </div>
    </div>
  );

  return (
    <div className="relative flex flex-col gap-3">
      {/* Header & View Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
            {language === 'ar' ? 'الخريطة العضلية' : 'Muscle Atlas'}
          </span>
          {focused && (
            <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 truncate">
              · {tLabel(MUSCLE_LABELS[focused], language)}
            </span>
          )}
        </div>
        <div
          className="inline-flex rounded-lg border border-neutral-200 dark:border-neutral-800 bg-neutral-100/80 dark:bg-[#0F0F11] p-0.5 text-[11px] font-medium"
          role="group"
          aria-label={language === 'ar' ? 'عرض التشريح' : 'Anatomy view'}
        >
          {(
            [
              { id: 'both', en: 'Front & Back', ar: 'أمام + خلف' },
              { id: 'front', en: 'Front', ar: 'الأمام' },
              { id: 'back', en: 'Back', ar: 'الخلف' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setViewMode(item.id)}
              className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                viewMode === item.id
                  ? 'bg-white dark:bg-[#202024] text-neutral-900 dark:text-neutral-100 shadow-xs'
                  : 'text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200'
              }`}
            >
              {language === 'ar' ? item.ar : item.en}
            </button>
          ))}
        </div>
      </div>

      {/* Clean Vector Muscle Figures */}
      <div
        className={`grid ${
          viewMode === 'both' ? 'grid-cols-2' : 'grid-cols-1'
        } ${compact ? 'gap-2' : 'gap-3'} items-stretch justify-items-center`}
      >
        {(viewMode === 'both' || viewMode === 'front') && renderFigure('front', frontTitle)}
        {(viewMode === 'both' || viewMode === 'back') && renderFigure('back', backTitle)}
      </div>

      {/* 3-Role Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-neutral-200 dark:border-neutral-800 text-xs">
        <div className="flex flex-wrap items-center gap-3.5">
          <span className="inline-flex items-center gap-1.5 text-neutral-700 dark:text-neutral-300">
            <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600 dark:bg-emerald-500 inline-block" />
            {primaryLabel}
          </span>
          <span className="inline-flex items-center gap-1.5 text-neutral-700 dark:text-neutral-300">
            <span className="w-2.5 h-2.5 rounded-xs bg-amber-600 dark:bg-amber-500 inline-block" />
            {secondaryLabel}
          </span>
          {stabilizerMuscles.length > 0 && (
            <span className="inline-flex items-center gap-1.5 text-neutral-700 dark:text-neutral-300">
              <span className="w-2.5 h-2.5 rounded-xs bg-sky-600 dark:bg-sky-400 inline-block" />
              {stabilizerLabel}
            </span>
          )}
        </div>
        <span className="text-[11px] text-neutral-400 dark:text-neutral-500">
          {language === 'ar' ? 'اضغط أو مرّر على العضلة' : 'Tap or hover muscle'}
        </span>
      </div>

      {/* Interactive Muscle Anatomy Inspector Card */}
      {showInspector && !compact && inspectorInfo && inspectorMuscle && (
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0F0F11] p-3.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-bold text-neutral-900 dark:text-neutral-100">
                {tLabel(MUSCLE_LABELS[inspectorMuscle], language)}{' '}
                <span className="text-neutral-400 font-normal">
                  ({language === 'ar' ? inspectorInfo.anatomicalAr : inspectorInfo.anatomicalEn})
                </span>
              </div>
              <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
                {language === 'ar' ? inspectorInfo.locationAr : inspectorInfo.locationEn}
              </div>
            </div>
            <span
              className={`text-[11px] font-semibold ${
                inspectorRole === 'primary'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : inspectorRole === 'secondary'
                    ? 'text-amber-600 dark:text-amber-400'
                    : inspectorRole === 'stabilizer'
                      ? 'text-sky-600 dark:text-sky-400'
                      : 'text-neutral-500 dark:text-neutral-400'
              }`}
            >
              {inspectorRole === 'primary'
                ? primaryLabel
                : inspectorRole === 'secondary'
                  ? secondaryLabel
                  : inspectorRole === 'stabilizer'
                    ? stabilizerLabel
                    : language === 'ar'
                      ? 'تشريح عام'
                      : 'Reference'}
            </span>
          </div>
          <p className="text-xs text-neutral-600 dark:text-neutral-300 leading-relaxed">
            <span className="font-semibold text-neutral-800 dark:text-neutral-200">
              {language === 'ar' ? 'الوظيفة الحيوية: ' : 'Joint Action: '}
            </span>
            {language === 'ar' ? inspectorInfo.functionAr : inspectorInfo.functionEn}
          </p>
          <p className="text-xs text-emerald-700 dark:text-emerald-400 leading-relaxed">
            {explainMuscleRole(inspectorMuscle, inspectorRole, movementPattern ?? 'bench_press', language)}
          </p>
        </div>
      )}
    </div>
  );
};
