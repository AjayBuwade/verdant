"use client";
import { Download, FileText } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import type { PortalDocument } from "@/lib/supplier/portal-types";
import { formatDisplayDate } from "@/lib/utils";

export function formatFileSize(bytes: number | null): string {
  if (!bytes || bytes <= 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function triggerDocumentDownload(doc: PortalDocument) {
  if (doc.previewUrl) {
    const a = document.createElement("a");
    a.href = doc.previewUrl;
    a.download = doc.name;
    a.target = "_blank";
    a.rel = "noreferrer";
    a.click();
    return;
  }

  // Demo fallback: generate a readable summary file so download works cleanly in demo mode
  const content = [
    `Verdant Supporting Evidence Summary`,
    `Document: ${doc.name}`,
    `Related Request: ${doc.requestTitle}`,
    `Metric: ${doc.metricName ?? doc.documentType}`,
    `Reporting Period: ${doc.reportingPeriod}`,
    `Uploaded: ${doc.createdAt}`,
  ].join("\n");
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = doc.name.endsWith(".pdf") ? `${doc.name}.txt` : doc.name;
  a.click();
  URL.revokeObjectURL(url);
}

export function DocumentPreviewModal({
  document: doc,
  onClose,
}: {
  document: PortalDocument | null;
  onClose: () => void;
}) {
  if (!doc) return null;

  const isImage =
    doc.mimeType?.startsWith("image/") ||
    /\.(png|jpe?g)$/i.test(doc.name);
  const isPdf =
    doc.mimeType === "application/pdf" ||
    doc.name.toLowerCase().endsWith(".pdf");

  return (
    <Modal
      open={Boolean(doc)}
      onClose={onClose}
      title={doc.name}
      description={`${doc.requestTitle} · ${doc.reportingPeriod} · ${formatFileSize(doc.fileSize)}`}
      className="max-w-3xl"
    >
      <div className="space-y-4">
        {doc.previewUrl && isImage ? (
          <div className="overflow-hidden rounded-xl border border-line bg-surface p-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={doc.previewUrl}
              alt={doc.name}
              className="mx-auto max-h-[60vh] rounded-lg object-contain"
            />
          </div>
        ) : doc.previewUrl && isPdf ? (
          <iframe
            src={doc.previewUrl}
            title={doc.name}
            className="h-[60vh] w-full rounded-xl border border-line bg-surface"
          />
        ) : (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-line bg-surface px-6 py-12 text-center">
            <span className="mb-3 grid size-12 place-items-center rounded-xl bg-mint-soft text-accent">
              <FileText size={22} />
            </span>
            <p className="text-sm font-medium text-ink">{doc.name}</p>
            <p className="mt-1 text-xs text-muted">
              Type: {doc.mimeType ?? "Document"} · Uploaded {formatDisplayDate(doc.createdAt)}
            </p>
            <p className="mt-2 max-w-md text-xs text-muted">
              Inline preview is available for newly uploaded files and signed Supabase Storage URLs.
              You can download a copy using the button below.
            </p>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3 text-xs text-muted">
          <span>
            Linked metric: <strong className="text-ink">{doc.metricName ?? doc.documentType}</strong>
          </span>
          <button
            type="button"
            onClick={() => triggerDocumentDownload(doc)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3.5 py-2 text-xs font-medium text-white hover:bg-brand-btn"
          >
            <Download size={14} /> Download File
          </button>
        </div>
      </div>
    </Modal>
  );
}
