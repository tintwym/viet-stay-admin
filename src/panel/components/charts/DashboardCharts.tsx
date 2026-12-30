import React, { useState } from 'react';

export interface ChartSegment {
  label: string;
  value: number;
  color: string;
  textClass?: string;
}

export function DonutPieChart({
  segments,
  centerValue,
  centerLabel,
  size = 148,
  strokeWidth = 22,
}: {
  segments: ChartSegment[];
  centerValue: string | number;
  centerLabel: string;
  size?: number;
  strokeWidth?: number;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const total = segments.reduce((sum, s) => sum + s.value, 0);
  const safeTotal = Math.max(1, total);
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const center = size / 2;

  let cumulativeFraction = 0;
  const activeSeg = hoveredIdx !== null ? segments[hoveredIdx] : null;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-6">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          className="-rotate-90 overflow-visible"
          role="img"
          aria-label={centerLabel}
        >
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            className="stroke-slate-100 dark:stroke-slate-800"
            strokeWidth={strokeWidth}
          />
          {segments.map((seg, idx) => {
            if (seg.value <= 0) return null;
            const fraction = seg.value / safeTotal;
            const dashLength = Math.max(0, fraction * circumference - 2);
            const dashOffset = -cumulativeFraction * circumference;
            cumulativeFraction += fraction;
            const isHovered = hoveredIdx === idx;

            return (
              <circle
                key={seg.label}
                cx={center}
                cy={center}
                r={radius}
                fill="none"
                stroke={seg.color}
                strokeWidth={isHovered ? strokeWidth + 4 : strokeWidth}
                strokeDasharray={`${dashLength} ${circumference}`}
                strokeDashoffset={dashOffset}
                className="transition-all duration-150 cursor-pointer"
                opacity={hoveredIdx !== null && !isHovered ? 0.45 : 1}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
              />
            );
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-3">
          <span className="text-xl font-semibold text-slate-900 dark:text-slate-50 tabular-nums">
            {activeSeg ? activeSeg.value : centerValue}
          </span>
          <span className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-[84px]">
            {activeSeg ? activeSeg.label : centerLabel}
          </span>
        </div>
      </div>

      <div className="flex-1 w-full grid grid-cols-2 gap-x-4 gap-y-3">
        {segments.map((seg, idx) => {
          const pct = Math.round((seg.value / safeTotal) * 100);
          const isHovered = hoveredIdx === idx;
          return (
            <div
              key={seg.label}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              className={`flex items-center justify-between gap-2 py-1 px-1.5 -mx-1.5 rounded-md transition-colors cursor-pointer ${
                isHovered ? 'bg-slate-50 dark:bg-slate-800/60' : ''
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-2.5 h-2.5 rounded-xs shrink-0"
                  style={{ backgroundColor: seg.color }}
                />
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate">
                  {seg.label}
                </span>
              </div>
              <div className="flex items-baseline gap-1.5 shrink-0 font-mono tabular-nums">
                <span className={`text-sm font-semibold ${seg.textClass ?? 'text-slate-900 dark:text-slate-100'}`}>
                  {seg.value}
                </span>
                <span className="text-xs text-slate-400">{pct}%</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function RevenueBarLineChart({
  data,
  formatValue,
}: {
  data: { label: string; value: number }[];
  formatValue: (val: number) => string;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const width = 560;
  const height = 200;
  const padTop = 24;
  const padBottom = 28;
  const padLeft = 10;
  const padRight = 10;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxVal = Math.max(...data.map((d) => d.value), 1);
  const stepX = plotW / Math.max(1, data.length);
  const barWidth = Math.min(34, stepX * 0.48);

  const points = data.map((d, i) => {
    const cx = padLeft + stepX * i + stepX / 2;
    const barH = d.value > 0 ? Math.max(6, (d.value / maxVal) * plotH) : 2;
    const cy = padTop + plotH - barH;
    return { ...d, cx, cy, barH };
  });

  const polylinePath = points.map((p) => `${p.cx},${p.cy}`).join(' ');
  const areaPath =
    points.length > 0
      ? `M ${points[0].cx},${padTop + plotH} L ${points.map((p) => `${p.cx},${p.cy}`).join(' L ')} L ${points[points.length - 1].cx},${padTop + plotH} Z`
      : '';

  const activePoint = hoveredIdx !== null ? points[hoveredIdx] : points[points.length - 1];

  return (
    <div className="w-full">
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs text-slate-500 dark:text-slate-400">
          {activePoint ? activePoint.label : 'Period'}
        </span>
        <span className="text-sm font-mono font-semibold text-teal-700 dark:text-teal-400 tabular-nums">
          {activePoint ? formatValue(activePoint.value) : '—'}
        </span>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-48 overflow-visible"
        role="img"
        aria-label="Revenue trend bar and line graph"
      >
        <defs>
          <linearGradient id="anvietRevArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0f766e" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#0f766e" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {/* Horizontal grid lines */}
        {[0, 0.25, 0.5, 0.75, 1].map((tick) => {
          const y = padTop + plotH * (1 - tick);
          return (
            <line
              key={tick}
              x1={padLeft}
              x2={width - padRight}
              y1={y}
              y2={y}
              className="stroke-slate-100 dark:stroke-slate-800"
              strokeWidth={1}
            />
          );
        })}

        {/* Area fill behind trend line */}
        {areaPath && <path d={areaPath} fill="url(#anvietRevArea)" />}

        {/* Bars */}
        {points.map((p, idx) => {
          const isHovered = hoveredIdx === idx;
          return (
            <g
              key={p.label}
              className="cursor-pointer"
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
            >
              <rect
                x={p.cx - barWidth / 2}
                y={p.cy}
                width={barWidth}
                height={p.barH}
                rx={4}
                fill={isHovered ? '#0f766e' : '#14b8a6'}
                opacity={hoveredIdx !== null && !isHovered ? 0.5 : 0.85}
                className="transition-all duration-150"
              />
              <text
                x={p.cx}
                y={height - 6}
                textAnchor="middle"
                className="fill-slate-500 dark:fill-slate-400 text-xs"
              >
                {p.label}
              </text>
            </g>
          );
        })}

        {/* Trend line & nodes */}
        {polylinePath && (
          <polyline
            fill="none"
            stroke="#0f766e"
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
            points={polylinePath}
            className="pointer-events-none"
          />
        )}
        {points.map((p, idx) => {
          const isHovered = hoveredIdx === idx;
          return (
            <circle
              key={`dot-${p.label}`}
              cx={p.cx}
              cy={p.cy}
              r={isHovered ? 4.5 : 3}
              fill="#ffffff"
              stroke="#0f766e"
              strokeWidth={2}
              className="pointer-events-none transition-all duration-150"
            />
          );
        })}
      </svg>
    </div>
  );
}

export function HorizontalBarList({
  items,
}: {
  items: {
    id: string;
    label: string;
    primaryValue: number;
    maxValue: number;
    metricText: string;
    barColorClass?: string;
  }[];
}) {
  return (
    <div className="space-y-3">
      {!items.length && <p className="text-sm text-slate-500 dark:text-slate-400">Nothing to show yet</p>}
      {items.map((item) => {
        const safeMax = Math.max(1, item.maxValue);
        const pct = Math.min(100, Math.round((item.primaryValue / safeMax) * 100));
        return (
          <div key={item.id} className="space-y-1.5">
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate">
                {item.label}
              </span>
              <span className="text-xs font-mono font-medium text-slate-900 dark:text-slate-100 tabular-nums shrink-0">
                {item.metricText}
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  item.barColorClass ?? 'bg-teal-600 dark:bg-teal-500'
                }`}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function MiniColumnBarGraph({
  bars,
}: {
  bars: { label: string; value: number; color: string }[];
}) {
  const max = Math.max(...bars.map((b) => b.value), 1);

  return (
    <div className="space-y-2">
      <div className="h-24 flex items-end gap-3 pt-2">
        {bars.map((bar) => {
          const pct = bar.value > 0 ? Math.max(14, Math.round((bar.value / max) * 100)) : 3;
          return (
            <div key={bar.label} className="flex-1 h-full flex flex-col items-center justify-end gap-1.5">
              <span className="text-xs font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                {bar.value}
              </span>
              <div
                className="w-full max-w-[36px] rounded-t-md transition-all duration-200"
                style={{ height: `${pct}%`, backgroundColor: bar.color }}
                title={`${bar.label}: ${bar.value}`}
              />
            </div>
          );
        })}
      </div>
      <div className="flex items-center gap-3 pt-1 border-t border-slate-100 dark:border-slate-800">
        {bars.map((bar) => (
          <span
            key={bar.label}
            className="flex-1 text-center text-xs text-slate-500 dark:text-slate-400 truncate"
          >
            {bar.label}
          </span>
        ))}
      </div>
    </div>
  );
}
