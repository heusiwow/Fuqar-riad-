import React from 'react';

interface BrandMarkProps {
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_MAP: Record<NonNullable<BrandMarkProps['size']>, string> = {
  xs: 'w-6 h-6',
  sm: 'w-8 h-8',
  md: 'w-9 h-9',
  lg: 'w-12 h-12',
  xl: 'w-16 h-16',
};

export const BrandMark: React.FC<BrandMarkProps> = ({ size = 'md', className = '' }) => {
  const gradId = React.useId();

  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`${SIZE_MAP[size]} shrink-0 ${className}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`${gradId}-gold`} x1="8" y1="6" x2="40" y2="42" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#EAD7A4" />
          <stop offset="50%" stopColor="#CFAF69" />
          <stop offset="100%" stopColor="#9C7A38" />
        </linearGradient>
      </defs>

      {/* Left architectural chamfered pillar */}
      <path
        d="M11 12.5L17 7.5V22.5L11 27.5V12.5Z"
        fill={`url(#${gradId}-gold)`}
      />

      {/* Main diagonal swept top stroke & inner spine (Chamfered Monogram F) */}
      <path
        d="M11 31.2L37.5 8.5L37.5 16.5L17 34V40.5L11 35.5V31.2Z"
        className="fill-[#1E1C19] dark:fill-[#F6F1E7]"
      />

      {/* Lower right chamfered arm & pedestal */}
      <path
        d="M21 25.5L35 25.5L30.5 31.5H27V36.8L21 41.5V25.5Z"
        fill={`url(#${gradId}-gold)`}
      />
    </svg>
  );
};

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
  subtitle?: string;
  showWordmark?: boolean;
  className?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  size = 'md',
  subtitle,
  showWordmark = true,
  className = '',
}) => {
  const textSize =
    size === 'sm' ? 'text-[17px]' : size === 'lg' ? 'text-2xl' : 'text-lg';

  return (
    <div className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <BrandMark size={size === 'lg' ? 'lg' : size === 'sm' ? 'sm' : 'md'} />
      {showWordmark && (
        <div className="flex flex-col leading-none">
          <span
            dir="ltr"
            className={`font-display font-bold ${textSize} tracking-[0.22em] text-neutral-900 dark:text-[#F6F1E7]`}
          >
            FORM
          </span>
          {subtitle && (
            <span className="text-[10px] font-medium text-[#9A7434] dark:text-[#CFAF69] mt-1 truncate">
              {subtitle}
            </span>
          )}
        </div>
      )}
    </div>
  );
};
