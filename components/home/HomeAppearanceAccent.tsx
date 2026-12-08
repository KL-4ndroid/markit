/** Decorative theme marks; no new actions, network assets or animation. */
export function HomeAppearanceAccent() {
  return (
    <svg className="home-appearance-accent" viewBox="0 0 64 32" fill="none" aria-hidden="true" focusable="false">
      <g className="appearance-coastal-mark" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="48" cy="7" r="4" fill="#F1E9D9" stroke="none" />
        <path d="M2 27 Q9 23 16 27 T30 27 T44 27 T58 27 M8 12 H32 L36 18 H4Z M8 18 V25 M32 18 V25 M16 12 L14 18 M24 12 L26 18" />
        <path d="M43 24 V16 Q43 13 46 13 H57 V24 M48 24 V20 Q51 16 54 20 V24" />
      </g>
      <g className="appearance-forest-mark" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M2 26 H60 M9 26 V15 M32 26 V15 M5 15 Q20 2 36 15Z M15 7 L14 15 M25 7 L27 15" />
        <path d="M49 26 V12 M49 18 C40 18 39 9 49 4 C59 9 58 18 49 18Z" fill="#DEEBD7" />
      </g>
    </svg>
  );
}
