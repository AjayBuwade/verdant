import { z } from "zod";

export const MAX_SCAN_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

export type SupportedScanMediaType = "application/pdf" | "image/jpeg" | "image/png";

export type MagicBytesValidationResult =
  | {
      ok: true;
      mediaType: SupportedScanMediaType;
      kind: "pdf" | "image";
    }
  | {
      ok: false;
      code: "EMPTY_FILE" | "FILE_TOO_LARGE" | "INVALID_FILE_TYPE";
      message: string;
    };

/**
 * Validate uploaded bytes on the server using real file magic bytes (never trusting extension alone).
 */
export function validateDocumentMagicBytes(
  bytes: Uint8Array,
  declaredMime?: string | null,
): MagicBytesValidationResult {
  if (!bytes || bytes.byteLength === 0) {
    return {
      ok: false,
      code: "EMPTY_FILE",
      message: "The uploaded file is empty. Please upload a readable PDF, JPG, or PNG file.",
    };
  }

  if (bytes.byteLength > MAX_SCAN_FILE_BYTES) {
    return {
      ok: false,
      code: "FILE_TOO_LARGE",
      message: "File exceeds the 10 MB size limit. Compress or split the document and try again.",
    };
  }

  // PDF: "%PDF-" -> 0x25 0x50 0x44 0x46 0x2D
  const isPdf =
    bytes.length >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  const isPng =
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a;

  // JPEG: FF D8 FF
  const isJpeg =
    bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;

  if (isPdf) {
    if (declaredMime && declaredMime.startsWith("image/")) {
      return {
        ok: false,
        code: "INVALID_FILE_TYPE",
        message: "File content does not match declared image type.",
      };
    }
    return { ok: true, mediaType: "application/pdf", kind: "pdf" };
  }

  if (isPng) {
    return { ok: true, mediaType: "image/png", kind: "image" };
  }

  if (isJpeg) {
    return { ok: true, mediaType: "image/jpeg", kind: "image" };
  }

  return {
    ok: false,
    code: "INVALID_FILE_TYPE",
    message: "Only PDF, JPG, JPEG, and PNG files are supported.",
  };
}

export interface NumberNormalizationResult {
  value: number | null;
  ambiguous: boolean;
  warning: string | null;
}

/**
 * Normalize numeric strings like "12,000", "12 000", "1,234.56", "1.234,56" safely.
 * Never guesses ambiguous decimal separators such as "12.000" (could be 12 or 12,000);
 * instead returns null with ambiguous=true and a clear warning.
 */
export function normalizeExtractedNumber(raw: unknown): NumberNormalizationResult {
  if (raw === null || raw === undefined || raw === "") {
    return { value: null, ambiguous: false, warning: null };
  }

  if (typeof raw === "number") {
    if (!Number.isFinite(raw) || raw < 0) {
      return { value: null, ambiguous: false, warning: null };
    }
    return { value: raw, ambiguous: false, warning: null };
  }

  if (typeof raw !== "string") {
    return { value: null, ambiguous: false, warning: null };
  }

  // Collapse regular spaces and non-breaking spaces
  const trimmed = raw.replace(/[\s\u00A0]+/g, "").trim();
  if (!trimmed) {
    return { value: null, ambiguous: false, warning: null };
  }

  // Reject negative or non-numeric characters (allow digits, '.', ',')
  if (!/^\d[\d.,]*$/.test(trimmed)) {
    return { value: null, ambiguous: false, warning: null };
  }

  const hasComma = trimmed.includes(",");
  const hasDot = trimmed.includes(".");

  if (!hasComma && !hasDot) {
    const n = Number(trimmed);
    return Number.isFinite(n) && n >= 0
      ? { value: n, ambiguous: false, warning: null }
      : { value: null, ambiguous: false, warning: null };
  }

  // Both comma and dot present -> whichever appears last is the decimal separator
  if (hasComma && hasDot) {
    const lastComma = trimmed.lastIndexOf(",");
    const lastDot = trimmed.lastIndexOf(".");
    const normalized =
      lastComma > lastDot
        ? trimmed.replace(/\./g, "").replace(",", ".")
        : trimmed.replace(/,/g, "");
    const n = Number(normalized);
    return Number.isFinite(n) && n >= 0
      ? { value: n, ambiguous: false, warning: null }
      : { value: null, ambiguous: false, warning: null };
  }

  // Only commas
  if (hasComma) {
    const parts = trimmed.split(",");
    if (parts.length > 2) {
      // e.g. 1,234,567 -> thousands separator if every trailing group has 3 digits
      if (parts.slice(1).every((p) => p.length === 3)) {
        const n = Number(parts.join(""));
        return Number.isFinite(n) && n >= 0
          ? { value: n, ambiguous: false, warning: null }
          : { value: null, ambiguous: false, warning: null };
      }
      return {
        value: null,
        ambiguous: true,
        warning: `Ambiguous numeric format "${raw}" — please enter the value manually.`,
      };
    }

    // Single comma: "12,000" vs "12,5"
    const [head, tail] = parts;
    if (tail.length === 3 && head.length >= 1 && head.length <= 3) {
      // Standard English thousands grouping e.g. 12,000 or 1,250
      const n = Number(`${head}${tail}`);
      return Number.isFinite(n) && n >= 0
        ? { value: n, ambiguous: false, warning: null }
        : { value: null, ambiguous: false, warning: null };
    }
    if (tail.length === 1 || tail.length === 2) {
      // Decimal comma e.g. 12,5 or 12,50
      const n = Number(`${head}.${tail}`);
      return Number.isFinite(n) && n >= 0
        ? { value: n, ambiguous: false, warning: null }
        : { value: null, ambiguous: false, warning: null };
    }

    return {
      value: null,
      ambiguous: true,
      warning: `Ambiguous comma separator in "${raw}" — please verify the exact number.`,
    };
  }

  // Only dots
  const dotParts = trimmed.split(".");
  if (dotParts.length > 2) {
    // e.g. 1.234.567 -> European thousands separator
    if (dotParts.slice(1).every((p) => p.length === 3)) {
      const n = Number(dotParts.join(""));
      return Number.isFinite(n) && n >= 0
        ? { value: n, ambiguous: false, warning: null }
        : { value: null, ambiguous: false, warning: null };
    }
    return {
      value: null,
      ambiguous: true,
      warning: `Ambiguous numeric format "${raw}" — please enter the value manually.`,
    };
  }

  // Single dot: "12.000" (3 trailing digits) is ambiguous between 12 and 12,000!
  const [, dotTail] = dotParts;
  if (dotTail.length === 3) {
    return {
      value: null,
      ambiguous: true,
      warning: `Ambiguous separator in "${raw}" (could mean ${dotParts[0]} or ${dotParts.join(",")}). Please enter the exact value manually.`,
    };
  }

  const n = Number(trimmed);
  return Number.isFinite(n) && n >= 0
    ? { value: n, ambiguous: false, warning: null }
    : { value: null, ambiguous: false, warning: null };
}

