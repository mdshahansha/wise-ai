/** Original straw-hat mark (not derived from any franchise artwork). */
export function BrandMark({ size = 30 }: { size?: number }) {
  return (
    <span className="brand-mark" style={{ width: size, height: size }} aria-hidden>
      <svg viewBox="0 0 64 64" width={size} height={size}>
        <ellipse cx="32" cy="40" rx="22" ry="5" fill="#F2C14E" />
        <path d="M20 39c0-11 5-16 12-16s12 5 12 16z" fill="#F2C14E" />
        <path d="M20 35h24v3H20z" fill="#7A0A1C" />
      </svg>
    </span>
  );
}
