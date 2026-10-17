import { useState, useRef, useCallback, type TouchEvent as ReactTouchEvent, type MouseEvent as ReactMouseEvent } from 'react';
import { Maximize2 } from 'lucide-react';

interface ZoomImageProps {
  src: string;
  alt: string;
  className?: string;
  zoomScale?: number;
}

export function ZoomImage({ src, alt, className = '', zoomScale = 2.2 }: ZoomImageProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [isZooming, setIsZooming] = useState(false);
  const [origin, setOrigin] = useState({ x: 50, y: 50 });
  const rafRef = useRef<number | null>(null);

  const updateOrigin = useCallback((clientX: number, clientY: number) => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const x = ((clientX - rect.left) / rect.width) * 100;
      const y = ((clientY - rect.top) / rect.height) * 100;
      setOrigin({
        x: Math.max(0, Math.min(100, x)),
        y: Math.max(0, Math.min(100, y)),
      });
    });
  }, []);

  const handleMouseEnter = () => setIsZooming(true);
  const handleMouseLeave = () => setIsZooming(false);
  const handleMouseMove = (e: ReactMouseEvent<HTMLDivElement>) => {
    updateOrigin(e.clientX, e.clientY);
  };

  // Touch: press-and-hold to zoom, drag to pan the zoomed view
  const handleTouchStart = (e: ReactTouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    updateOrigin(t.clientX, t.clientY);
    setIsZooming(true);
  };
  const handleTouchMove = (e: ReactTouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    e.preventDefault();
    const t = e.touches[0];
    updateOrigin(t.clientX, t.clientY);
  };
  const handleTouchEnd = () => {
    setIsZooming(false);
  };

  return (
    <div
      ref={containerRef}
      className={`relative overflow-hidden bg-white ${className}`}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onMouseMove={handleMouseMove}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      style={{ touchAction: 'none' }}
    >
      <img
        src={src}
        alt={alt}
        className="h-full w-full object-cover transition-transform duration-200 ease-out will-change-transform"
        style={{
          transformOrigin: `${origin.x}% ${origin.y}%`,
          transform: isZooming ? `scale(${zoomScale})` : 'scale(1)',
        }}
        draggable={false}
        referrerPolicy="no-referrer"
      />
      {!isZooming && (
        <span className="pointer-events-none absolute bottom-2 right-2 rounded-pill bg-primary-900/70 px-2 py-1 text-[10px] text-white">
          <Maximize2 className="mr-1 inline h-3 w-3" /> ลากเพื่อขยาย
        </span>
      )}
    </div>
  );
}
