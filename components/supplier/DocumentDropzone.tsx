"use client";
import { useRef, useState } from "react";
import { Eye, FileText, RefreshCw, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import type { PortalDocument } from "@/lib/supplier/portal-types";
import { formatFileSize } from "./DocumentPreviewModal";

const ACCEPTED_TYPES = ["application/pdf", "image/jpeg", "image/jpg", "image/png"];
const ACCEPTED_EXT = [".pdf", ".jpg", ".jpeg", ".png"];
const MAX_SIZE_BYTES = 10 * 1024 * 1024;

function isAllowedFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  return (
    ACCEPTED_TYPES.includes(file.type) ||
    ACCEPTED_EXT.some((ext) => lower.endsWith(ext))
  );
}

export function DocumentDropzone({
  label,
  documents,
  disabled = false,
  enableCameraCapture = false,
  onUploadFile,
  onRemoveDocument,
  onReplaceDocument,
  onPreviewDocument,
}: {
  label?: string;
  documents: PortalDocument[];
  disabled?: boolean;
  enableCameraCapture?: boolean;
  onUploadFile: (file: File) => Promise<void>;
  onRemoveDocument: (doc: PortalDocument) => Promise<void>;
  onReplaceDocument: (oldDoc: PortalDocument, file: File) => Promise<void>;
  onPreviewDocument: (doc: PortalDocument) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const [replacingDoc, setReplacingDoc] = useState<PortalDocument | null>(null);
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);

  async function processFiles(files: FileList | null) {
    if (!files || files.length === 0 || disabled) return;
    const file = files[0];
    if (!isAllowedFile(file)) {
      toast.error("Only PDF, JPG, JPEG, and PNG files are supported.");
      return;
    }
    if (file.size > MAX_SIZE_BYTES) {
      toast.error("File size must be 10 MB or less.");
      return;
    }

    setProgress(25);
    const timer = setInterval(() => {
      setProgress((prev) => (prev !== null && prev < 85 ? prev + 15 : prev));
    }, 120);

    try {
      await onUploadFile(file);
      setProgress(100);
      setTimeout(() => setProgress(null), 400);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Upload failed.");
      setProgress(null);
    } finally {
      clearInterval(timer);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function processReplace(files: FileList | null) {
    if (!files || files.length === 0 || !replacingDoc || disabled) return;
    const file = files[0];
    if (!isAllowedFile(file)) {
      toast.error("Only PDF, JPG, JPEG, and PNG files are supported.");
      return;
    }
    if (file.size > MAX_SIZE_BYTES) {
      toast.error("File size must be 10 MB or less.");
      return;
    }

    setProgress(35);
    try {
      await onReplaceDocument(replacingDoc, file);
      setProgress(100);
      setTimeout(() => setProgress(null), 350);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Replace failed.");
      setProgress(null);
    } finally {
      setReplacingDoc(null);
      if (replaceInputRef.current) replaceInputRef.current.value = "";
    }
  }

  return (
    <div className="space-y-2.5">
      {label && <p className="text-sm font-medium text-ink">{label}</p>}

      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void processFiles(e.dataTransfer.files);
        }}
        className={`flex flex-col items-center justify-center rounded-xl border border-dashed px-4 py-5 text-center transition-colors ${
          dragging
            ? "border-accent bg-mint-soft/70"
            : "border-line bg-surface/70 hover:border-accent/60"
        } ${disabled ? "cursor-not-allowed opacity-60" : ""}`}
      >
        <input
          ref={inputRef}
          type="file"
          accept={enableCameraCapture ? "image/*,application/pdf" : ".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"}
          capture={enableCameraCapture ? "environment" : undefined}
          disabled={disabled}
          onChange={(e) => void processFiles(e.target.files)}
          className="hidden"
        />
        <input
          ref={replaceInputRef}
          type="file"
          accept={enableCameraCapture ? "image/*,application/pdf" : ".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"}
          capture={enableCameraCapture ? "environment" : undefined}
          disabled={disabled}
          onChange={(e) => void processReplace(e.target.files)}
          className="hidden"
        />

        <span className="mb-2 grid size-9 place-items-center rounded-lg bg-mint text-accent">
          <Upload size={16} />
        </span>
        <p className="text-xs font-medium text-ink">
          Drag and drop evidence here, or{" "}
          <button
            type="button"
            disabled={disabled}
            onClick={() => inputRef.current?.click()}
            className="font-semibold text-accent underline-offset-2 hover:underline disabled:opacity-50"
          >
            browse files
          </button>
        </p>
        <p className="mt-1 text-[11px] text-muted">PDF, JPG, JPEG, or PNG (max 10 MB)</p>

        {progress !== null && (
          <div className="mt-3 w-full max-w-xs">
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-line">
              <div
                className="h-full bg-accent transition-all duration-150"
                style={{ width: `${progress}%` }}
              />
            </div>
            <p className="mt-1 text-[11px] text-muted">Uploading... {progress}%</p>
          </div>
        )}
      </div>

      {documents.length > 0 && (
        <ul className="space-y-2">
          {documents.map((doc) => (
            <li
              key={doc.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-card px-3 py-2.5 text-xs"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-surface text-accent">
                  <FileText size={15} />
                </span>
                <div className="min-w-0">
                  <p className="truncate font-medium text-ink">{doc.name}</p>
                  <p className="text-[11px] text-muted">
                    {formatFileSize(doc.fileSize)} · {doc.mimeType ?? "Evidence"}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onPreviewDocument(doc)}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-blue hover:bg-tint-blue"
                >
                  <Eye size={13} /> Preview
                </button>
                {!disabled && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setReplacingDoc(doc);
                        replaceInputRef.current?.click();
                      }}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-muted hover:bg-surface hover:text-ink"
                    >
                      <RefreshCw size={13} /> Replace
                    </button>
                    <button
                      type="button"
                      onClick={() => void onRemoveDocument(doc)}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-red hover:bg-tint-red"
                    >
                      <Trash2 size={13} /> Remove
                    </button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
