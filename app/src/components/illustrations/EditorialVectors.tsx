/**
 * World-class Editorial Character & Minimalist Monoline SVG Illustrations.
 * Crisp #14171F ink outlines paired with harmonious pastel & vibrant color blocks.
 */

export function HeroEditorialScene({ className = 'w-full h-auto' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 540 380"
      className={className}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="nm-hero-sun" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FFE45E" />
          <stop offset="100%" stopColor="#FFB5E0" />
        </linearGradient>
        <linearGradient id="nm-hero-mint" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#A7F3D0" />
          <stop offset="100%" stopColor="#DDD6FE" />
        </linearGradient>
        <linearGradient id="nm-hero-arch" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#FFF4EF" />
          <stop offset="100%" stopColor="#FAF8F5" />
        </linearGradient>
      </defs>

      {/* Soft backdrop organic arch + sunshine circle */}
      <path
        d="M90 326 V162 C90 78 166 26 270 26 C374 26 450 78 450 162 V326 Z"
        fill="url(#nm-hero-arch)"
        stroke="#14171F"
        strokeWidth="1.75"
      />
      <circle cx="406" cy="78" r="24" fill="#FFE45E" stroke="#14171F" strokeWidth="1.75" />
      <path d="M406 44 V36 M432 54 L438 48 M440 78 H448" stroke="#14171F" strokeWidth="1.6" strokeLinecap="round" />

      {/* Architectural window panes inside apartment */}
      <rect x="214" y="64" width="112" height="126" rx="14" fill="#FFFFFF" stroke="#14171F" strokeWidth="1.75" />
      <line x1="270" y1="64" x2="270" y2="190" stroke="#14171F" strokeWidth="1.5" />
      <line x1="214" y1="126" x2="326" y2="126" stroke="#14171F" strokeWidth="1.5" />
      <circle cx="298" cy="94" r="14" fill="url(#nm-hero-sun)" opacity="0.7" />

      {/* Ground baseline */}
      <line x1="28" y1="326" x2="512" y2="326" stroke="#14171F" strokeWidth="2" strokeLinecap="round" />

      {/* Potted Monstera Plant (left foreground) */}
      <path d="M84 326 L78 278 H114 L108 326 Z" fill="#FF8A6E" stroke="#14171F" strokeWidth="1.75" strokeLinejoin="round" />
      <path
        d="M96 278 C96 248 70 232 62 246 C54 260 76 274 96 278 Z"
        fill="#7BE0AD"
        stroke="#14171F"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <path
        d="M96 278 C96 240 122 224 132 238 C142 252 118 272 96 278 Z"
        fill="#A7F3D0"
        stroke="#14171F"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <path d="M96 278 V220" stroke="#14171F" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="96" cy="216" r="12" fill="#7BE0AD" stroke="#14171F" strokeWidth="1.75" />

      {/* Book stack & teacup in center */}
      <rect x="228" y="308" width="84" height="18" rx="4" fill="#C4B5FD" stroke="#14171F" strokeWidth="1.75" />
      <rect x="234" y="290" width="74" height="18" rx="4" fill="#FFE45E" stroke="#14171F" strokeWidth="1.75" />
      <rect x="242" y="274" width="60" height="16" rx="4" fill="#7BE0AD" stroke="#14171F" strokeWidth="1.75" />
      {/* Mug on books */}
      <path d="M258 274 L256 254 H280 L278 274 Z" fill="url(#nm-hero-sun)" stroke="#14171F" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M279 258 C286 258 286 269 279 269" stroke="#14171F" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M266 246 C264 241 270 238 268 232" stroke="#14171F" strokeWidth="1.4" strokeLinecap="round" />

      {/* Character 1 (Left Flatmate — holding keys + waving) */}
      <g>
        {/* Legs */}
        <path d="M164 242 L156 326 H172 L180 258 L190 326 H206 L198 242 Z" fill="#1E293B" stroke="#14171F" strokeWidth="1.75" strokeLinejoin="round" />
        {/* Shoes */}
        <path d="M150 326 C150 318 164 316 172 320 L172 326 Z" fill="#FFFFFF" stroke="#14171F" strokeWidth="1.75" />
        <path d="M190 326 C190 318 204 316 212 320 L212 326 Z" fill="#FFFFFF" stroke="#14171F" strokeWidth="1.75" />
        {/* Coral-Yellow sweater torso */}
        <path
          d="M154 172 C154 156 206 156 206 172 L208 244 H152 Z"
          fill="#FF7D6B"
          stroke="#14171F"
          strokeWidth="1.75"
          strokeLinejoin="round"
        />
        {/* Left arm raised holding apartment key */}
        <path d="M155 178 C134 178 128 156 132 138" stroke="#14171F" strokeWidth="10" strokeLinecap="round" />
        <path d="M155 178 C134 178 128 156 132 138" stroke="#FFE45E" strokeWidth="6.5" strokeLinecap="round" />
        <circle cx="132" cy="133" r="6" fill="#FDE68A" stroke="#14171F" strokeWidth="1.6" />
        {/* Key */}
        <g transform="translate(110 108) rotate(-22)">
          <circle cx="10" cy="10" r="7" fill="#FFE45E" stroke="#14171F" strokeWidth="1.6" />
          <path d="M17 10 H31 M26 10 V16 M31 10 V15" stroke="#14171F" strokeWidth="1.6" strokeLinecap="round" />
        </g>
        {/* Right arm resting */}
        <path d="M204 176 C222 192 222 214 210 226" stroke="#14171F" strokeWidth="10" strokeLinecap="round" />
        <path d="M204 176 C222 192 222 214 210 226" stroke="#FF7D6B" strokeWidth="6.5" strokeLinecap="round" />
        {/* Head & Hair */}
        <circle cx="180" cy="136" r="17" fill="#FDBA74" stroke="#14171F" strokeWidth="1.75" />
        <path d="M164 132 C164 114 196 112 197 132 C192 124 172 124 164 132 Z" fill="#14171F" />
        <circle cx="174" cy="137" r="1.5" fill="#14171F" />
        <circle cx="185" cy="137" r="1.5" fill="#14171F" />
        <path d="M175 144 C178 147 183 147 185 144" stroke="#14171F" strokeWidth="1.5" strokeLinecap="round" />
      </g>

      {/* Character 2 (Right Flatmate — mint jacket, carrying laptop) */}
      <g>
        {/* Legs */}
        <path d="M336 244 L328 326 H344 L354 260 L368 326 H384 L374 244 Z" fill="#6366F1" stroke="#14171F" strokeWidth="1.75" strokeLinejoin="round" />
        {/* Shoes */}
        <path d="M322 326 C322 318 336 316 344 320 L344 326 Z" fill="#FFE45E" stroke="#14171F" strokeWidth="1.75" />
        <path d="M368 326 C368 318 382 316 390 320 L390 326 Z" fill="#FFE45E" stroke="#14171F" strokeWidth="1.75" />
        {/* Mint jacket torso */}
        <path
          d="M326 170 C326 154 384 154 384 170 L382 246 H328 Z"
          fill="#7BE0AD"
          stroke="#14171F"
          strokeWidth="1.75"
          strokeLinejoin="round"
        />
        {/* Inner lilac collar */}
        <path d="M342 158 L355 182 L368 158 Z" fill="#C4B5FD" stroke="#14171F" strokeWidth="1.5" strokeLinejoin="round" />
        {/* Laptop held on arm */}
        <rect x="304" y="196" width="52" height="32" rx="5" fill="#FFFFFF" stroke="#14171F" strokeWidth="1.75" />
        <rect x="312" y="203" width="36" height="16" rx="3" fill="url(#nm-hero-mint)" stroke="#14171F" strokeWidth="1.3" />
        <path d="M382 178 C398 194 394 214 380 222" stroke="#14171F" strokeWidth="10" strokeLinecap="round" />
        <path d="M382 178 C398 194 394 214 380 222" stroke="#7BE0AD" strokeWidth="6.5" strokeLinecap="round" />
        {/* Head & Hair */}
        <circle cx="356" cy="134" r="17" fill="#FED7AA" stroke="#14171F" strokeWidth="1.75" />
        <path d="M338 130 C336 108 374 106 376 132 C376 118 352 118 338 130 Z" fill="#4338CA" stroke="#14171F" strokeWidth="1.5" />
        <circle cx="364" cy="112" r="8" fill="#4338CA" stroke="#14171F" strokeWidth="1.5" />
        <circle cx="350" cy="135" r="1.5" fill="#14171F" />
        <circle cx="361" cy="135" r="1.5" fill="#14171F" />
        <path d="M352 142 C355 145 360 145 362 142" stroke="#14171F" strokeWidth="1.5" strokeLinecap="round" />
      </g>

      {/* Playful apartment cat on right */}
      <g transform="translate(414 282)">
        <path d="M12 44 C10 24 22 14 34 14 C46 14 54 24 52 44 Z" fill="#FFE45E" stroke="#14171F" strokeWidth="1.75" strokeLinejoin="round" />
        <path d="M18 18 L14 4 L27 14 M38 14 L46 4 L46 19" fill="#FFE45E" stroke="#14171F" strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M52 38 C64 36 68 24 62 18" stroke="#14171F" strokeWidth="1.75" strokeLinecap="round" />
        <circle cx="28" cy="24" r="1.5" fill="#14171F" />
        <circle cx="38" cy="24" r="1.5" fill="#14171F" />
      </g>

      {/* Crisp floating Compatibility Pill */}
      <g transform="translate(64 56)">
        <rect width="122" height="44" rx="14" fill="#FFFFFF" stroke="#14171F" strokeWidth="1.75" />
        <circle cx="22" cy="22" r="11" fill="#A7F3D0" stroke="#14171F" strokeWidth="1.5" />
        <path d="M17.5 22 L21 25.5 L27 18.5" stroke="#14171F" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
        <text x="41" y="20" fill="#14171F" fontSize="10" fontWeight="800" fontFamily="Plus Jakarta Sans, sans-serif">92% Match</text>
        <text x="41" y="32" fill="#525866" fontSize="8.5" fontWeight="600" fontFamily="Plus Jakarta Sans, sans-serif">Verified room</text>
      </g>
    </svg>
  );
}

