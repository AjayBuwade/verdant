import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  checkUnitCompatibility,
  getConfidenceTier,
  MAX_SCAN_FILE_BYTES,
  normalizeExtractedNumber,
  parseAndValidateExtractionResponse,
  validateDocumentMagicBytes,
  type PromptMetricDescriptor,
} from "../lib/supplier/extract-logic.ts";

const SAMPLE_METRICS: PromptMetricDescriptor[] = [
  {
    id: "m-elec",
    key: "electricity",
    name: "Electricity Consumption",
    unit: "kWh",
    allowedUnits: ["kWh"],
  },
  {
    id: "m-diesel",
    key: "diesel",
    name: "Diesel Consumption",
    unit: "litres",
    allowedUnits: ["litres"],
  },
  {
    id: "m-water",
    key: "water",
    name: "Water Consumption",
    unit: "m3",
    allowedUnits: ["m3"],
  },
  {
    id: "m-waste",
    key: "waste",
    name: "Waste Generated",
    unit: "kg",
    allowedUnits: ["kg", "tonnes"],
  },
];

describe("validateDocumentMagicBytes", () => {
  it("accepts valid PDF, PNG, and JPEG magic bytes", () => {
    const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]);
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

    assert.deepEqual(validateDocumentMagicBytes(pdf, "application/pdf"), {
      ok: true,
      mediaType: "application/pdf",
      kind: "pdf",
    });
    assert.deepEqual(validateDocumentMagicBytes(png, "image/png"), {
      ok: true,
      mediaType: "image/png",
      kind: "image",
    });
    assert.deepEqual(validateDocumentMagicBytes(jpg, "image/jpeg"), {
      ok: true,
      mediaType: "image/jpeg",
      kind: "image",
    });
  });

  it("rejects empty, oversized, and non-PDF/image content", () => {
    assert.equal(validateDocumentMagicBytes(new Uint8Array([])).ok, false);

    const fakePdf = new TextEncoder().encode("<html>not a pdf</html>");
    const invalidRes = validateDocumentMagicBytes(fakePdf, "application/pdf");
    assert.equal(invalidRes.ok, false);
    if (!invalidRes.ok) assert.equal(invalidRes.code, "INVALID_FILE_TYPE");

    const huge = new Uint8Array(MAX_SCAN_FILE_BYTES + 1);
    huge.set([0xff, 0xd8, 0xff], 0);
    const largeRes = validateDocumentMagicBytes(huge, "image/jpeg");
    assert.equal(largeRes.ok, false);
    if (!largeRes.ok) assert.equal(largeRes.code, "FILE_TOO_LARGE");
  });
});

describe("normalizeExtractedNumber", () => {
  it("normalizes safe thousand and decimal formats", () => {
    assert.deepEqual(normalizeExtractedNumber("12,000"), {
      value: 12000,
      ambiguous: false,
      warning: null,
    });
    assert.deepEqual(normalizeExtractedNumber("12 000"), {
      value: 12000,
      ambiguous: false,
      warning: null,
    });
    assert.deepEqual(normalizeExtractedNumber("1,234.56"), {
      value: 1234.56,
      ambiguous: false,
      warning: null,
    });
    assert.deepEqual(normalizeExtractedNumber("1.234,56"), {
      value: 1234.56,
      ambiguous: false,
      warning: null,
    });
    assert.deepEqual(normalizeExtractedNumber("12,5"), {
      value: 12.5,
      ambiguous: false,
      warning: null,
    });
  });

  it("flags ambiguous single-dot 3-digit numbers like '12.000' without guessing", () => {
    const res = normalizeExtractedNumber("12.000");
    assert.equal(res.value, null);
    assert.equal(res.ambiguous, true);
    assert.ok(res.warning);
  });

  it("rejects negative and non-finite values", () => {
    assert.equal(normalizeExtractedNumber(-50).value, null);
    assert.equal(normalizeExtractedNumber(Number.POSITIVE_INFINITY).value, null);
    assert.equal(normalizeExtractedNumber("not-a-number").value, null);
  });
});

