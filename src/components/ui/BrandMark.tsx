interface BrandMarkProps {
  size?: number;
  className?: string;
}

export function BrandMark({ size = 24, className = '' }: BrandMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 28 28"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect
        x="1"
        y="1"
        width="26"
        height="26"
        rx="7"
        fill="#0D111C"
        stroke="#222B3F"
        strokeWidth="1.25"
      />
      {/* Subtle outer orbital arc */}
      <path
        d="M7.5 17.5C7.5 11.701 12.201 7 18 7H20.5"
        stroke="#6C8DFF"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      {/* Inner secondary celestial curve */}
      <path
        d="M11 19.5C11 15.3579 14.3579 12 18.5 12H20"
        stroke="#9B85FF"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeOpacity="0.85"
      />
      {/* Focal star node */}
      <circle cx="18.75" cy="18.75" r="2.2" fill="#F4F6FA" />
      <circle cx="9.25" cy="9.5" r="1" fill="#6C8DFF" fillOpacity="0.7" />
    </svg>
  );
}
