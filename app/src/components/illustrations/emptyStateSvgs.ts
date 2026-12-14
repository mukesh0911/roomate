/**
 * Pure Minimalist Monoline + Pastel-Gradient SVG strings shared between React
 * components and the imperative explore/inbox renderer (passed through DOMPurify).
 *
 * Aesthetic: Crisp #14171F monoline strokes (round caps/joins), generous
 * whitespace, and soft yellow-pink / mint-lavender gradient fills.
 */

export const EMPTY_MESSAGES_SVG = `<svg viewBox="0 0 220 140" width="200" height="128" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <defs>
    <linearGradient id="nm-grad-msg-cup" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#FFE45E" />
      <stop offset="100%" stop-color="#FFB5E0" />
    </linearGradient>
    <linearGradient id="nm-grad-msg-bubble" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#FFD1DC" />
      <stop offset="100%" stop-color="#DDD6FE" />
    </linearGradient>
  </defs>
  <line x1="26" y1="116" x2="194" y2="116" stroke="#14171F" stroke-width="1.75" stroke-linecap="round" />
  <circle cx="176" cy="28" r="8" fill="#FFE45E" />
  <path d="M56 36 C56 29 63 26 60 19 M70 36 C70 29 77 26 74 19" stroke="#14171F" stroke-width="1.5" stroke-linecap="round" />
  <path d="M44 116 C40 98 40 72 44 64 L82 64 C86 72 86 98 82 116 Z" fill="url(#nm-grad-msg-cup)" stroke="#14171F" stroke-width="1.75" stroke-linejoin="round" />
  <path d="M84 72 C96 72 96 94 84 94" stroke="#14171F" stroke-width="1.75" stroke-linecap="round" />
  <rect x="98" y="42" width="76" height="50" rx="14" fill="#FFFFFF" stroke="#14171F" stroke-width="1.75" />
  <path d="M114 92 L106 105 L128 92" fill="#FFFFFF" stroke="#14171F" stroke-width="1.75" stroke-linejoin="round" />
  <rect x="108" y="48" width="58" height="36" rx="10" fill="url(#nm-grad-msg-bubble)" opacity="0.55" />
  <line x1="114" y1="60" x2="152" y2="60" stroke="#14171F" stroke-width="1.75" stroke-linecap="round" />
  <line x1="114" y1="71" x2="140" y2="71" stroke="#14171F" stroke-width="1.75" stroke-linecap="round" />
  <path d="M126 24 C132 18 140 24 146 18 C151 13 158 18 164 16" stroke="#14171F" stroke-width="1.4" stroke-linecap="round" />
</svg>`;

export const EMPTY_SAVED_SVG = `<svg viewBox="0 0 220 140" width="200" height="128" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <defs>
    <linearGradient id="nm-grad-saved-heart" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#FFE45E" />
      <stop offset="100%" stop-color="#FF94B8" />
    </linearGradient>
    <linearGradient id="nm-grad-saved-card" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#E6FFF4" />
      <stop offset="100%" stop-color="#FEF3C7" />
    </linearGradient>
  </defs>
  <line x1="28" y1="118" x2="192" y2="118" stroke="#14171F" stroke-width="1.75" stroke-linecap="round" />
  <circle cx="46" cy="40" r="7" fill="#FFE45E" />
  <path d="M168 30 L171 37 L178 40 L171 43 L168 50 L165 43 L158 40 L165 37 Z" fill="#FFB5E0" stroke="#14171F" stroke-width="1.4" stroke-linejoin="round" />
  <rect x="60" y="34" width="84" height="72" rx="14" transform="rotate(-6 102 70)" fill="url(#nm-grad-saved-card)" stroke="#14171F" stroke-width="1.75" />
  <rect x="76" y="40" width="84" height="72" rx="14" fill="#FFFFFF" stroke="#14171F" stroke-width="1.75" />
  <path d="M118 89 C118 89 96 75 96 62 C96 55 102 51 108 51 C113 51 116 54 118 58 C120 54 123 51 128 51 C134 51 140 55 140 62 C140 75 118 89 118 89 Z" fill="url(#nm-grad-saved-heart)" stroke="#14171F" stroke-width="1.75" stroke-linejoin="round" />
  <path d="M68 118 C64 108 66 96 74 92 C74 102 72 110 74 118" fill="#A7F3D0" stroke="#14171F" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
</svg>`;

export const EMPTY_NOTIFICATIONS_SVG = `<svg viewBox="0 0 220 140" width="200" height="128" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <defs>
    <linearGradient id="nm-grad-notif-bell" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#FFE45E" />
      <stop offset="100%" stop-color="#FFB5E0" />
    </linearGradient>
    <linearGradient id="nm-grad-notif-mint" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#A7F3D0" />
      <stop offset="100%" stop-color="#DBEAFE" />
    </linearGradient>
  </defs>
  <line x1="28" y1="116" x2="192" y2="116" stroke="#14171F" stroke-width="1.75" stroke-linecap="round" />
  <path d="M44 116 C44 96 58 84 72 84 L72 116 Z" fill="url(#nm-grad-notif-mint)" stroke="#14171F" stroke-width="1.75" stroke-linejoin="round" />
  <circle cx="164" cy="36" r="8" fill="#FFE45E" />
  <path d="M110 30 L110 24 M94 34 L90 29 M126 34 L130 29" stroke="#14171F" stroke-width="1.6" stroke-linecap="round" />
  <path d="M84 86 V64 C84 49 95 38 110 38 C125 38 136 49 136 64 V86 L146 98 H74 L84 86 Z" fill="url(#nm-grad-notif-bell)" stroke="#14171F" stroke-width="1.75" stroke-linejoin="round" />
  <path d="M101 98 C101 104 105 108 110 108 C115 108 119 104 119 98" stroke="#14171F" stroke-width="1.75" stroke-linecap="round" />
  <circle cx="146" cy="54" r="14" fill="#FFFFFF" stroke="#14171F" stroke-width="1.75" />
  <path d="M140 54 L144.5 58.5 L153 49.5" stroke="#0D9488" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
</svg>`;

