"use client";
import Papa from "papaparse";
import { useMemo, useState } from "react";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { FormField, Select } from "@/components/ui/FormField";
import { Modal } from "@/components/ui/Modal";
import type { ApprovedSupplierReportRow } from "@/lib/calculations/reports-server";

const EXPORT_METRICS = [
  { key: "electricity", label: "Electricity Consumption (kWh)" },
  { key: "diesel", label: "Diesel Consumption (litres)" },
  { key: "petrol", label: "Petrol Consumption (litres)" },
  { key: "lpg", label: "LPG Consumption (kg)" },
  { key: "water", label: "Water Consumption (m³)" },
  { key: "waste", label: "Waste Generated (kg)" },
] as const;

type MetricKey = (typeof EXPORT_METRICS)[number]["key"];

export function CsvExportModal({
  open,
  onClose,
  rows,
}: {
  open: boolean;
  onClose: () => void;
  rows: ApprovedSupplierReportRow[];
}) {
  const [scope, setScope] = useState<"all" | "filtered">("all");
  const [selectedPeriod, setSelectedPeriod] = useState<string>("all");
  const [selectedSupplierIds, setSelectedSupplierIds] = useState<string[]>([]);
  const [selectedMetrics, setSelectedMetrics] = useState<MetricKey[]>(
    EXPORT_METRICS.map((m) => m.key),
  );

  const periods = useMemo(
    () => Array.from(new Set(rows.map((r) => r.reportingPeriod).filter(Boolean))),
    [rows],
  );

  const suppliers = useMemo(
    () =>
      Array.from(
        new Map(rows.map((r) => [r.supplierId, `${r.supplierName} (${r.supplierCode})`])).entries(),
      ).sort((a, b) => a[1].localeCompare(b[1])),
    [rows],
  );

  function toggleSupplier(id: string) {
    setSelectedSupplierIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

  function toggleMetric(key: MetricKey) {
    setSelectedMetrics((prev) =>
      prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key],
    );
  }

  const matchingRows = useMemo(() => {
    if (scope === "all") return rows;
    return rows.filter((r) => {
      if (selectedPeriod !== "all" && r.reportingPeriod !== selectedPeriod) return false;
      if (selectedSupplierIds.length > 0 && !selectedSupplierIds.includes(r.supplierId)) {
        return false;
      }
      return true;
    });
  }, [rows, scope, selectedPeriod, selectedSupplierIds]);

  function handleExport() {
    if (selectedMetrics.length === 0) {
      toast.error("Select at least one metric column to export.");
      return;
    }
    if (matchingRows.length === 0) {
      toast.error("No approved rows match your export selection.");
      return;
    }

    const metricSet = new Set(selectedMetrics);
    const formatted = matchingRows.map((r) => {
      const base: Record<string, string | number> = {
        "Supplier Name": r.supplierName,
        "Supplier Code": r.supplierCode,
        Industry: r.industry,
        "Reporting Period": r.reportingPeriod,
        "Verification Status": r.verificationStatus,
        "Approved Date": r.approvedDate,
      };
      if (metricSet.has("electricity")) base["Electricity Consumption (kWh)"] = r.electricityKwh ?? "";
      if (metricSet.has("diesel")) base["Diesel Consumption (litres)"] = r.dieselLitres ?? "";
      if (metricSet.has("petrol")) base["Petrol Consumption (litres)"] = r.petrolLitres ?? "";
      if (metricSet.has("lpg")) base["LPG Consumption (kg)"] = r.lpgKg ?? "";
      if (metricSet.has("water")) base["Water Consumption (m3)"] = r.waterM3 ?? "";
      if (metricSet.has("waste")) base["Waste Generated (kg)"] = r.wasteKg ?? "";
      return base;
    });

    const csv = Papa.unparse(formatted);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `verdant_approved_sustainability_data_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    toast.success(`Exported ${matchingRows.length} approved record(s).`);
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Export Approved Environmental Data (CSV)"
      description="Only approved supplier submissions are included in environmental exports."
      className="max-w-xl"
    >
      <div className="space-y-5">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setScope("all")}
            className={`flex-1 rounded-xl border px-3 py-2.5 text-left text-sm ${
              scope === "all"
                ? "border-accent bg-mint-soft font-medium text-brand"
                : "border-line bg-card text-muted hover:text-ink"
            }`}
          >
            Export all approved data ({rows.length})
          </button>
          <button
            type="button"
            onClick={() => setScope("filtered")}
            className={`flex-1 rounded-xl border px-3 py-2.5 text-left text-sm ${
              scope === "filtered"
                ? "border-accent bg-mint-soft font-medium text-brand"
                : "border-line bg-card text-muted hover:text-ink"
            }`}
          >
            Filter by period &amp; suppliers
          </button>
        </div>

        {scope === "filtered" && (
          <div className="space-y-4 rounded-xl border border-line bg-surface/50 p-4">
            <FormField label="Reporting Period">
              <Select value={selectedPeriod} onChange={(e) => setSelectedPeriod(e.target.value)}>
                <option value="all">All Reporting Periods</option>
                {periods.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </Select>
            </FormField>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-sm">
                <span className="font-medium text-ink">
                  Selected Suppliers ({selectedSupplierIds.length === 0 ? "All" : selectedSupplierIds.length})
                </span>
                {selectedSupplierIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedSupplierIds([])}
                    className="text-xs font-medium text-blue hover:underline"
                  >
                    Reset to all
                  </button>
                )}
              </div>
              <div className="max-h-36 space-y-1 overflow-y-auto rounded-lg border border-line bg-card p-2">
                {suppliers.map(([id, label]) => (
                  <label key={id} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-xs hover:bg-surface">
                    <input
                      type="checkbox"
                      checked={selectedSupplierIds.includes(id)}
                      onChange={() => toggleSupplier(id)}
                      className="size-3.5 rounded accent-brand"
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>
        )}

        <div className="space-y-2">
          <p className="text-sm font-medium text-ink">Metrics to Include</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {EXPORT_METRICS.map((m) => (
              <label
                key={m.key}
                className="flex cursor-pointer items-center gap-2 rounded-lg border border-line px-3 py-2 text-xs hover:bg-surface"
              >
                <input
                  type="checkbox"
                  checked={selectedMetrics.includes(m.key)}
                  onChange={() => toggleMetric(m.key)}
                  className="size-3.5 rounded accent-brand"
                />
                <span>{m.label}</span>
              </label>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-line pt-4">
          <span className="text-xs text-muted">{matchingRows.length} row(s) will be exported</span>
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="button" onClick={handleExport} disabled={matchingRows.length === 0}>
              <Download size={15} /> Download CSV
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
