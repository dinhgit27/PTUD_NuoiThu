import React, { memo, useMemo } from 'react';

/**
 * Bộ sprite pixel-art vẽ bằng SVG (crispEdges) dùng chung cho các hiệu ứng
 * trên Thú cưng và Cây Thông Chung. Mỗi sprite là lưới ký tự; viền đen
 * (#0f172a) được tự sinh quanh vùng tô để đồng bộ phong cách `.pixel-box`.
 */

type Palette = Record<string, string>;

const OUTLINE = '#0f172a';

interface Rect {
  x: number;
  y: number;
  w: number;
  color: string;
}

function buildRuns(rows: string[], palette: Palette, outline: string | null): { rects: Rect[]; cols: number; lines: number } {
  const pad = outline ? 1 : 0;
  const h = rows.length;
  const w = Math.max(...rows.map(r => r.length));
  const isFilled = (x: number, y: number): boolean => {
    if (y < 0 || y >= h || x < 0 || x >= w) return false;
    const ch = rows[y][x];
    return Boolean(ch) && ch !== '.' && palette[ch] !== undefined;
  };

  const rects: Rect[] = [];
  for (let y = -pad; y < h + pad; y++) {
    let runStart = -1;
    let runColor = '';
    const flush = (endX: number) => {
      if (runStart >= 0) {
        rects.push({ x: runStart + pad, y: y + pad, w: endX - runStart, color: runColor });
        runStart = -1;
      }
    };
    for (let x = -pad; x < w + pad; x++) {
      let color: string | null = null;
      if (isFilled(x, y)) {
        color = palette[rows[y][x]];
      } else if (
        outline &&
        (isFilled(x - 1, y) || isFilled(x + 1, y) || isFilled(x, y - 1) || isFilled(x, y + 1))
      ) {
        color = outline;
      }
      if (color === null) {
        flush(x);
      } else if (color !== runColor || runStart < 0) {
        flush(x);
        runStart = x;
        runColor = color;
      }
    }
    flush(w + pad);
  }
  return { rects, cols: w + pad * 2, lines: h + pad * 2 };
}

