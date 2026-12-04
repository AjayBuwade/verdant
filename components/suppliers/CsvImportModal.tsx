"use client";
import { useState } from "react";
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { createClient } from "@/lib/supabase/client";
import {
  buildErrorReportCsv,
  buildSampleSuppliersCsv,
  parseSuppliersCsv,
  type CsvParseSummary,
} from "@/lib/suppliers/csv";
import type { SupplierRow } from "@/types/database";

function triggerCsvDownload(filename: string, content: string) {
  const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function CsvImportModal({
  open,
  onClose,
  organizationId,
  userId,
  existingCodes,
  onImported,
}: {
  open: boolean;
  onClose: () => void;
  organizationId: string;
  userId: string | null;
  existingCodes: string[];
  onImported: (rows: SupplierRow[]) => void;
}) {
  const [fileName, setFileName] = useState<string | null>(null);
  const [summary, setSummary] = useState<CsvParseSummary | null>(null);
  const [importing, setImporting] = useState(false);
  const [importedCount, setImportedCount] = useState<number | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);

  function resetState() {
    setFileName(null);
    setSummary(null);
    setImportedCount(null);
    setServerError(null);
  }

  function handleClose() {
    resetState();
    onClose();
  }

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setImportedCount(null);
    setServerError(null);

    const text = await file.text();
    const existingSet = new Set(existingCodes.map((c) => c.toUpperCase()));
    const result = parseSuppliersCsv(text, existingSet);
    setSummary(result);
  }

  async function handleImport() {
    if (!summary || summary.validRows.length === 0) return;
    setImporting(true);
    setServerError(null);

    try {
      const supabase = createClient();
      const payload = summary.validRows.map((row) => ({
        organization_id: organizationId,
        name: row.name,
        code: row.code,
        industry: row.industry || null,
        country: row.country || null,
        city: row.city || null,
        contact_person: row.contact_person || null,
        contact_email: row.contact_email || null,
        phone: row.phone || null,
        status: "active" as const,
        created_by: userId,
      }));

      const { data, error } = await supabase
        .from("suppliers")
        .insert(payload)
        .select("*");

      if (error) {
        setServerError(error.message);
        return;
      }

      const inserted = (data ?? []) as SupplierRow[];
      setImportedCount(inserted.length);
      toast.success(`Imported ${inserted.length} supplier${inserted.length === 1 ? "" : "s"}.`);
      onImported(inserted);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : "CSV import failed.");
    } finally {
      setImporting(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="Import Suppliers via CSV"
      description="Upload a CSV file containing supplier_name and supplier_code columns."
      className="max-w-2xl"
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface p-3.5 text-xs">
          <div>
            <p className="font-semibold text-ink">Required columns: supplier_name, supplier_code</p>
            <p className="text-muted">Optional: industry, country, city, contact_person, contact_email, phone</p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => triggerCsvDownload("verdant_suppliers_template.csv", buildSampleSuppliersCsv())}
          >
            <Download size={14} /> Sample CSV
          </Button>
        </div>

        <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-line bg-card px-4 py-8 text-center hover:border-accent/60 hover:bg-mint-soft/20">
          <Upload size={22} className="mb-2 text-accent" />
          <span className="text-sm font-medium text-ink">
            {fileName ? fileName : "Choose a CSV file to upload"}
          </span>
          <span className="mt-1 text-xs text-muted">Validated locally before importing into PostgreSQL</span>
          <input type="file" accept=".csv,text/csv" className="hidden" onChange={handleFileSelect} />
        </label>

        {serverError && (
          <div className="rounded-xl border border-red/20 bg-tint-red px-3.5 py-2.5 text-sm text-red" role="alert">
            {serverError}
          </div>
        )}

        {summary && summary.missingRequiredHeaders.length > 0 && (
          <div className="rounded-xl border border-red/20 bg-tint-red p-4 text-sm text-red">
            <p className="font-semibold">Missing required CSV columns</p>
            <p className="mt-1">Missing: {summary.missingRequiredHeaders.join(", ")}</p>
          </div>
        )}

        {summary && summary.missingRequiredHeaders.length === 0 && (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="rounded-xl border border-line bg-surface p-3">
                <p className="text-xs text-muted">Total Rows</p>
                <p className="mt-1 text-lg font-semibold">{summary.totalRows}</p>
              </div>
              <div className="rounded-xl border border-line bg-tint-green p-3">
                <p className="text-xs text-accent">Valid &amp; Ready</p>
                <p className="mt-1 text-lg font-semibold text-accent">{summary.validRows.length}</p>
              </div>
              <div className="rounded-xl border border-line bg-tint-amber p-3">
                <p className="text-xs text-amber">Invalid / Duplicates</p>
                <p className="mt-1 text-lg font-semibold text-amber">{summary.invalidRows.length}</p>
              </div>
            </div>

            {summary.invalidRows.length > 0 && (
              <div className="rounded-xl border border-amber/30 bg-tint-amber/60 p-4">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <p className="flex items-center gap-1.5 text-sm font-semibold text-amber">
                    <AlertTriangle size={15} /> {summary.invalidRows.length} row(s) skipped due to validation errors
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      triggerCsvDownload("supplier_import_errors.csv", buildErrorReportCsv(summary.invalidRows))
                    }
                  >
                    <Download size={13} /> Download Error Report
                  </Button>
                </div>
                <ul className="max-h-36 space-y-1 overflow-y-auto text-xs text-ink">
                  {summary.invalidRows.slice(0, 15).map((r) => (
                    <li key={r.rowNumber}>
                      <span className="font-semibold">Row {r.rowNumber}:</span> {r.errors.join("; ")}
                    </li>
                  ))}
                  {summary.invalidRows.length > 15 && (
                    <li className="text-muted">+{summary.invalidRows.length - 15} more rows (download error report for full list)</li>
                  )}
                </ul>
              </div>
            )}

            {importedCount !== null && (
              <div className="flex items-center gap-2 rounded-xl border border-accent/20 bg-tint-green p-3 text-sm text-accent">
                <CheckCircle2 size={16} />
                <span>Successfully imported {importedCount} suppliers into your directory.</span>
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
          <Button type="button" variant="outline" onClick={handleClose}>
            {importedCount !== null ? "Done" : "Cancel"}
          </Button>
          {importedCount === null && (
            <Button
              type="button"
              disabled={!summary || summary.validRows.length === 0}
              loading={importing}
              onClick={handleImport}
            >
              <FileSpreadsheet size={15} /> Import {summary?.validRows.length ?? 0} Valid Suppliers
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
}
