import Image from "next/image";
import styles from "./illustrations.module.css";

type ArtProps = { className?: string };

export function LungMascot({ className }: ArtProps) {
  return <Image src="/lung-mascot.svg" width={268} height={234} className={className} alt="" loading="eager" />;
}

function House({ x, y, size }: { x: number; y: number; size: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${size})`}>
      <path d="M-12 -11H18V4H-12Z" fill="var(--house)" />
      <path d="M6 -11H18V4H6Z" fill="var(--wall)" />
      <path d="M-17 -11L-5 -21H10L22 -11Z" fill="var(--roof)" />
      <path d="M-12 -11L-5 -18L3 -11Z" fill="var(--house)" />
      <path d="M-7 -5H-2V4H-7Z" fill="var(--door)" />
      <path d="M1 -7H5V-2H1ZM10 -8H14V-3H10Z" fill="var(--window)" />
    </g>
  );
}

function Tree({ x, y, size }: { x: number; y: number; size: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${size})`}>
      <path d="M0 -18V2" stroke="var(--palm)" strokeWidth="2" />
      <ellipse cy="-20" rx="6" ry="15" fill="var(--tree)" />
      <ellipse cx="-2" cy="-24" rx="3" ry="9" fill="var(--tree-tip)" />
    </g>
  );
}

function Palm({ transform }: { transform: string }) {
  return (
    <g transform={transform} fill="var(--palm)">
      <path d="M0 0Q10 -29 3 -48" fill="none" stroke="var(--palm)" strokeWidth="3" />
      <path d="M3 -48Q-21 -56 -24 -28Q-14 -45 3 -48Q-9 -40 -3 -23Q-1 -39 3 -48Q16 -40 25 -25Q27 -39 11 -48Q21 -51 30 -43Q23 -60 3 -50Q-10 -69 -20 -56Q-3 -58 3 -48" />
    </g>
  );
}

const cloud = "M-52 0Q-50 -10 -37 -9Q-35 -23 -19 -20C-10 -47 23 -32 23 -17Q38 -20 41 -8Q53 -9 59 0Z";

export function VillageScene({ className = "" }: ArtProps) {
  return (
    <svg className={`${styles.village} ${className}`} viewBox="0 0 390 270" width="390" height="270" preserveAspectRatio="none" aria-hidden="true">
      <g transform="translate(354 116)">
        <g className={styles.fixed}>
          <circle r="32" fill="#fff1ba" opacity=".17" />
          <circle r="25" fill="#fff1ba" opacity=".25" />
          <circle className={styles.sun} r="20" fill="#ffd06b" />
          <path className={styles.moon} d="M13 -21A25 25 0 1 0 24 4A21 21 0 0 1 13 -21" transform="rotate(24) scale(.82)" fill="#ffecba" />
        </g>
      </g>
      <g fill="var(--cloud)">
        <path transform="translate(198 173) scale(.5)" d={cloud} />
        <path transform="translate(320 141) scale(.7)" d={cloud} />
        <path transform="translate(183 80) scale(.47)" d={cloud} />
      </g>
      <g className={styles.stars} fill="#fff2c1">
        {[[91, 19], [141, 32], [230, 52], [325, 76], [371, 156], [164, 189], [98, 208]].map(([x, y]) => (
          <path key={x} transform={`translate(${x} ${y}) scale(.35)`} d="M0 -11Q1 -1 10 0Q1 1 0 11Q-1 1 -10 0Q-1 -1 0 -11" />
        ))}
      </g>
      <path d="M-2 198Q30 188 82 209T195 212Q231 199 263 175Q302 198 335 170L360 154L391 141V285H-2Z" fill="var(--far)" />
      <path d="M-1 202Q36 217 80 214T174 204Q263 217 322 184T392 157V275H-1Z" fill="var(--hills)" />
      <path d="M-2 217Q72 209 109 221Q156 235 224 213Q298 187 319 199Q348 180 392 182V275H-2Z" fill="var(--near)" />
      <path d="M0 222L392 215V274H0Z" fill="var(--lake)" />
      <path d="M61 228H140 M117 232H179M170 225H239M29 234H42M140 220H184M104 238H215M280 221H309M176 230H190" fill="none" stroke="var(--glint)" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M-2 215Q52 205 93 229L64 231L120 240Q200 254 306 215Q340 207 392 188V280H-2Z" fill="var(--shore)" />
      <g transform="translate(45 217)">
        <g className={styles.fixed}>
          <Tree x={-21} y={1} size={.75} />
          <House x={0} y={0} size={.66} />
          <House x={20} y={5} size={.46} />
          <Tree x={35} y={7} size={.56} />
          <Palm transform="translate(-38 18) scale(.63)" />
        </g>
      </g>
      <g transform="translate(350 208)">
        <g className={styles.fixed}>
          <House x={-27} y={10} size={.62} />
          <Tree x={-12} y={5} size={.73} />
          <House x={3} y={1} size={.76} />
          <Tree x={24} y={2} size={1.1} />
          <Palm transform="translate(37 22) scale(.81)" />
        </g>
      </g>
      <path d="M-2 223Q27 215 84 238T215 244Q286 220 390 207V280H-2Z" fill="var(--bank)" />
      <path d="M-2 239Q36 222 92 247T257 250Q303 213 392 222V280H-2Z" fill="var(--front)" />
    </svg>
  );
}
