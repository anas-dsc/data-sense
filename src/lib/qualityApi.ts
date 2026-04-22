/**
 * Adaptive data quality assessment API (Flask).
 */

import { ApiError, apiClient, getApiBaseUrl } from "./apiClient";
import type { DbConnectionPayload } from "./dbApi";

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

export type QualityReport = {
  summary: {
    rows: number;
    columns: number;
    quality_score: number;
    sample_note?: string | null;
  };
  sample_preview?: {
    columns: string[];
    rows: Record<string, unknown>[];
  };
  insights: string[];
  columns: Record<
    string,
    {
      type: string;
      missing: number;
      missing_pct: number;
      outliers: number;
    }
  >;
  score: {
    quality_score: number;
    weights: Record<string, number>;
    components: Record<string, number>;
  };
  metrics?: unknown;
  anomaly_detection?: unknown;
  anomalies?: { row_index: number; preview: Record<string, unknown> }[];
};

type ApiSuccess = { success: true; message: string; data: QualityReport };

export type UploadPreviewData = {
  columns: string[];
  rows: Record<string, unknown>[];
  row_count: number;
};

type PreviewSuccess = { success: true; message: string; data: UploadPreviewData };

export async function analyzeQualityUpload(file: File): Promise<QualityReport> {
  const form = new FormData();
  form.append("file", file);
  let res: Response;
  try {
    res = await fetch(joinUrl("/analyze-quality/upload"), {
      method: "POST",
      body: form,
    });
  } catch (cause) {
    throw new ApiError("Cannot reach the quality API.", 0, cause);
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
  throw new ApiError("Invalid response from quality API.", res.status, json);
}

export async function previewUpload(file: File): Promise<UploadPreviewData> {
  const form = new FormData();
  form.append("file", file);
  let res: Response;
  try {
    res = await fetch(joinUrl("/analyze-quality/preview-upload"), {
      method: "POST",
      body: form,
    });
  } catch (cause) {
    throw new ApiError("Cannot reach the quality API.", 0, cause);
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
    return (json as PreviewSuccess).data;
  }
  throw new ApiError("Invalid response from preview API.", res.status, json);
}

export async function analyzeQualityTable(connection: DbConnectionPayload, table: string): Promise<QualityReport> {
  const res = await apiClient.post<QualityReport>("/analyze-quality/table", { connection, table });
  return res.data;
}
