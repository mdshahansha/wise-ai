/** Brand mark. Original artwork: a straw hat (Grand Line) or a four-point star (Supernova); CSS shows the one for the chosen look. */
export function BrandMark({ size = 30 }: { size?: number }) {
  return (
    <span className="brand-mark" style={{ width: size, height: size }} aria-hidden>
      <svg className="mark-grandline" viewBox="0 0 64 64" width={size} height={size}>
        <ellipse cx="32" cy="40" rx="22" ry="5" fill="#F2C14E" />
        <path d="M20 39c0-11 5-16 12-16s12 5 12 16z" fill="#F2C14E" />
        <path d="M20 35h24v3H20z" fill="#7A0A1C" />
      </svg>
      <svg className="mark-supernova" viewBox="0 0 64 64" width={size} height={size}>
        <defs>
          <radialGradient id="fm-glow" cx="50%" cy="50%" r="50%">
            <stop offset="0" stopColor="#F8FAFC" /><stop offset=".45" stopColor="#C4B5FD" /><stop offset="1" stopColor="#A78BFA" stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle cx="32" cy="32" r="18" fill="url(#fm-glow)" />
        <path d="M32 12l3.2 16.8L52 32l-16.8 3.2L32 52l-3.2-16.8L12 32l16.8-3.2z" fill="#F8FAFC" />
        <circle cx="32" cy="32" r="3.5" fill="#67E8F9" />
      </svg>
    </span>
  );
}
