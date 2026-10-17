import { useState, useEffect, useCallback } from 'react';
import { ChevronLeft, ChevronRight, Package } from 'lucide-react';
import { ZoomImage } from './ZoomImage';

interface ImageCarouselProps {
  images: string[];
  alt: string;
  className?: string;
  imgClassName?: string;
  iconClassName?: string;
  showThumbnails?: boolean;
  compact?: boolean;
}

export function ImageCarousel({
  images,
  alt,
  className = '',
  imgClassName = '',
  iconClassName = 'h-12 w-12 text-surface-300',
  showThumbnails = false,
  compact = false,
}: ImageCarouselProps) {
  const [index, setIndex] = useState(0);
  const [failed, setFailed] = useState<Set<number>>(new Set());

  useEffect(() => { setIndex(0); setFailed(new Set()); }, [images]);

  const validImages = images.filter((_, i) => !failed.has(i));

  const next = useCallback(() => {
    setIndex((prev) => (prev + 1) % Math.max(validImages.length, 1));
  }, [validImages.length]);

  const prev = useCallback(() => {
    setIndex((prev) => (prev - 1 + validImages.length) % Math.max(validImages.length, 1));
  }, [validImages.length]);

  if (validImages.length === 0) {
    return (
      <div className={`flex h-full w-full items-center justify-center bg-white border border-surface-200 ${className}`}>
        <Package className={iconClassName} />
      </div>
    );
  }

  const current = validImages[index] ?? validImages[0];

  return (
    <div className={`relative h-full w-full ${className}`}>
      {compact ? (
        <img
          src={current}
          alt={alt}
          className={`bg-white border border-surface-200 ${imgClassName}`}
          referrerPolicy="no-referrer"
          onError={() => setFailed((prev) => new Set(prev).add(images.indexOf(current)))}
        />
      ) : (
        <ZoomImage src={current} alt={alt} className={`absolute inset-0 h-full w-full ${imgClassName}`} />
      )}

      {validImages.length > 1 && (
        <>
          <button
            onClick={(e) => { e.stopPropagation(); prev(); }}
            className="absolute left-1 top-1/2 -translate-y-1/2 rounded-full bg-black/40 p-1 text-white opacity-0 transition-opacity hover:bg-black/60 group-hover:opacity-100"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            onClick={(e) => { e.stopPropagation(); next(); }}
            className="absolute right-1 top-1/2 -translate-y-1/2 rounded-full bg-black/40 p-1 text-white opacity-0 transition-opacity hover:bg-black/60 group-hover:opacity-100"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <div className="absolute bottom-1 left-1/2 -translate-x-1/2 rounded-full bg-black/50 px-2 py-0.5 text-[10px] font-medium text-white">
            {index + 1} / {validImages.length}
          </div>
        </>
      )}

      {showThumbnails && validImages.length > 1 && (
        <div className="mt-2 flex gap-1.5 overflow-x-auto">
          {validImages.map((img, i) => (
            <button
              key={i}
              onClick={(e) => { e.stopPropagation(); setIndex(i); }}
              className={`h-12 w-12 shrink-0 overflow-hidden rounded-card border-2 transition ${
                i === index ? 'border-primary-400' : 'border-surface-200 hover:border-primary-200'
              }`}
            >
              <img
                src={img}
                alt={`${alt} ${i + 1}`}
                className="h-full w-full bg-white object-cover"
                referrerPolicy="no-referrer"
                onError={() => setFailed((prev) => new Set(prev).add(images.indexOf(img)))}
              />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
