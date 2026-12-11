"use client";

import { formatWhen } from "@/lib/format";
import { adminCopy } from "@/lib/ui-copy";
import type { AdminAuditEntry } from "@/lib/api";

export function AuditLogPanel({ entries }: { entries: AdminAuditEntry[] }) {
  return (
    <section className="admin-panel overflow-hidden">
      <div className="admin-panel-head">
        <h2 className="font-[family-name:var(--font-display),serif] text-xl text-[var(--jade-deep)]">
          {adminCopy.auditTitle}
        </h2>
        <p className="mt-1 text-sm text-[var(--ink-soft)]">{adminCopy.auditHint}</p>
      </div>
      {entries.length === 0 ? (
        <p className="px-5 py-8 text-sm text-[var(--ink-soft)]">{adminCopy.auditEmpty}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-[var(--line)] bg-[var(--mist)]/80 text-[11px] tracking-[0.08em] text-[var(--ink-soft)] uppercase">
              <tr>
                <th className="px-4 py-3 font-medium">{adminCopy.auditColWhen}</th>
                <th className="px-4 py-3 font-medium">{adminCopy.auditColWho}</th>
                <th className="px-4 py-3 font-medium">{adminCopy.auditColAction}</th>
                <th className="px-4 py-3 font-medium">{adminCopy.auditColEntity}</th>
                <th className="px-4 py-3 font-medium">{adminCopy.auditColDetail}</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((row) => (
                <tr key={row.id} className="border-b border-[var(--line)] last:border-b-0">
                  <td className="whitespace-nowrap px-4 py-2.5 text-xs text-[var(--ink-soft)]">
                    {formatWhen(row.createdAt)}
                  </td>
                  <td className="px-4 py-2.5">
                    <span className="block text-[var(--ink)]">{row.adminEmail}</span>
                    <span className="text-xs text-[var(--ink-soft)]">{row.adminRole}</span>
                  </td>
                  <td className="px-4 py-2.5 font-mono text-xs text-[var(--ink)]">{row.action}</td>
                  <td className="px-4 py-2.5 text-xs">
                    <span className="text-[var(--ink-soft)]">{row.entityType}</span>
                    <span className="mt-0.5 block font-mono text-[var(--ink)]">{row.entityId}</span>
                  </td>
                  <td
                    className="max-w-[min(14rem,30vw)] px-4 py-2.5 text-xs text-[var(--ink-soft)]"
                    title={row.detail ?? undefined}
                  >
                    <span className="line-clamp-2 break-words">{row.detail ?? "—"}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}