const UNIT_ALIASES: Record<string, string> = {
  kwh: "kwh",
  "kw-h": "kwh",
  "kw h": "kwh",
  "kilowatt-hour": "kwh",
  "kilowatt-hours": "kwh",
  mwh: "mwh",
  "megawatt-hour": "mwh",
  "megawatt-hours": "mwh",
  l: "litres",
  ltr: "litres",
  ltrs: "litres",
  liter: "litres",
  liters: "litres",
  litre: "litres",
  litres: "litres",
  kl: "kilolitres",
  m3: "m3",
  "m³": "m3",
  cbm: "m3",
  "cubic meter": "m3",
  "cubic meters": "m3",
  "cubic metre": "m3",
  "cubic metres": "m3",
  kg: "kg",
  kgs: "kg",
  kilogram: "kg",
  kilograms: "kg",
  t: "tonnes",
  mt: "tonnes",
  tonne: "tonnes",
  tonnes: "tonnes",
  "metric ton": "tonnes",
  "metric tons": "tonnes",
  g: "g",
  mg: "mg",
};

export function normalizeUnitToken(unit: string | null | undefined): string {
  if (!unit) return "";
  const key = unit.trim().toLowerCase().replace(/\s+/g, " ");
  return UNIT_ALIASES[key] ?? key;
}

export interface UnitCheckResult {
  matchedAllowedUnit: string | null;
  unitMismatch: boolean;
  message: string | null;
}

/**
 * Compare extracted unit against a metric's allowed_units without silently converting values.
 */
export function checkUnitCompatibility(
  extractedUnit: string | null | undefined,
  allowedUnits: string[],
): UnitCheckResult {
  const cleaned = extractedUnit?.trim() ?? "";
  if (!cleaned) {
    return {
      matchedAllowedUnit: allowedUnits[0] ?? null,
      unitMismatch: false,
      message: null,
    };
  }

  const normalizedExtracted = normalizeUnitToken(cleaned);
  for (const allowed of allowedUnits) {
    if (normalizeUnitToken(allowed) === normalizedExtracted) {
      return {
        matchedAllowedUnit: allowed,
        unitMismatch: false,
        message: null,
      };
    }
  }

  return {
    matchedAllowedUnit: null,
    unitMismatch: true,
    message: `Extracted unit "${cleaned}" differs from allowed unit(s): ${allowedUnits.join(", ")}. Please verify or convert manually before confirming.`,
  };
}

export type ConfidenceTier = "high" | "medium" | "low";

export function getConfidenceTier(confidence: number): ConfidenceTier {
  if (confidence >= 0.8) return "high";
  if (confidence >= 0.5) return "medium";
  return "low";
}

export interface PromptMetricDescriptor {
  id: string;
  key: string;
  name: string;
  unit: string;
  allowedUnits: string[];
}

export interface SanitizedExtractionItem {
  metric_id: string;
  metric_key: string;
  metric_name: string;
  value: number | null;
  extracted_unit: string | null;
  suggested_unit: string;
  confidence: number;
  confidence_tier: ConfidenceTier;
  source_note: string;
  alternatives: number[];
  unit_mismatch: boolean;
  unit_mismatch_message: string | null;
  warnings: string[];
}

