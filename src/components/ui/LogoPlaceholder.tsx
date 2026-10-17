interface LogoProps {
  size?: number;
  className?: string;
}

export function LogoPlaceholder({ size = 40, className = '' }: LogoProps) {
  return (
    <div
      className={`flex items-center justify-center rounded-full bg-white ${className}`}
      style={{ width: size, height: size }}
    >
      <img
        src="/all-about-pet-logo-transparent.png"
        alt="All About Pet"
        width={size - 6}
        height={size - 6}
        className="object-contain"
        style={{ width: size - 6, height: size - 6, filter: 'brightness(0)' }}
      />
    </div>
  );
}
