"use client";

import { useId } from "react";

interface LineChartProps {
  points: { label: string; value: number }[];
  /** Also label points with this value, such as a record. */
  highlight?: number;
  /** Smallest value range shown, so tiny changes don't look dramatic. */
  minSpan: number;
}

const WIDTH = 340;
const HEIGHT = 148;
const PAD_X = 16;
const PAD_Y = 18;

export function LineChart({ points, highlight, minSpan }: LineChartProps) {
  const gradientId = useId();
  if (points.length === 0) return null;

  const values = points.map((p) => p.value);
  const min = Math.min(...values);
  const span = Math.max(minSpan, Math.max(...values) - min);
  const base = HEIGHT - PAD_Y;
  const last = points.length - 1;
  const coords = points.map((p, i) => ({
    ...p,
    x: last === 0 ? WIDTH / 2 : PAD_X + (i / last) * (WIDTH - PAD_X * 2),
    y: base - ((p.value - min) / span) * (HEIGHT - PAD_Y * 2),
  }));
  const line = coords
    .map((c, i) => `${i === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(" ");

  return (
    <div className="mt-3">
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="w-full overflow-visible"
        role="img"
        aria-label={`From ${values[0]} on ${points[0].label} to ${values[last]} on ${points[last].label}`}
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#18b77a" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#18b77a" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        <line x1={PAD_X} y1={base} x2={WIDTH - PAD_X} y2={base} stroke="#222d2a" strokeWidth="1" />
        {last > 0 && (
          <>
            <path
              d={`${line} L ${coords[last].x.toFixed(1)} ${base} L ${coords[0].x.toFixed(1)} ${base} Z`}
              fill={`url(#${gradientId})`}
            />
            <path
              d={line}
              fill="none"
              stroke="#1ed08b"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </>
        )}
        {coords.map((c, i) => (
          <g key={i}>
            <circle cx={c.x} cy={c.y} r="4" fill="#0b100f" stroke="#1ed08b" strokeWidth="2" />
            {(i === 0 || i === last || coords.length <= 5) && (
              <text x={c.x} y={HEIGHT - 3} textAnchor="middle" fill="#7c8c86" fontSize="9">
                {c.label}
              </text>
            )}
            {(i === last || c.value === highlight) && (
              <text
                x={c.x}
                y={Math.max(11, c.y - 8)}
                textAnchor="middle"
                fill="#4ad29d"
                fontSize="9.5"
                fontWeight="700"
              >
                {Math.round(c.value * 10) / 10}
              </text>
            )}
          </g>
        ))}
      </svg>
    </div>
  );
}