describe("checkUnitCompatibility", () => {
  it("matches equivalent unit spellings case-insensitively", () => {
    assert.deepEqual(checkUnitCompatibility("L", ["litres"]), {
      matchedAllowedUnit: "litres",
      unitMismatch: false,
      message: null,
    });
    assert.deepEqual(checkUnitCompatibility("Liters", ["litres"]), {
      matchedAllowedUnit: "litres",
      unitMismatch: false,
      message: null,
    });
    assert.deepEqual(checkUnitCompatibility("m³", ["m3"]), {
      matchedAllowedUnit: "m3",
      unitMismatch: false,
      message: null,
    });
    assert.deepEqual(checkUnitCompatibility("kwh", ["kWh"]), {
      matchedAllowedUnit: "kWh",
      unitMismatch: false,
      message: null,
    });
  });

  it("flags unit mismatch without silently converting", () => {
    const res = checkUnitCompatibility("MWh", ["kWh"]);
    assert.equal(res.unitMismatch, true);
    assert.equal(res.matchedAllowedUnit, null);
    assert.ok(res.message?.includes("MWh"));
  });
});

describe("getConfidenceTier", () => {
  it("maps confidence thresholds accurately", () => {
    assert.equal(getConfidenceTier(0.95), "high");
    assert.equal(getConfidenceTier(0.8), "high");
    assert.equal(getConfidenceTier(0.79), "medium");
    assert.equal(getConfidenceTier(0.5), "medium");
    assert.equal(getConfidenceTier(0.49), "low");
    assert.equal(getConfidenceTier(0), "low");
  });
});

describe("parseAndValidateExtractionResponse", () => {
  it("strips markdown fences, drops unknown keys, and validates metrics", () => {
    const raw = [
      "```json",
      JSON.stringify({
        document_type: "electricity_bill",
        extra_ignored: "should be dropped",
        extractions: [
          {
            metric_key: "electricity",
            value: "15,400",
            unit: "KWH",
            confidence: 0.92,
            source_note: "Page 1 metered total",
            alternatives: [],
            rogue_field: true,
          },
          {
            metric_key: "unknown_metric",
            value: 999,
            unit: "foo",
            confidence: 0.99,
            source_note: "Ignored",
            alternatives: [],
          },
        ],
        warnings: [],
      }),
      "```",
    ].join("\n");

    const result = parseAndValidateExtractionResponse(raw, SAMPLE_METRICS);
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.data.extractions.length, 1);
      const item = result.data.extractions[0];
      assert.equal(item.metric_key, "electricity");
      assert.equal(item.value, 15400);
      assert.equal(item.suggested_unit, "kWh");
      assert.equal(item.confidence_tier, "high");
      assert.equal(item.unit_mismatch, false);
    }
  });

  it("lowers confidence and adds warnings on unit mismatch, alternatives, and ambiguity", () => {
    const raw = JSON.stringify({
      document_type: "utility_report",
      extractions: [
        {
          metric_key: "electricity",
          value: 24,
          unit: "MWh",
          confidence: 0.95,
          source_note: "Page 2 summary",
          alternatives: [22],
        },
        {
          metric_key: "water",
          value: "12.000",
          unit: "m³",
          confidence: 0.9,
          source_note: "Page 2 meter",
          alternatives: [],
        },
      ],
      warnings: [],
    });

    const result = parseAndValidateExtractionResponse(raw, SAMPLE_METRICS);
    assert.equal(result.ok, true);
    if (result.ok) {
      const elec = result.data.extractions.find((e) => e.metric_key === "electricity");
      const water = result.data.extractions.find((e) => e.metric_key === "water");
      assert.ok(elec);
      assert.equal(elec.unit_mismatch, true);
      assert.equal(elec.confidence_tier, "low");
      assert.deepEqual(elec.alternatives, [22]);

      assert.ok(water);
      assert.equal(water.value, null);
      assert.equal(water.confidence_tier, "low");
      assert.ok(water.warnings.length > 0);
    }
  });

  it("returns MALFORMED_RESPONSE on invalid JSON", () => {
    const result = parseAndValidateExtractionResponse("not json at all", SAMPLE_METRICS);
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.code, "MALFORMED_RESPONSE");
  });
});
