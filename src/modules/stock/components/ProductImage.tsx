import { useState } from 'react';
import { Package } from 'lucide-react';

interface ProductImageProps {
  src: string | null | undefined;
  alt: string;
  className?: string;
  iconClassName?: string;
  onImageError?: () => void;
}

export function ProductImage({ src, alt, className = '', iconClassName = 'h-12 w-12 text-surface-300', onImageError }: ProductImageProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div className={`flex h-full w-full items-center justify-center bg-white border border-surface-200 ${className}`}>
        <Package className={iconClassName} />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      className={`bg-white border border-surface-200 ${className}`}
      referrerPolicy="no-referrer"
      onError={() => { setFailed(true); onImageError?.(); }}
    />
  );
}
