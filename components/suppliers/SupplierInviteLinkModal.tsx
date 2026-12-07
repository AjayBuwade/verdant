"use client";
import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/FormField";
import { Modal } from "@/components/ui/Modal";

export function SupplierInviteLinkModal({
  open,
  onClose,
  activationUrl,
  missingServiceKey = false,
}: {
  open: boolean;
  onClose: () => void;
  activationUrl: string | null;
  missingServiceKey?: boolean;
}) {
  const [copied, setCopied] = useState(false);

  async function copyUrl() {
    if (!activationUrl) return;
    await navigator.clipboard.writeText(activationUrl);
    setCopied(true);
    toast.success("Supplier activation link copied.");
  }

  return (
    <Modal
      open={open}
      onClose={() => {
        setCopied(false);
        onClose();
      }}
      title="Supplier Portal Activation Link"
      description="Share this link with the supplier so they can set their password and access the Supplier Portal."
      className="max-w-lg"
    >
      <div className="space-y-4">
        {missingServiceKey && (
          <div className="rounded-xl border border-amber/30 bg-tint-amber p-3 text-xs text-amber">
            Direct password creation requires <code>SUPABASE_SERVICE_ROLE_KEY</code> in <code>.env.local</code>.
            Use the activation link below to set the supplier’s password right away.
          </div>
        )}

        <div className="space-y-2 rounded-xl border border-line bg-surface p-3.5">
          <p className="text-xs font-medium text-muted">Activation URL</p>
          <div className="flex items-center gap-2">
            <Input readOnly value={activationUrl ?? ""} className="font-mono text-xs" />
            <Button type="button" variant="outline" size="sm" onClick={() => void copyUrl()}>
              {copied ? <Check size={14} /> : <Copy size={14} />}
              {copied ? "Copied" : "Copy"}
            </Button>
          </div>
        </div>

        <div className="flex justify-end border-t border-line pt-4">
          <Button
            type="button"
            onClick={() => {
              setCopied(false);
              onClose();
            }}
          >
            Done
          </Button>
        </div>
      </div>
    </Modal>
  );
}
