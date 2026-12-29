import { useState } from 'react';
import { Compass } from 'lucide-react';
import type { CoverTheme } from '../../shared/types.ts';
import { getCoverGradient, getCoverImage } from '../lib/images.ts';

interface DestinationImageProps {
  src?: string;
  theme?: CoverTheme;
  alt: string;
  className?: string;
}

export function DestinationImage({
  src,
  theme = 'goa',
  alt,
  className = 'w-full h-full object-cover',
}: DestinationImageProps) {
  const [failed, setFailed] = useState(false);
  const resolvedSrc = src ?? getCoverImage(theme);

  if (failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br ${getCoverGradient(theme)} text-white/90 ${className}`}
        role="img"
        aria-label={alt}
      >
        <Compass className="w-8 h-8 mb-2 opacity-80" />
        <span className="text-xs font-medium px-3 text-center truncate max-w-full">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