export function DualIntentDiscoverySpot({ className = 'w-full h-32' }: { className?: string }) {
  return (
    <svg viewBox="0 0 220 130" className={className} fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="nm-spot-disc" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FFE45E" />
          <stop offset="100%" stopColor="#FFB5E0" />
        </linearGradient>
      </defs>
      <line x1="22" y1="108" x2="198" y2="108" stroke="#14171F" strokeWidth="1.75" strokeLinecap="round" />
      <circle cx="178" cy="28" r="7" fill="#FFE45E" />
      <rect x="34" y="42" width="70" height="66" rx="10" fill="#FFFFFF" stroke="#14171F" strokeWidth="1.75" />
      <path d="M26 46 L69 18 L112 46" stroke="#14171F" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="52" y="64" width="34" height="44" rx="5" fill="url(#nm-spot-disc)" stroke="#14171F" strokeWidth="1.6" />
      <circle cx="144" cy="54" r="14" fill="#A7F3D0" stroke="#14171F" strokeWidth="1.75" />
      <path d="M122 108 C122 88 131 76 144 76 C157 76 166 88 166 108" fill="#FFFFFF" stroke="#14171F" strokeWidth="1.75" />
      <path d="M110 26 C116 20 124 26 130 20" stroke="#14171F" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

export function LifestyleMatchSpot({ className = 'w-full h-32' }: { className?: string }) {
  return (
    <svg viewBox="0 0 220 130" className={className} fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="nm-spot-match" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FFE45E" />
          <stop offset="100%" stopColor="#FF9E7D" />
        </linearGradient>
      </defs>
      <line x1="22" y1="108" x2="198" y2="108" stroke="#14171F" strokeWidth="1.75" strokeLinecap="round" />
      <circle cx="94" cy="60" r="28" fill="url(#nm-spot-match)" opacity="0.65" stroke="#14171F" strokeWidth="1.75" />
      <circle cx="128" cy="60" r="28" fill="#DDD6FE" opacity="0.7" stroke="#14171F" strokeWidth="1.75" />
      <circle cx="111" cy="60" r="12" fill="#FFFFFF" stroke="#14171F" strokeWidth="1.75" />
      <path d="M106 60 L109.5 63.5 L116.5 56.5" stroke="#0D9488" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="48" cy="34" r="6" fill="#A7F3D0" stroke="#14171F" strokeWidth="1.5" />
      <path d="M174 28 L176 34 L182 36 L176 38 L174 44 L172 38 L166 36 L172 34 Z" fill="#FFE45E" stroke="#14171F" strokeWidth="1.4" />
    </svg>
  );
}

export function ChatTourScheduleSpot({ className = 'w-full h-32' }: { className?: string }) {
  return (
    <svg viewBox="0 0 220 130" className={className} fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="nm-spot-chat" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#A7F3D0" />
          <stop offset="100%" stopColor="#FFE45E" />
        </linearGradient>
      </defs>
      <line x1="22" y1="108" x2="198" y2="108" stroke="#14171F" strokeWidth="1.75" strokeLinecap="round" />
      <rect x="44" y="34" width="84" height="48" rx="14" fill="url(#nm-spot-chat)" stroke="#14171F" strokeWidth="1.75" />
      <line x1="60" y1="52" x2="108" y2="52" stroke="#14171F" strokeWidth="1.75" strokeLinecap="round" />
      <line x1="60" y1="64" x2="94" y2="64" stroke="#14171F" strokeWidth="1.75" strokeLinecap="round" />
      <rect x="108" y="60" width="74" height="44" rx="12" fill="#FFFFFF" stroke="#14171F" strokeWidth="1.75" />
      <rect x="118" y="70" width="22" height="22" rx="5" fill="#FFB5E0" stroke="#14171F" strokeWidth="1.5" />
      <line x1="148" y1="76" x2="170" y2="76" stroke="#14171F" strokeWidth="1.75" strokeLinecap="round" />
      <line x1="148" y1="86" x2="164" y2="86" stroke="#14171F" strokeWidth="1.75" strokeLinecap="round" />
      <circle cx="176" cy="30" r="7" fill="#FFE45E" />
    </svg>
  );
}

export function VerifiedSafetySpot({ className = 'w-full h-32' }: { className?: string }) {
  return (
    <svg viewBox="0 0 220 130" className={className} fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="nm-spot-safe" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#A7F3D0" />
          <stop offset="100%" stopColor="#FFE45E" />
        </linearGradient>
      </defs>
      <line x1="22" y1="108" x2="198" y2="108" stroke="#14171F" strokeWidth="1.75" strokeLinecap="round" />
      <circle cx="48" cy="36" r="7" fill="#FFB5E0" />
      <path
        d="M110 24 L154 40 V68 C154 90 134 104 110 110 C86 104 66 90 66 68 V40 L110 24 Z"
        fill="url(#nm-spot-safe)"
        stroke="#14171F"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <circle cx="110" cy="64" r="18" fill="#FFFFFF" stroke="#14171F" strokeWidth="1.75" />
      <path d="M102 64 L107.5 69.5 L119 58" stroke="#0D9488" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M168 42 L170 48 L176 50 L170 52 L168 58 L166 52 L160 50 L166 48 Z" fill="#FFE45E" stroke="#14171F" strokeWidth="1.4" />
    </svg>
  );
}
