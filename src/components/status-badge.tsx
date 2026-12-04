import { STATUS_STYLE } from "@/lib/format";
import type { BookingStatus } from "@/lib/api";

export function StatusBadge({ status }: { status: BookingStatus }) {
  return (
    <span
      className={`inline-flex rounded-md px-2 py-0.5 text-[11px] font-semibold capitalize ${STATUS_STYLE[status]}`}
    >
      {status}
    </span>
  );
}
