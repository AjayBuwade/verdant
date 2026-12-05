type EmailPayload =
  | { kind: "team_invite"; recipients: string[]; roleLabel: string }
  | { kind: "supplier_invite"; recipients: string[]; supplierName?: string }
  | {
      kind: "request_reminder";
      recipients: string[];
      requestTitle: string;
      dueDate: string;
      reportingPeriod: string;
    };

/**
 * Best-effort transactional email trigger. Returns whether an email was delivered
 * (returns { sent: false } silently when RESEND_API_KEY is not configured).
 */
export async function triggerEmailNotification(payload: EmailPayload): Promise<{ sent: boolean }> {
  try {
    const res = await fetch("/api/notifications/email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) return { sent: false };
    const data = (await res.json()) as { sent?: boolean };
    return { sent: Boolean(data.sent) };
  } catch {
    return { sent: false };
  }
}