export interface SanitizedExtractionPayload {
  document_type: string;
  extractions: SanitizedExtractionItem[];
  warnings: string[];
}

const rawItemSchema = z
  .object({
    metric_key: z.string().trim().min(1),
    value: z.union([z.number(), z.string(), z.null()]).optional().default(null),
    unit: z.union([z.string(), z.null()]).optional().default(null),
    confidence: z.number().min(0).max(1).optional().default(0.5),
    source_note: z.string().optional().default(""),
    alternatives: z.array(z.union([z.number(), z.string()])).optional().default([]),
  })
  .strip();

const rawResponseSchema = z
  .object({
    document_type: z.string().trim().min(1).optional().default("utility_document"),
    extractions: z.array(rawItemSchema).optional().default([]),
    warnings: z.array(z.string()).optional().default([]),
  })
  .strip();

export function stripMarkdownJsonFences(text: string): string {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced && fenced[1]) {
    return fenced[1].trim();
  }
  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

/**
 * Parse, validate, and sanitize Claude's raw JSON response against allowed request metrics.
 * Drops unknown metric keys and extra fields, enforces non-negative finite numbers,
 * detects unit mismatches without silent conversion, and lowers confidence on ambiguity.
 */
export function parseAndValidateExtractionResponse(
  rawText: string,
  allowedMetrics: PromptMetricDescriptor[],
):
  | { ok: true; data: SanitizedExtractionPayload }
  | { ok: false; code: "MALFORMED_RESPONSE"; message: string } {
  const cleaned = stripMarkdownJsonFences(rawText);
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(cleaned);
  } catch {
    return {
      ok: false,
      code: "MALFORMED_RESPONSE",
      message: "The document scanner returned an unreadable response. Please fill values manually.",
    };
  }

  const parsed = rawResponseSchema.safeParse(parsedJson);
  if (!parsed.success) {
    return {
      ok: false,
      code: "MALFORMED_RESPONSE",
      message: "The extracted response structure was invalid. Please fill values manually.",
    };
  }

  const metricByKey = new Map(
    allowedMetrics.map((m) => [m.key.trim().toLowerCase(), m]),
  );

  const globalWarnings = [...parsed.data.warnings];
  const seenKeys = new Set<string>();
  const sanitizedItems: SanitizedExtractionItem[] = [];

  for (const item of parsed.data.extractions) {
    const keyLower = item.metric_key.trim().toLowerCase();
    const metric = metricByKey.get(keyLower);
    if (!metric || seenKeys.has(metric.key)) {
      continue;
    }
    seenKeys.add(metric.key);

    const itemWarnings: string[] = [];
    const normValue = normalizeExtractedNumber(item.value);
    let confidence = Math.max(0, Math.min(1, item.confidence));

    if (normValue.ambiguous) {
      confidence = Math.min(confidence, 0.45);
      if (normValue.warning) {
        itemWarnings.push(normValue.warning);
        globalWarnings.push(`${metric.name}: ${normValue.warning}`);
      }
    }

    const normalizedAlternatives = item.alternatives
      .map((alt) => normalizeExtractedNumber(alt).value)
      .filter((n): n is number => n !== null && n !== normValue.value);
    const uniqueAlternatives = Array.from(new Set(normalizedAlternatives));

    if (uniqueAlternatives.length > 0) {
      confidence = Math.min(confidence, 0.65);
      itemWarnings.push(
        `Multiple candidate values found (${uniqueAlternatives.join(", ")}). Verify the right figure.`,
      );
    }

    const unitCheck =
      normValue.value !== null
        ? checkUnitCompatibility(item.unit, metric.allowedUnits)
        : { matchedAllowedUnit: metric.unit, unitMismatch: false, message: null };

    if (unitCheck.unitMismatch && unitCheck.message) {
      confidence = Math.min(confidence, 0.45);
      itemWarnings.push(unitCheck.message);
      globalWarnings.push(`${metric.name}: ${unitCheck.message}`);
    }

    // Only keep suggestions that either found a value or have a specific warning
    if (normValue.value === null && itemWarnings.length === 0) {
      continue;
    }

    sanitizedItems.push({
      metric_id: metric.id,
      metric_key: metric.key,
      metric_name: metric.name,
      value: normValue.value,
      extracted_unit: item.unit?.trim() || null,
      suggested_unit: unitCheck.matchedAllowedUnit ?? metric.unit,
      confidence: Number(confidence.toFixed(2)),
      confidence_tier: getConfidenceTier(confidence),
      source_note: item.source_note?.trim() || "Extracted from uploaded document",
      alternatives: uniqueAlternatives,
      unit_mismatch: unitCheck.unitMismatch,
      unit_mismatch_message: unitCheck.message,
      warnings: itemWarnings,
    });
  }

  return {
    ok: true,
    data: {
      document_type: parsed.data.document_type,
      extractions: sanitizedItems,
      warnings: Array.from(new Set(globalWarnings)),
    },
  };
}
