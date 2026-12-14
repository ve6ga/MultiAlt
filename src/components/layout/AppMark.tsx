import { useId } from "react";

const ICON_BOX = { x: 32, y: 32, side: 960 };

/** RBXAM Obsidian stacked emblem (matches src-tauri/icons/app-icon.svg). */
export function AppMark({ size = 22, radius }: { size?: number; radius?: number }) {
  const corner = radius ?? Math.round(size * 0.24);
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const bgId = `rbxam-bg-${uid}`;
  const accentId = `rbxam-accent-${uid}`;
  const rx = (corner / size) * ICON_BOX.side;

  return (
    <span
      aria-hidden="true"
      data-testid="app-mark"
      className="inline-block shrink-0"
      style={{ width: size, height: size, borderRadius: corner }}
    >
      <svg
        width={size}
        height={size}
        viewBox={`${ICON_BOX.x} ${ICON_BOX.y} ${ICON_BOX.side} ${ICON_BOX.side}`}
        className="block"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={bgId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#18181B" />
            <stop offset="1" stopColor="#09090B" />
          </linearGradient>
          <linearGradient id={accentId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#60A5FA" />
            <stop offset="1" stopColor="#2563EB" />
          </linearGradient>
        </defs>
        <rect
          x={ICON_BOX.x}
          y={ICON_BOX.y}
          width={ICON_BOX.side}
          height={ICON_BOX.side}
          rx={rx}
          fill={`url(#${bgId})`}
          stroke="#27272A"
          strokeWidth={24}
        />
        <g data-testid="app-mark-glyph">
          <g transform="translate(578, 548) rotate(14)">
            <rect x="-210" y="-210" width="420" height="420" rx="44" fill={`url(#${accentId})`} />
            <rect x="-66" y="-66" width="132" height="132" rx="16" fill="#09090B" />
          </g>
          <g transform="translate(456, 476) rotate(14)">
            <rect x="-228" y="-228" width="456" height="456" rx="48" fill="#09090B" />
            <rect x="-204" y="-204" width="408" height="408" rx="40" fill="#F4F4F5" />
            <rect x="-64" y="-64" width="128" height="128" rx="16" fill="#09090B" />
          </g>
        </g>
      </svg>
    </span>
  );
}
