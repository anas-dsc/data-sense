import { apiClient } from "./apiClient";

export type DbConnectionPayload = {
  type: "postgresql" | "mysql" | "sqlserver";
  host: string;
  database: string;
  username: string;
  password: string;
};

export type TablePreviewData = {
  columns: string[];
  rows: Record<string, unknown>[];
  row_count: number;
};

/** POST /connect-db — validate connection and list tables. */
export async function connectDatabase(payload: DbConnectionPayload): Promise<string[]> {
  const res = await apiClient.post<{ tables: string[] }>("/connect-db", payload);
  return res.data.tables;
}

/** POST /fetch-table — preview up to 100 rows (UI only). */
export async function fetchTableData(
  connection: DbConnectionPayload,
  table: string
): Promise<TablePreviewData> {
  const res = await apiClient.post<TablePreviewData>("/fetch-table", {
    connection,
    table,
  });
  return res.data;
}

/** POST /fetch-table-full — up to MAX_ANALYSIS_ROWS for validation (full dataset). */
export async function fetchTableFullData(
  connection: DbConnectionPayload,
  table: string
): Promise<TablePreviewData> {
  const res = await apiClient.post<TablePreviewData>("/fetch-table-full", {
    connection,
    table,
  });
  return res.data;
}

/** POST /replace-table-data — replace all table rows with cleaned fullData (same columns). */
export async function replaceTableData(
  connection: DbConnectionPayload,
  table: string,
  columns: string[],
  rows: Record<string, unknown>[]
): Promise<{ row_count: number }> {
  const res = await apiClient.post<{ row_count: number }>("/replace-table-data", {
    connection,
    table,
    columns,
    rows,
  });
  return res.data;
}
