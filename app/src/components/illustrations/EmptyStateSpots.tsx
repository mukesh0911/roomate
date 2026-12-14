export function EmptyInboxSpot({ className = 'w-48 h-32 mx-auto' }: { className?: string }) {
  return (
    <svg viewBox="0 0 220 140" className={className} fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="nm-react-msg-cup" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FFE45E" />
          <stop offset="100%" stopColor="#FFB5E0" />
        </linearGradient>
        <linearGradient id="nm-react-msg-bubble" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FFD1DC" />
          <stop offset="100%" stopColor="#DDD6FE" />
        </linearGradient>
      </defs>
      <line x1="26" y1="116" x2="194" y2="116" stroke="#14171F" strokeWidth="1.75" strokeLinecap="round" />
      <circle cx="176" cy="28" r="8" fill="#FFE45E" />
      <path d="M56 36 C56 29 63 26 60 19 M70 36 C70 29 77 26 74 19" stroke="#14171F" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M44 116 C40 98 40 72 44 64 L82 64 C86 72 86 98 82 116 Z" fill="url(#nm-react-msg-cup)" stroke="#14171F" strokeWidth="1.75" strokeLinejoin="round" />
      <path d="M84 72 C96 72 96 94 84 94" stroke="#14171F" strokeWidth="1.75" strokeLinecap="round" />
      <rect x="98" y="42" width="76" height="50" rx="14" fill="#FFFFFF" stroke="#14171F" strokeWidth="1.75" />
      <path d="M114 92 L106 105 L128 92" fill="#FFFFFF" stroke="#14171F" strokeWidth="1.75" strokeLinejoin="round" />
      <rect x="108" y="48" width="58" height="36" rx="10" fill="url(#nm-react-msg-bubble)" opacity="0.55" />
      <line x1="114" y1="60" x2="152" y2="60" stroke="#14171F" strokeWidth="1.75" strokeLinecap="round" />
      <line x1="114" y1="71" x2="140" y2="71" stroke="#14171F" strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  );
}

export function NotFoundSpot({ className = 'w-64 h-44 mx-auto' }: { className?: string }) {
  return (
    <svg viewBox="0 0 260 160" className={className} fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="nm-react-404-sun" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FFE45E" />
          <stop offset="100%" stopColor="#FFB5E0" />
        </linearGradient>
        <linearGradient id="nm-react-404-mint" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#A7F3D0" />
          <stop offset="100%" stopColor="#DDD6FE" />
        </linearGradient>
      </defs>
      <line x1="28" y1="136" x2="232" y2="136" stroke="#14171F" strokeWidth="1.75" strokeLinecap="round" />
      <circle cx="204" cy="36" r="10" fill="#FFE45E" />
      <path d="M44 48 C52 38 62 46 68 38" stroke="#14171F" strokeWidth="1.5" strokeLinecap="round" />
      {/* Stylized doorway / tilted compass sign */}
      <path d="M56 136 C52 110 66 92 82 92 L82 136 Z" fill="url(#nm-react-404-mint)" stroke="#14171F" strokeWidth="1.75" strokeLinejoin="round" />
      <rect x="92" y="54" width="76" height="82" rx="14" fill="#FFFFFF" stroke="#14171F" strokeWidth="1.75" />
      <path d="M84 64 L130 30 L176 64" stroke="#14171F" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="108" y="76" width="44" height="32" rx="8" fill="url(#nm-react-404-sun)" stroke="#14171F" strokeWidth="1.75" />
      <text x="130" y="97" textAnchor="middle" fill="#14171F" fontSize="14" fontWeight="800" fontFamily="Plus Jakarta Sans, sans-serif">
        404
      </text>
      {/* Floating brass key */}
      <g transform="translate(184 82) rotate(12)">
        <circle cx="12" cy="12" r="9" fill="#FFE45E" stroke="#14171F" strokeWidth="1.75" />
        <circle cx="12" cy="12" r="3" fill="#FFFFFF" stroke="#14171F" strokeWidth="1.4" />
        <path d="M21 12 H40 M33 12 V19 M40 12 V18" stroke="#14171F" strokeWidth="1.75" strokeLinecap="round" />
      </g>
    </svg>
  );
}
