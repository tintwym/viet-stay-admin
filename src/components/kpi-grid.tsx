"use client";

type Kpi = {
  id: string;
  label: string;
  value: number;
  hint: string;
  active?: boolean;
  onClick?: () => void;
};

export function KpiGrid({ items }: { items: Kpi[] }) {
  return (
    <section className="admin-rise grid grid-cols-2 gap-3 xl:grid-cols-4">
      {items.map((item) => {
        const className = `admin-kpi-tile relative overflow-hidden px-4 py-4 text-left transition ${
          item.active
            ? "bg-[color-mix(in_oklab,var(--jade)_10%,white)]"
            : "hover:bg-[color-mix(in_oklab,var(--mist)_40%,white)]"
        } ${item.onClick ? "cursor-pointer" : ""}`;

        if (item.onClick) {
          return (
            <button key={item.id} type="button" onClick={item.onClick} className={className}>
              <KpiBody item={item} />
            </button>
          );
        }

        return (
          <div key={item.id} className={className}>
            <KpiBody item={item} />
          </div>
        );
      })}
    </section>
  );
}

function KpiBody({ item }: { item: Kpi }) {
  return (
    <>
      {item.active ? (
        <span
          className="absolute inset-x-4 bottom-0 h-0.5 rounded-full bg-[var(--jade)]"
          aria-hidden
        />
      ) : null}
      <p className="admin-meta">{item.label}</p>
      <p className="mt-2 font-[family-name:var(--font-display),serif] text-[2.15rem] leading-none tabular-nums text-[var(--jade-deep)]">
        {item.value}
      </p>
      <p className="mt-2 text-xs text-[var(--ink-soft)]">{item.hint}</p>
    </>
  );
}
