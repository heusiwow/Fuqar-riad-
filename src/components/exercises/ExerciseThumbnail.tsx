import React, { useMemo, useState } from 'react';
import { Dumbbell } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { getExerciseQuickGuide } from '../../data/exerciseGuides';
import { getExerciseVideoAsset } from '../../data/exerciseVideos';
import { Exercise } from '../../types/ironlog';

export type ThumbnailSize = 'xs' | 'sm' | 'md' | 'lg';

interface ExerciseThumbnailProps {
  exercise?: Exercise | null;
  exerciseId?: string;
  size?: ThumbnailSize;
  showVideoBadge?: boolean;
  onClick?: (e: React.MouseEvent) => void;
  className?: string;
}

const SIZE_CLASSES: Record<ThumbnailSize, string> = {
  xs: 'w-9 h-8 rounded-lg',
  sm: 'w-12 h-10 rounded-xl',
  md: 'w-14 h-12 rounded-xl',
  lg: 'w-20 h-16 rounded-xl',
};

const ICON_CLASSES: Record<ThumbnailSize, string> = {
  xs: 'w-3.5 h-3.5',
  sm: 'w-4 h-4',
  md: 'w-5 h-5',
  lg: 'w-6 h-6',
};

export const ExerciseThumbnail: React.FC<ExerciseThumbnailProps> = ({
  exercise,
  exerciseId,
  size = 'sm',
  showVideoBadge = false,
  onClick,
  className = '',
}) => {
  const { allExercises, language } = useApp();
  const [imgError, setImgError] = useState(false);

  const resolvedExercise = useMemo(() => {
    if (exercise) return exercise;
    if (!exerciseId) return null;
    return allExercises.find((e) => e.id === exerciseId) ?? null;
  }, [exercise, exerciseId, allExercises]);

  const quickGuide = useMemo(
    () => (resolvedExercise ? getExerciseQuickGuide(resolvedExercise) : null),
    [resolvedExercise]
  );

  const hasVideo = useMemo(
    () => (showVideoBadge && resolvedExercise ? Boolean(getExerciseVideoAsset(resolvedExercise.id, 'general')) : false),
    [showVideoBadge, resolvedExercise]
  );

  const label = resolvedExercise
    ? language === 'ar'
      ? resolvedExercise.nameAr
      : resolvedExercise.nameEn
    : language === 'ar'
      ? 'تمرين'
      : 'Exercise';

  const imgSrc = !imgError ? quickGuide?.stepImage : undefined;

  const content = (
    <>
      {imgSrc ? (
        <img
          src={imgSrc}
          alt={label}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className={`w-full h-full object-cover ${
            onClick ? 'transition-transform duration-300 group-hover/thumb:scale-105' : ''
          }`}
        />
      ) : (
        <Dumbbell className={`${ICON_CLASSES[size]} text-emerald-500/80`} />
      )}
      {hasVideo && (
        <span className="absolute bottom-1 end-1 px-1 py-0.5 rounded bg-emerald-600/95 text-white text-[9px] font-mono font-bold leading-none">
          MP4
        </span>
      )}
    </>
  );

  const baseClass = `relative overflow-hidden shrink-0 border border-neutral-200 dark:border-neutral-800 bg-neutral-900/90 dark:bg-[#111317] flex items-center justify-center ${SIZE_CLASSES[size]} ${className}`;

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={
          language === 'ar' ? `عرض تفاصيل ${label}` : `View ${label} details`
        }
        title={language === 'ar' ? `عرض تفاصيل: ${label}` : `View details: ${label}`}
        className={`${baseClass} group/thumb hover:border-emerald-500/70 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 transition-colors cursor-pointer`}
      >
        {content}
      </button>
    );
  }

  return <div className={baseClass}>{content}</div>;
};