export const EMPTY_LISTINGS_SVG = `<svg viewBox="0 0 220 140" width="200" height="128" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <defs>
    <linearGradient id="nm-grad-house-roof" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#FFE45E" />
      <stop offset="100%" stop-color="#FF9E7D" />
    </linearGradient>
    <linearGradient id="nm-grad-house-door" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#DDD6FE" />
      <stop offset="100%" stop-color="#FBCFE8" />
    </linearGradient>
  </defs>
  <line x1="26" y1="116" x2="194" y2="116" stroke="#14171F" stroke-width="1.75" stroke-linecap="round" />
  <circle cx="52" cy="34" r="7.5" fill="#FFE45E" />
  <path d="M62 64 L110 30 L158 64 V116 H62 V64 Z" fill="#FFFFFF" stroke="#14171F" stroke-width="1.75" stroke-linejoin="round" />
  <path d="M52 67 L110 26 L168 67" stroke="#14171F" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
  <path d="M66 64 L110 33 L154 64 Z" fill="url(#nm-grad-house-roof)" opacity="0.65" />
  <rect x="96" y="76" width="28" height="40" rx="5" fill="url(#nm-grad-house-door)" stroke="#14171F" stroke-width="1.75" />
  <circle cx="117" cy="96" r="2" fill="#14171F" />
  <rect x="72" y="76" width="16" height="16" rx="3" fill="#E0F2FE" stroke="#14171F" stroke-width="1.5" />
  <path d="M164 116 V94 C164 94 156 92 156 85 C162 85 164 89 164 94 C164 89 167 82 174 82 C174 89 170 94 164 94" fill="#A7F3D0" stroke="#14171F" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
</svg>`;

export const EMPTY_CONNECTIONS_SVG = `<svg viewBox="0 0 220 140" width="200" height="128" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <defs>
    <linearGradient id="nm-grad-conn-a" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#FFE45E" />
      <stop offset="100%" stop-color="#FFB5E0" />
    </linearGradient>
    <linearGradient id="nm-grad-conn-b" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#A7F3D0" />
      <stop offset="100%" stop-color="#C4B5FD" />
    </linearGradient>
  </defs>
  <line x1="28" y1="116" x2="192" y2="116" stroke="#14171F" stroke-width="1.75" stroke-linecap="round" />
  <circle cx="80" cy="54" r="17" fill="url(#nm-grad-conn-a)" stroke="#14171F" stroke-width="1.75" />
  <path d="M54 116 C54 96 65 84 80 84 C95 84 106 96 106 116" fill="#FFFFFF" stroke="#14171F" stroke-width="1.75" stroke-linecap="round" />
  <circle cx="140" cy="54" r="17" fill="url(#nm-grad-conn-b)" stroke="#14171F" stroke-width="1.75" />
  <path d="M114 116 C114 96 125 84 140 84 C155 84 166 96 166 116" fill="#FFFFFF" stroke="#14171F" stroke-width="1.75" stroke-linecap="round" />
  <path d="M97 50 C104 42 116 42 123 50" stroke="#14171F" stroke-width="1.6" stroke-dasharray="3 3" stroke-linecap="round" />
  <circle cx="110" cy="30" r="5" fill="#FFE45E" stroke="#14171F" stroke-width="1.4" />
</svg>`;

export const EMPTY_SEARCH_SVG = `<svg viewBox="0 0 220 140" width="200" height="128" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <defs>
    <linearGradient id="nm-grad-search-lens" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#FFE45E" />
      <stop offset="100%" stop-color="#FFB5E0" />
    </linearGradient>
  </defs>
  <line x1="28" y1="116" x2="192" y2="116" stroke="#14171F" stroke-width="1.75" stroke-linecap="round" />
  <circle cx="158" cy="36" r="6.5" fill="#A7F3D0" />
  <circle cx="100" cy="64" r="28" fill="url(#nm-grad-search-lens)" opacity="0.55" />
  <circle cx="100" cy="64" r="28" stroke="#14171F" stroke-width="2" />
  <path d="M121 85 L146 110" stroke="#14171F" stroke-width="3.5" stroke-linecap="round" />
  <path d="M90 58 C93 52 101 50 107 53" stroke="#14171F" stroke-width="1.75" stroke-linecap="round" />
  <path d="M46 86 C56 76 66 84 72 74" stroke="#14171F" stroke-width="1.5" stroke-linecap="round" />
</svg>`;
