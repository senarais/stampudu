import type { CSSProperties } from "react";

/** Stars at fixed positions (seeded random), so the server and the browser draw the same thing. */
const STARS = (() => {
  let s = 7;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  return Array.from({ length: 110 }, () => {
    const y = r() * r() * 92;
    return { x: +(r() * 100).toFixed(2), y: +y.toFixed(2), d: +(0.5 + r() * r() * 1.3).toFixed(2), o: +(0.18 + r() * 0.6).toFixed(2) };
  });
})();

export function Stars({ count = STARS.length }: { count?: number }) {
  return (
    <svg className="lp-stars" aria-hidden="true">
      {STARS.slice(0, count).map((s, i) => (
        <circle key={i} cx={`${s.x}%`} cy={`${s.y}%`} r={s.d} fill="#e6e8ff" opacity={s.o} />
      ))}
    </svg>
  );
}

/** A sky with a horizon. `p` 0 = night, 1 = morning; the sun's place on its arc follows `p`. */
export function Sky({ p, status, stars }: { p?: number; status?: string; stars?: number }) {
  return (
    <div className="lp-sky" data-status={status} style={p === undefined ? { "--p": "inherit" } as CSSProperties : ({ "--p": p } as CSSProperties)} aria-hidden="true">
      <div className="lp-sky-dawn" />
      <Stars count={stars} />
      <div className="lp-horizon">
        <div className="lp-arm">
          <div className="lp-halo" />
          <div className="lp-halo lp-halo-warm" />
        </div>
        <div className="lp-planet">
          <div className="lp-planet-light" />
        </div>
        <div className="lp-rim" />
        <div className="lp-arm">
          <div className="lp-sun" />
        </div>
      </div>
    </div>
  );
}