interface SpriteProps {
  rows: string[];
  palette: Palette;
  /** Kích thước (px) của mỗi điểm ảnh pixel-art. */
  px?: number;
  outline?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

export const PixelSprite: React.FC<SpriteProps> = memo(({ rows, palette, px = 2, outline = true, className, style }) => {
  const { rects, cols, lines } = useMemo(
    () => buildRuns(rows, palette, outline ? OUTLINE : null),
    [rows, palette, outline]
  );
  return (
    <svg
      width={cols * px}
      height={lines * px}
      viewBox={`0 0 ${cols} ${lines}`}
      shapeRendering="crispEdges"
      aria-hidden="true"
      focusable="false"
      className={className}
      style={{ display: 'block', ...style }}
    >
      {rects.map((r, i) => (
        <rect key={i} x={r.x} y={r.y} width={r.w} height={1} fill={r.color} />
      ))}
    </svg>
  );
});
PixelSprite.displayName = 'PixelSprite';

/* ------------------------------ TIM PIXEL ------------------------------ */
const HEART_ROWS = [
  '.RRR.RRR.',
  'RHHRRRRRR',
  'RHRRRRRRD',
  'RRRRRRRRD',
  '.RRRRRRD.',
  '..RRRRD..',
  '...RRD...',
  '....D....'
];
const HEART_PALETTES: Record<'red' | 'pink' | 'gold', Palette> = {
  red: { R: '#ef4444', H: '#fca5a5', D: '#b91c1c' },
  pink: { R: '#f472b6', H: '#fbcfe8', D: '#be185d' },
  gold: { R: '#fbbf24', H: '#fef08a', D: '#b45309' }
};

export const PixelHeart: React.FC<{ px?: number; tone?: 'red' | 'pink' | 'gold'; className?: string; style?: React.CSSProperties }> = ({
  px = 2,
  tone = 'red',
  className,
  style
}) => <PixelSprite rows={HEART_ROWS} palette={HEART_PALETTES[tone]} px={px} className={className} style={style} />;

/* --------------------------- SAO LẤP LÁNH PIXEL --------------------------- */
const SPARKLE_ROWS = [
  '...Y...',
  '...Y...',
  '..YWY..',
  'YYWWWYY',
  '..YWY..',
  '...Y...',
  '...Y...'
];
const SPARKLE_PALETTES: Record<'gold' | 'ice', Palette> = {
  gold: { Y: '#fcd34d', W: '#fffbeb' },
  ice: { Y: '#7dd3fc', W: '#f0f9ff' }
};

export const PixelSparkle: React.FC<{ px?: number; tone?: 'gold' | 'ice'; className?: string; style?: React.CSSProperties }> = ({
  px = 2,
  tone = 'gold',
  className,
  style
}) => <PixelSprite rows={SPARKLE_ROWS} palette={SPARKLE_PALETTES[tone]} px={px} outline={false} className={className} style={style} />;

/* ------------------------------ DẤU CỘNG ------------------------------ */
const PLUS_ROWS = ['..A..', '..A..', 'AAHAA', '..A..', '..A..'];
const PLUS_PALETTE: Palette = { A: '#fbbf24', H: '#fffbeb' };

export const PixelPlus: React.FC<{ px?: number; className?: string }> = ({ px = 2, className }) => (
  <PixelSprite rows={PLUS_ROWS} palette={PLUS_PALETTE} px={px} className={className} />
);

/* ------------------------------ MÂY MƯA ------------------------------ */
const CLOUD_ROWS = [
  '....WWWW......',
  '..WWWWWWWW.WW.',
  '.WWWWWWWWWWWWW',
  'WWWWWWWWWWWWWW',
  'LLLLLLLLLLLLLL',
  '.LLLLLLLLLLLL.'
];
const CLOUD_PALETTE: Palette = { W: '#f8fafc', L: '#a5c8e8' };
const DROP_ROWS = ['.B.', 'BBB', 'BHB', '.B.'];
const DROP_PALETTE: Palette = { B: '#38bdf8', H: '#e0f2fe' };

export const PixelRainCloud: React.FC<{ px?: number }> = ({ px = 3 }) => (
  <div className="relative" style={{ width: 16 * px, height: 14 * px + 10 }}>
    <div style={{ position: 'absolute', left: px, top: 0 }}>
      <PixelSprite rows={CLOUD_ROWS} palette={CLOUD_PALETTE} px={px} />
    </div>
    {[2, 6, 10].map((col, i) => (
      <span
        key={col}
        className="px-fx-rain-drop"
        style={{ position: 'absolute', left: (col + 1) * px, top: 8 * px, animationDelay: `${i * 0.22}s` }}
      >
        <PixelSprite rows={DROP_ROWS} palette={DROP_PALETTE} px={Math.max(1, px - 1)} />
      </span>
    ))}
  </div>
);

/* --------------------------- CHÙM TIM LAN TỎA --------------------------- */
export const PixelHeartBurst: React.FC<{ px?: number }> = ({ px = 3 }) => (
  <div className="relative" style={{ width: 30 * px, height: 14 * px }}>
    <span className="px-fx-rise" style={{ position: 'absolute', left: 0, bottom: 0, animationDelay: '0s' }}>
      <PixelHeart px={px} tone="pink" />
    </span>
    <span className="px-fx-rise" style={{ position: 'absolute', left: 10 * px, bottom: px * 2, animationDelay: '0.25s' }}>
      <PixelHeart px={px + 1} tone="red" />
    </span>
    <span className="px-fx-rise" style={{ position: 'absolute', left: 21 * px, bottom: 0, animationDelay: '0.5s' }}>
      <PixelHeart px={px} tone="pink" />
    </span>
    <span className="px-fx-twinkle" style={{ position: 'absolute', left: 6 * px, top: 0 }}>
      <PixelSparkle px={Math.max(1, px - 1)} />
    </span>
    <span className="px-fx-twinkle" style={{ position: 'absolute', left: 19 * px, top: px, animationDelay: '0.4s' }}>
      <PixelSparkle px={Math.max(1, px - 1)} />
    </span>
  </div>
);

/* ------------------------------ CHỮ Zzz ------------------------------ */
const Z_ROWS = ['ZZZZZ', '...ZZ', '..ZZ.', '.ZZ..', 'ZZZZZ'];
const Z_PALETTE: Palette = { Z: '#c7d2fe' };

export const PixelZzz: React.FC<{ px?: number }> = ({ px = 2 }) => (
  <div className="relative" style={{ width: 22 * px, height: 20 * px }}>
    {[
      { left: 0, bottom: 0, scale: 1, delay: '0s' },
      { left: 7 * px, bottom: 6 * px, scale: 1.4, delay: '0.5s' },
      { left: 15 * px, bottom: 13 * px, scale: 1.8, delay: '1s' }
    ].map((z, i) => (
      <span key={i} className="px-fx-zzz" style={{ position: 'absolute', left: z.left, bottom: z.bottom, animationDelay: z.delay }}>
        <PixelSprite rows={Z_ROWS} palette={Z_PALETTE} px={Math.max(1, Math.round(px * z.scale * 0.6))} />
      </span>
    ))}
  </div>
);

/* ---------------------------- BÓNG ĐỔ PIXEL ---------------------------- */
const SHADOW_ROWS = [
  '...SSSSSSSSSS...',
  '.SSSSSSSSSSSSSS.',
  '...SSSSSSSSSS...'
];
const SHADOW_PALETTE: Palette = { S: 'rgba(15,23,42,0.22)' };

export const PixelShadow: React.FC<{ widthPx?: number; className?: string }> = ({ widthPx = 80, className }) => (
  <PixelSprite
    rows={SHADOW_ROWS}
    palette={SHADOW_PALETTE}
    px={Math.max(1, Math.round(widthPx / 16))}
    outline={false}
    className={className}
  />
);

/* --------------------- HẠT HÀO QUANG QUANH THÚ CƯNG --------------------- */
const AURA_SPOTS = [
  { left: '8%', top: '18%', delay: '0s' },
  { left: '80%', top: '30%', delay: '0.5s' },
  { left: '18%', top: '62%', delay: '1s' },
  { left: '74%', top: '70%', delay: '1.5s' }
];

export const PixelAuraParticles: React.FC<{ effect: 'SPARKLE' | 'GLOW' | 'HEARTS' }> = ({ effect }) => (
  <>
    {AURA_SPOTS.map((spot, i) => (
      <span
        key={i}
        className="px-fx-twinkle pointer-events-none absolute z-20"
        style={{ left: spot.left, top: spot.top, animationDelay: spot.delay }}
      >
        {effect === 'HEARTS' ? (
          <PixelHeart px={1} tone={i % 2 === 0 ? 'pink' : 'red'} />
        ) : (
          <PixelSparkle px={effect === 'GLOW' ? 2 : 1} tone={effect === 'GLOW' ? 'gold' : 'ice'} />
        )}
      </span>
    ))}
  </>
);

/* ------------------------ SAO LẤP LÁNH QUANH CÂY ------------------------ */
const TREE_TWINKLES = [
  { left: '4%', top: '30%', delay: '0s', px: 2 },
  { left: '86%', top: '24%', delay: '0.6s', px: 2 },
  { left: '10%', top: '62%', delay: '1.1s', px: 1 },
  { left: '82%', top: '58%', delay: '0.3s', px: 1 },
  { left: '46%', top: '-4%', delay: '0.9s', px: 2 },
  { left: '92%', top: '84%', delay: '1.4s', px: 1 }
];

export const PixelTreeTwinkles: React.FC<{ level: number }> = ({ level }) => (
  <>
    {TREE_TWINKLES.slice(0, Math.min(TREE_TWINKLES.length, 2 + level)).map((t, i) => (
      <span
        key={i}
        className="px-fx-twinkle pointer-events-none absolute z-10"
        style={{ left: t.left, top: t.top, animationDelay: t.delay }}
      >
        <PixelSparkle px={t.px} />
      </span>
    ))}
  </>
);
