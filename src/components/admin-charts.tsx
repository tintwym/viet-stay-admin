"use client";

type SeriesPoint = { label: string; value: number; color?: string };
type LineSeries = { key: string; label: string; color: string; values: number[] };

export function LineDualChart({
  labels,
  series,
  height = 180,
}: {
  labels: string[];
  series: LineSeries[];
  height?: number;
}) {
  const width = 640;
  const pad = { top: 12, right: 12, bottom: 28, left: 36 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const max = Math.max(
    1,
    ...series.flatMap((s) => s.values),
  );
  const n = Math.max(labels.length, 1);

  function xAt(i: number) {
    if (n === 1) return pad.left + innerW / 2;
    return pad.left + (i / (n - 1)) * innerW;
  }

  function yAt(v: number) {
    return pad.top + innerH - (v / max) * innerH;
  }

  function pathFor(values: number[]) {
    if (values.length === 0) return "";
    return values
      .map((v, i) => `${i === 0 ? "M" : "L"} ${xAt(i).toFixed(1)} ${yAt(v).toFixed(1)}`)
      .join(" ");
  }

  const tickIdx =
    n <= 7
      ? labels.map((_, i) => i)
      : [0, Math.floor((n - 1) / 2), n - 1].filter(
          (v, i, arr) => arr.indexOf(v) === i,
        );

  return (
    <div className="w-full">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-auto w-full"
        role="img"
        aria-label="Volume chart"
      >
        {[0, 0.5, 1].map((t) => {
          const y = yAt(max * t);
          return (
            <g key={t}>
              <line
                x1={pad.left}
                x2={width - pad.right}
                y1={y}
                y2={y}
                stroke="var(--line)"
                strokeWidth={1}
              />
              <text
                x={pad.left - 8}
                y={y + 3}
                textAnchor="end"
                className="fill-[var(--ink-soft)]"
                style={{ fontSize: 10 }}
              >
                {Math.round(max * t)}
              </text>
            </g>
          );
        })}
        {series.map((s) => (
          <path
            key={s.key}
            d={pathFor(s.values)}
            fill="none"
            stroke={s.color}
            strokeWidth={2.25}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ))}
        {series.map((s) =>
          s.values.map((v, i) => (
            <circle
              key={`${s.key}-${i}`}
              cx={xAt(i)}
              cy={yAt(v)}
              r={n > 40 ? 0 : 2.5}
              fill={s.color}
            >
              <title>{`${labels[i]} · ${s.label}: ${v}`}</title>
            </circle>
          )),
        )}
        {tickIdx.map((i) => (
          <text
            key={i}
            x={xAt(i)}
            y={height - 8}
            textAnchor="middle"
            className="fill-[var(--ink-soft)]"
            style={{ fontSize: 10 }}
          >
            {formatTick(labels[i] ?? "")}
          </text>
        ))}
      </svg>
      <div className="mt-1 flex flex-wrap gap-4 text-[10px] tracking-wide text-[var(--ink-soft)] uppercase">
        {series.map((s) => (
          <span key={s.key} className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full" style={{ background: s.color }} aria-hidden />
            {s.label}
          </span>
        ))}
      </div>
    </div>
  );
}

export function HorizontalBars({
  items,
  emptyLabel = "No data",
}: {
  items: SeriesPoint[];
  emptyLabel?: string;
}) {
  const max = Math.max(1, ...items.map((i) => i.value));
  if (items.length === 0) {
    return <p className="py-6 text-sm text-[var(--ink-soft)]">{emptyLabel}</p>;
  }
  return (
    <ul className="space-y-3">
      {items.map((item) => {
        const pct = Math.max(item.value > 0 ? 6 : 0, Math.round((item.value / max) * 100));
        return (
          <li key={item.label}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 truncate text-[var(--ink)]">{item.label}</span>
              <span className="tabular-nums font-medium text-[var(--jade-deep)]">{item.value}</span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[var(--mist-deep)]">
              <div
                className="h-full rounded-full transition-[width] duration-500"
                style={{
                  width: `${pct}%`,
                  background:
                    item.color ??
                    "color-mix(in oklab, var(--jade) 75%, var(--lantern))",
                }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function FunnelBars({
  steps,
}: {
  steps: { key: string; label: string; value: number; hint?: string }[];
}) {
  const max = Math.max(1, ...steps.map((s) => s.value));
  return (
    <div className="space-y-3">
      {steps.map((step, index) => {
        const width = Math.max(12, Math.round((step.value / max) * 100));
        return (
          <div key={step.key} className="grid grid-cols-[7.5rem_minmax(0,1fr)_auto] items-center gap-3">
            <p className="text-sm text-[var(--ink-soft)]">{step.label}</p>
            <div className="h-8 overflow-hidden rounded-lg bg-[var(--mist-deep)]">
              <div
                className="flex h-full items-center rounded-lg px-3 text-xs font-semibold text-white transition-[width] duration-500"
                style={{
                  width: `${width}%`,
                  background: `color-mix(in oklab, var(--jade) ${88 - index * 14}%, var(--lantern))`,
                  minWidth: step.value > 0 ? "2.5rem" : 0,
                }}
              >
                {step.value > 0 ? step.value : null}
              </div>
            </div>
            <p className="w-14 text-right text-xs tabular-nums text-[var(--ink-soft)]">
              {step.hint ?? ""}
            </p>
          </div>
        );
      })}
    </div>
  );
}

/** Donut for status / mix breakdowns (ported from AI Studio dashboard pattern). */
export function DonutPieChart({
  items,
  emptyLabel = "No data",
  size = 168,
}: {
  items: SeriesPoint[];
  emptyLabel?: string;
  size?: number;
}) {
  const total = items.reduce((sum, item) => sum + Math.max(0, item.value), 0);
  if (total <= 0) {
    return <p className="py-6 text-sm text-[var(--ink-soft)]">{emptyLabel}</p>;
  }

  const cx = size / 2;
  const cy = size / 2;
  const radius = size * 0.36;
  const stroke = size * 0.14;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  const palette = [
    "var(--jade)",
    "var(--lantern)",
    "color-mix(in oklab, var(--lagoon) 70%, white)",
    "color-mix(in oklab, var(--jade-deep) 55%, white)",
  ];

  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-center sm:gap-6">
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="shrink-0"
        role="img"
        aria-label="Distribution chart"
      >
        <circle
          cx={cx}
          cy={cy}
          r={radius}
          fill="none"
          stroke="var(--mist-deep)"
          strokeWidth={stroke}
        />
        {items.map((item, index) => {
          if (item.value <= 0) return null;
          const length = (item.value / total) * circumference;
          const el = (
            <circle
              key={item.label}
              cx={cx}
              cy={cy}
              r={radius}
              fill="none"
              stroke={item.color ?? palette[index % palette.length]}
              strokeWidth={stroke}
              strokeDasharray={`${length} ${circumference - length}`}
              strokeDashoffset={-offset}
              strokeLinecap="butt"
              transform={`rotate(-90 ${cx} ${cy})`}
            >
              <title>{`${item.label}: ${item.value}`}</title>
            </circle>
          );
          offset += length;
          return el;
        })}
        <text
          x={cx}
          y={cy - 4}
          textAnchor="middle"
          className="fill-[var(--jade-deep)]"
          style={{ fontSize: 22, fontWeight: 600 }}
        >
          {total}
        </text>
        <text
          x={cx}
          y={cy + 14}
          textAnchor="middle"
          className="fill-[var(--ink-soft)]"
          style={{ fontSize: 10 }}
        >
          total
        </text>
      </svg>
      <ul className="w-full space-y-2 text-sm">
        {items
          .filter((item) => item.value > 0)
          .map((item, index) => (
            <li key={item.label} className="flex items-center justify-between gap-3">
              <span className="inline-flex min-w-0 items-center gap-2 truncate text-[var(--ink)]">
                <span
                  className="size-2.5 shrink-0 rounded-full"
                  style={{ background: item.color ?? palette[index % palette.length] }}
                  aria-hidden
                />
                {item.label}
              </span>
              <span className="tabular-nums font-medium text-[var(--jade-deep)]">
                {item.value}
                <span className="ml-1 text-xs font-normal text-[var(--ink-soft)]">
                  ({Math.round((item.value / total) * 100)}%)
                </span>
              </span>
            </li>
          ))}
      </ul>
    </div>
  );
}

function formatTick(iso: string) {
  if (!iso) return "";
  const m = iso.match(/^\d{4}-(\d{2})-(\d{2})/);
  if (!m) return iso.slice(5);
  return `${m[1]}/${m[2]}`;
}
