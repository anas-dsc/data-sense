import { COLUMN_DATA_TYPES, ensureColumnConfig, type ColumnConfigMap, type ColumnDataType } from "./columnConfigTypes";

export function ColumnConfigurator({
  columns,
  selectedColumn,
  onSelectColumn,
  columnConfig,
  onChangeColumnConfig,
}: {
  columns: string[];
  selectedColumn: string | null;
  onSelectColumn: (column: string) => void;
  columnConfig: ColumnConfigMap;
  onChangeColumnConfig: (next: ColumnConfigMap) => void;
}) {
  if (columns.length === 0) return null;

  const active = selectedColumn && columns.includes(selectedColumn) ? selectedColumn : null;

  return (
    <section className="mt-4 rounded-xl border border-white/[0.08] bg-white/[0.02] p-4">
      <p className="text-[12px] font-semibold uppercase tracking-[0.18em] text-white/70">Columns</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {columns.map((c) => {
          const isActive = c === active;
          return (
            <button
              key={c}
              type="button"
              onClick={() => {
                onChangeColumnConfig(ensureColumnConfig(columnConfig, c));
                onSelectColumn(c);
              }}
              className={`max-w-full rounded-full border px-3 py-1.5 text-[13px] font-medium transition ${
                isActive
                  ? "border-[#42A5F5]/70 bg-[#1E88E5]/25 text-white shadow-[0_0_0_3px_rgba(66,165,245,0.15)]"
                  : "border-white/[0.10] bg-white/[0.03] text-[#A0AEC0] hover:bg-white/[0.06] hover:text-white"
              }`}
              title={c}
            >
              <span className="block max-w-[220px] truncate">{c}</span>
            </button>
          );
        })}
      </div>

      {active ? (
        <div className="mt-5 border-t border-white/[0.08] pt-4">
          <h3 className="text-[15px] font-semibold text-white">
            Column: <span className="text-[#42A5F5]">{active}</span>
          </h3>
          <p className="mt-1 text-[13px] text-[#A0AEC0]">Select the data type for this column.</p>

          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {COLUMN_DATA_TYPES.map((t) => {
              const checked = (columnConfig[active]?.data_type ?? "String") === t;
              return (
                <label
                  key={t}
                  className={`flex cursor-pointer items-center justify-between rounded-lg border px-3 py-2 text-[14px] transition ${
                    checked
                      ? "border-[#42A5F5]/60 bg-[#1E88E5]/15 text-white"
                      : "border-white/[0.10] bg-white/[0.02] text-[#A0AEC0] hover:bg-white/[0.05] hover:text-white"
                  }`}
                >
                  <span className="font-medium">{t}</span>
                  <input
                    type="radio"
                    name={`dtype-${active}`}
                    value={t}
                    checked={checked}
                    onChange={() => {
                      const cur = columnConfig[active] ?? { data_type: "String" as ColumnDataType, rules: {} };
                      const next: ColumnConfigMap = {
                        ...columnConfig,
                        [active]: { ...cur, data_type: t as ColumnDataType },
                      };
                      onChangeColumnConfig(next);
                    }}
                    className="h-4 w-4 accent-[#42A5F5]"
                  />
                </label>
              );
            })}
          </div>
        </div>
      ) : (
        <p className="mt-4 text-[13px] text-[#A0AEC0]">Select a column to configure its data type.</p>
      )}
    </section>
  );
}

