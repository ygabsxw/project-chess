import type { Color, PieceSymbol } from "chess.js";

export const PIECE_NAMES: Record<PieceSymbol, string> = {
  p: "Peão",
  n: "Cavalo",
  b: "Bispo",
  r: "Torre",
  q: "Dama",
  k: "Rei",
};

type PieceProps = {
  type: PieceSymbol;
  color: Color;
  className?: string;
};

export function Piece({ type, color, className }: PieceProps) {
  const isWhite = color === "w";
  const fill = isWhite ? "#fcf8eb" : "#282d2b";
  const stroke = isWhite ? "#29312d" : "#101613";
  const detail = isWhite ? "#746b59" : "#aebbb1";

  const silhouettes = {
    p: (
      <path d="M15 35c0-3 3-4.6 4.6-7.1 1-1.6 1.5-4 1.4-7.1a6.1 6.1 0 1 1 6 0c-.1 3.1.4 5.5 1.4 7.1C30 30.4 33 32 33 35Z" />
    ),
    n: (
      <>
        <path d="M15 35c.2-4.9 2.9-8 7.9-11.1l-2.5.3-4.2 2.2-4.1-3.2 5.4-6.3 4-2L23 9.5l4 3.4c7.4 1.2 10.3 7.7 9.4 13.6L35 35Z" />
        <path d="M27.6 16.5c4.6 2.3 5.8 6.3 5.3 10.7l-.8 5.2" fill="none" stroke={detail} strokeWidth="1.1" />
        <circle cx="22" cy="18" r="1.15" fill={detail} stroke="none" />
      </>
    ),
    b: (
      <>
        <path d="M13.5 35c1-4.3 6.3-5.5 7.1-8.4-3.4-1.2-5.7-3.7-5.7-7.2 0-3.9 4.7-8.3 9.1-11.9 4.4 3.6 9.1 8 9.1 11.9 0 3.5-2.3 6-5.7 7.2.8 2.9 6.1 4.1 7.1 8.4Z" />
        <path d="m20.4 17.4 6.9 4.5" fill="none" stroke={detail} strokeWidth="1.45" />
        <path d="M20.8 26.6h6.4" stroke={detail} strokeWidth="1.1" />
      </>
    ),
    r: (
      <>
        <path d="M13 35v-4.5l3.8-2.4 1-7.4-4.9-3.5v-7.1h6.4v3.6h2v-3.6h5.4v3.6h2v-3.6h6.4v7.1l-4.9 3.5 1 7.4 3.8 2.4V35Z" />
        <path d="M18.2 20.6h11.6m-13 7.5h14.4" stroke={detail} strokeWidth="1.1" />
      </>
    ),
    q: (
      <>
        <path d="M12.5 35c1.1-3.2 3.7-3.9 4-6L10.7 13l8.6 6.5L24 10l4.7 9.5 8.6-6.5-5.8 16c.3 2.1 2.9 2.8 4 6Z" />
        <circle cx="10.7" cy="12.2" r="2.05" />
        <circle cx="24" cy="9" r="2.1" />
        <circle cx="37.3" cy="12.2" r="2.05" />
        <path d="M17.5 28.8c4.1-1.5 8.9-1.5 13 0" fill="none" stroke={detail} strokeWidth="1.2" />
      </>
    ),
    k: (
      <>
        <path d="M24 7v9m-4.1-5.5h8.2" stroke={isWhite ? stroke : fill} strokeWidth="2.1" />
        <path d="M12.5 35c.5-2.6 2.9-4.4 4.3-6.2l-4.9-5c-2.9-3.2-1.3-8.1 2.7-9 3.7-.8 6.4 2 9.4 4.9 3-2.9 5.7-5.7 9.4-4.9 4 .9 5.6 5.8 2.7 9l-4.9 5c1.4 1.8 3.8 3.6 4.3 6.2Z" />
        <path d="M16.8 28.7c4.9-2.3 9.5-2.3 14.4 0M24 20v6.4" fill="none" stroke={detail} strokeWidth="1.15" />
      </>
    ),
  };

  const baseWidth = type === "p" ? 21 : 27;
  const baseLeft = (48 - baseWidth) / 2;
  const baseRight = baseLeft + baseWidth;

  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 48 48"
      className={className}
      fill={fill}
      stroke={stroke}
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <ellipse cx="24" cy="41" rx={baseWidth / 2 + 2} ry="1.8" fill="#121912" opacity=".2" stroke="none" />
      {silhouettes[type]}
      <path d={`M${baseLeft} 35h${baseWidth}l2.2 2.4v2.8H${baseLeft - 2.2}v-2.8Z`} />
      <path d={`M${baseLeft + 1.3} 37.6h${baseRight - baseLeft - 2.6}`} stroke={detail} strokeWidth="1" strokeOpacity=".8" />
    </svg>
  );
}
