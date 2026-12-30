"use client";

import { useState } from "react";
import { formatEuro } from "@/lib/contractRules";

type Point = { month: string; approved: number; pending: number };

const W = 880;
const H = 240;
const LEFT = 56;
const BOTTOM = 28;
const TOP = 12;
const COLORS = { approved: "#1a73e8", pending: "#e8710a" };
const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

const monthLabel = (m: string) => `${MONTHS[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`;

// Passo "redondo" para o eixo, com cerca de 4 linhas.
function niceStep(max: number) {
  const raw = max / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw)!;
}

const axis = (v: number, max: number) =>
  v !== 0 && max >= 10_000 ? `${(v / 1000).toLocaleString("pt-PT", { maximumFractionDigits: 1 })} mil` : v.toLocaleString("pt-PT");

// Coluna com o topo arredondado e a base direita.
function column(x: number, y: number, w: number, h: number, rounded: boolean) {
  const r = rounded ? Math.min(4, h, w / 2) : 0;
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

export default function MonthlyExecutionChart({ points }: { points: Point[] }) {
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(...points.map((p) => p.approved + p.pending), 1);
  const step = niceStep(max);
  const top = Math.ceil(max / step) * step;
  const plotH = H - TOP - BOTTOM;
  const slot = (W - LEFT) / points.length;
  const bar = Math.min(24, slot * 0.7);
  const y = (v: number) => TOP + plotH * (1 - v / top);
  const every = Math.ceil(points.length / 12);
  const p = active === null ? null : points[active];

  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-4 text-sm text-gray-700">
        {(
          [
            ["approved", "Aprovado"],
            ["pending", "Por decidir"],
          ] as const
        ).map(([k, name]) => (
          <span key={k} className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: COLORS[k] }} />
            {name}
          </span>
        ))}
      </div>
      <div className="relative" onMouseLeave={() => setActive(null)}>
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Valor faturado por mês, sem IVA">
          {Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step).map((v) => (
            <g key={v}>
              <line x1={LEFT} x2={W} y1={y(v)} y2={y(v)} stroke="#e8eaed" strokeWidth={1} />
              <text x={LEFT - 8} y={y(v) + 4} textAnchor="end" fontSize={12} fill="#5f6368">
                {axis(v, top)}
              </text>
            </g>
          ))}
          {points.map((pt, i) => {
            const x = LEFT + slot * i + (slot - bar) / 2;
            const yA = y(pt.approved);
            const gap = pt.approved > 0 && pt.pending > 0 ? 2 : 0;
            const hP = Math.max(0, y(0) - y(pt.pending) - gap);
            return (
              <g key={pt.month} opacity={active === null || active === i ? 1 : 0.5}>
                {pt.approved > 0 && <path d={column(x, yA, bar, y(0) - yA, pt.pending === 0)} fill={COLORS.approved} />}
                {pt.pending > 0 && <path d={column(x, yA - gap - hP, bar, hP, true)} fill={COLORS.pending} />}
                {i % every === 0 && (
                  <text x={LEFT + slot * (i + 0.5)} y={H - 8} textAnchor="middle" fontSize={12} fill="#5f6368">
                    {MONTHS[Number(pt.month.slice(5)) - 1]} {pt.month.slice(2, 4)}
                  </text>
                )}
                <rect
                  x={LEFT + slot * i}
                  y={TOP}
                  width={slot}
                  height={plotH + BOTTOM}
                  fill="transparent"
                  tabIndex={0}
                  aria-label={`${monthLabel(pt.month)}: aprovado ${formatEuro(pt.approved)}, por decidir ${formatEuro(pt.pending)}`}
                  onMouseEnter={() => setActive(i)}
                  onFocus={() => setActive(i)}
                  onBlur={() => setActive(null)}
                  style={{ outline: "none" }}
                />
              </g>
            );
          })}
        </svg>
        {p && active !== null && (
          <div
            className="pointer-events-none absolute top-0 z-10 w-52 rounded-lg border border-surface-border bg-white p-3 text-sm shadow-card-hover"
            style={
              active < points.length / 2
                ? { left: `${((LEFT + slot * (active + 1)) / W) * 100}%` }
                : { right: `${((W - LEFT - slot * active) / W) * 100}%` }
            }
          >
            <p className="mb-1 font-medium">{monthLabel(p.month)}</p>
            <p className="flex justify-between gap-2">
              <span className="text-gray-600">Aprovado</span>
              <span className="tabular-nums">{formatEuro(p.approved)}</span>
            </p>
            <p className="flex justify-between gap-2">
              <span className="text-gray-600">Por decidir</span>
              <span className="tabular-nums">{formatEuro(p.pending)}</span>
            </p>
          </div>
        )}
      </div>
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-brand-700">Ver em tabela</summary>
        <table className="mt-2 w-full max-w-md">
          <thead className="text-left text-xs text-gray-500">
            <tr>
              <th className="py-1 font-medium">Mês</th>
              <th className="py-1 text-right font-medium">Aprovado</th>
              <th className="py-1 text-right font-medium">Por decidir</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {points.map((pt) => (
              <tr key={pt.month}>
                <td className="py-1">{monthLabel(pt.month)}</td>
                <td className="py-1 text-right tabular-nums">{formatEuro(pt.approved)}</td>
                <td className="py-1 text-right tabular-nums">{formatEuro(pt.pending)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
