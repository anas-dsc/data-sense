import { memo } from "react";

function cellValue(v: unknown): string {
  if (v === null || v === undefined) return "—";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

type Props = {
  columns: string[];
  rows: Record<string, unknown>[];
};

export const TableDataPreview = memo(function TableDataPreview({ columns, rows }: Props) {
  return (
    <div className="overflow-hidden rounded-xl border border-white/[0.08] bg-black/20 shadow-inner">
      <div className="max-h-[min(420px,55vh)] overflow-auto">
        <table className="min-w-full border-collapse text-left text-[13px]">
          <thead className="sticky top-0 z-10">
            <tr className="border-b border-white/[0.08] bg-[#0a1a32]/95 backdrop-blur-md">
              {columns.map((col) => (
                <th
                  key={col}
                  className="whitespace-nowrap px-3 py-2.5 font-semibold text-[#E2E8F0] first:pl-4 last:pr-4"
                >
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, ri) => (
              <tr
                key={ri}
                className="border-b border-white/[0.04] transition-colors duration-150 hover:bg-[#1E88E5]/10"
              >
                {columns.map((col) => (
                  <td
                    key={`${ri}-${col}`}
                    className="max-w-[240px] truncate px-3 py-2 text-[#A0AEC0] first:pl-4 last:pr-4"
                    title={cellValue(row[col])}
                  >
                    {cellValue(row[col])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="border-t border-white/[0.06] px-4 py-2 text-center text-[12px] text-[#A0AEC0]/90">
        Showing {rows.length} row{rows.length === 1 ? "" : "s"} (preview limit 100)
      </p>
    </div>
  );
});
