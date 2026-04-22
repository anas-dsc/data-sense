import * as XLSX from "xlsx";

export async function parseFile(file: File): Promise<{
  columns: string[];
  previewRows: Record<string, unknown>[];
  fullData: Record<string, unknown>[];
}> {
  const data = await file.arrayBuffer();
  const workbook = XLSX.read(data, { type: "array" });
  const sheetName = workbook.SheetNames[0];
  const sheet = workbook.Sheets[sheetName];
  const jsonData = XLSX.utils.sheet_to_json(sheet, { defval: null }) as Record<string, unknown>[];

  if (!jsonData || jsonData.length === 0) {
    throw new Error("Empty file or invalid format");
  }

  const columns = Object.keys(jsonData[0]);
  const previewRows = jsonData.slice(0, 10);
  return { columns, previewRows, fullData: jsonData };
}

