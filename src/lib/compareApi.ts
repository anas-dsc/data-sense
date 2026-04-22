/**
 * Full compare pipeline (schema + drift + dual quality) — multipart POST to Flask.
 */

import { ApiError, getApiBaseUrl } from "./apiClient";
import type { DbConnectionPayload } from "./dbApi";
import type { QualityReport } from "./qualityApi";

function joinUrl(path: string): string {
  const base = getApiBaseUrl();
  const p = path.startsWith("/") ? path : `/${path}`;
  if (base) return `${base}${p}`;
  return `/api${p}`;
}

async function parseBody(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

export type CompareSidePayload =
  | { mode: "upload"; file: File }
  | { mode: "database"; connection: DbConnectionPayload; table: string };

export type CompareReport = {
  schema: {
    only_in_a: string[];
    only_in_b: string[];
    common_columns: string[];
    counts: { columns_a: number; columns_b: number; common: number };
  };
  drift: {
    columns: Record<
      string,
      {
        type?: string;
        drift_signal?: number;
        ks_statistic?: number;
        p_value?: number | null;
        total_variation_distance?: number;
        note?: string;
      }
    >;
    summary: { common_columns?: number; mean_drift_signal?: number };
  };
  quality_a: QualityReport;
  quality_b: QualityReport;
  summary: {
    quality_score_a: number;
    quality_score_b: number;
    quality_gap: number;
    mean_drift_signal: number;
  };
  insights: string[];
};

type ApiSuccess = { success: true; message: string; data: CompareReport };

export async function runCompareQuality(sideA: CompareSidePayload, sideB: CompareSidePayload): Promise<CompareReport> {
  const form = new FormData();
  form.append("a_mode", sideA.mode);
  form.append("b_mode", sideB.mode);
  if (sideA.mode === "upload") {
    form.append("a_file", sideA.file);
  } else {
    form.append("a_connection", JSON.stringify(sideA.connection));
    form.append("a_table", sideA.table);
  }
  if (sideB.mode === "upload") {
    form.append("b_file", sideB.file);
  } else {
    form.append("b_connection", JSON.stringify(sideB.connection));
    form.append("b_table", sideB.table);
  }

  let res: Response;
  try {
    res = await fetch(joinUrl("/compare-quality"), {
      method: "POST",
      body: form,
    });
  } catch (cause) {
    throw new ApiError("Cannot reach the compare API.", 0, cause);
  }

  const json = await parseBody(res);
  if (!res.ok) {
    const msg =
      json && typeof json === "object" && "message" in json
        ? String((json as { message?: unknown }).message ?? res.statusText)
        : res.statusText;
    throw new ApiError(msg, res.status, json);
  }
  if (
    json &&
    typeof json === "object" &&
    "success" in json &&
    (json as { success?: boolean }).success === true &&
    "data" in json
  ) {
    return (json as ApiSuccess).data;
  }
  throw new ApiError("Invalid response from compare API.", res.status, json);
}
