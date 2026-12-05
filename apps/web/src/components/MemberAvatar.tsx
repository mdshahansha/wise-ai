const PALETTE = ['#4f46e5', '#0891b2', '#c2410c', '#15803d', '#be185d', '#7c3aed'];

function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

export function MemberAvatar({ name, size = 32 }: { name: string; size?: number }) {
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('');
  return (
    <span className="avatar" title={name} aria-label={name} role="img"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.4), background: PALETTE[hash(name) % PALETTE.length] }}>
      {initials}
    </span>
  );
}
