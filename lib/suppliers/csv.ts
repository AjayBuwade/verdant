import Papa from "papaparse";
import { z } from "zod";

export const supplierInputSchema = z.object({
  name: z.string().trim().min(2, "Supplier name is required"),
  code: z
    .string()
    .trim()
    .min(2, "Supplier code is required")
    .max(40, "Supplier code must be 40 characters or fewer")
    .regex(/^[A-Za-z0-9_-]+$/, "Use only letters, numbers, hyphens, or underscores"),
  industry: z.string().trim().optional(),
  country: z.string().trim().optional(),
  city: z.string().trim().optional(),
  contact_person: z.string().trim().optional(),
  contact_email: z
    .string()
    .trim()
    .email("Invalid contact email")
    .optional()
    .or(z.literal("")),
  phone: z.string().trim().optional(),
});

export type ValidatedSupplierInput = z.infer<typeof supplierInputSchema>;

export interface CsvInvalidRow {
  rowNumber: number;
  raw: Record<string, string>;
  errors: string[];
}

export interface CsvParseSummary {
  validRows: ValidatedSupplierInput[];
  invalidRows: CsvInvalidRow[];
  missingRequiredHeaders: string[];
  totalRows: number;
}

const HEADER_ALIASES: Record<keyof ValidatedSupplierInput, string[]> = {
  name: ["name", "supplier_name", "supplier", "company_name"],
  code: ["code", "supplier_code", "vendor_code", "id_code"],
  industry: ["industry", "sector"],
  country: ["country"],
  city: ["city", "location"],
  contact_person: ["contact_person", "contact_name", "contact", "primary_contact"],
  contact_email: ["contact_email", "email", "supplier_email"],
  phone: ["phone", "phone_number", "telephone", "mobile"],
};

function normalizeHeader(header: string): string {
  return header.trim().toLowerCase().replace(/[\s-]+/g, "_");
}

function getField(row: Record<string, string>, field: keyof ValidatedSupplierInput): string {
  const aliases = HEADER_ALIASES[field];
  for (const [key, value] of Object.entries(row)) {
    if (aliases.includes(normalizeHeader(key))) {
      return (value ?? "").trim();
    }
  }
  return "";
}

export function parseSuppliersCsv(
  csvText: string,
  existingCodes: Set<string>,
): CsvParseSummary {
  const parsed = Papa.parse<Record<string, string>>(csvText, {
    header: true,
    skipEmptyLines: "greedy",
  });

  const headers = (parsed.meta.fields ?? []).map(normalizeHeader);
  const hasNameHeader = HEADER_ALIASES.name.some((a) => headers.includes(a));
  const hasCodeHeader = HEADER_ALIASES.code.some((a) => headers.includes(a));
  const missingRequiredHeaders: string[] = [];
  if (!hasNameHeader) missingRequiredHeaders.push("supplier_name (or name)");
  if (!hasCodeHeader) missingRequiredHeaders.push("supplier_code (or code)");

  if (missingRequiredHeaders.length > 0) {
    return {
      validRows: [],
      invalidRows: [],
      missingRequiredHeaders,
      totalRows: parsed.data.length,
    };
  }

  const seenCodes = new Set<string>();
  const validRows: ValidatedSupplierInput[] = [];
  const invalidRows: CsvInvalidRow[] = [];

  parsed.data.forEach((raw, index) => {
    const rowNumber = index + 2; // +1 for 1-based indexing, +1 for header row
    const candidate = {
      name: getField(raw, "name"),
      code: getField(raw, "code").toUpperCase(),
      industry: getField(raw, "industry"),
      country: getField(raw, "country"),
      city: getField(raw, "city"),
      contact_person: getField(raw, "contact_person"),
      contact_email: getField(raw, "contact_email"),
      phone: getField(raw, "phone"),
    };

    const result = supplierInputSchema.safeParse(candidate);
    const errors: string[] = [];
    if (!result.success) {
      errors.push(...result.error.issues.map((issue) => issue.message));
    }

    if (candidate.code) {
      const normalizedCode = candidate.code.toUpperCase();
      if (existingCodes.has(normalizedCode)) {
        errors.push(`Duplicate supplier code "${normalizedCode}" already exists in organization`);
      } else if (seenCodes.has(normalizedCode)) {
        errors.push(`Duplicate supplier code "${normalizedCode}" in CSV`);
      } else if (errors.length === 0) {
        seenCodes.add(normalizedCode);
      }
    }

    if (errors.length > 0) {
      invalidRows.push({ rowNumber, raw, errors });
    } else if (result.success) {
      validRows.push({ ...result.data, code: result.data.code.toUpperCase() });
    }
  });

  return {
    validRows,
    invalidRows,
    missingRequiredHeaders: [],
    totalRows: parsed.data.length,
  };
}

export function buildErrorReportCsv(invalidRows: CsvInvalidRow[]): string {
  const rows = invalidRows.map((item) => ({
    row_number: item.rowNumber,
    supplier_name: getField(item.raw, "name"),
    supplier_code: getField(item.raw, "code"),
    contact_email: getField(item.raw, "contact_email"),
    errors: item.errors.join("; "),
  }));
  return Papa.unparse(rows);
}

export function buildSampleSuppliersCsv(): string {
  return Papa.unparse([
    {
      supplier_name: "Narmada Steel Works",
      supplier_code: "SUP-001",
      industry: "Metals",
      country: "India",
      city: "Bhopal",
      contact_person: "Rohan Mehta",
      contact_email: "rohan@narmadasteel.example",
      phone: "+91 98200 11223",
    },
    {
      supplier_name: "Sahyadri Packaging",
      supplier_code: "SUP-002",
      industry: "Packaging",
      country: "India",
      city: "Pune",
      contact_person: "Priya Nair",
      contact_email: "priya@sahyadripack.example",
      phone: "+91 98200 44556",
    },
  ]);
}
