export interface EmailSendResult {
  sent: boolean;
  reason?: string;
}

export async function sendTransactionalEmail({
  to,
  subject,
  html,
  text,
}: {
  to: string[];
  subject: string;
  html: string;
  text: string;
}): Promise<EmailSendResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim() || "Verdant <onboarding@resend.dev>";

  if (!apiKey) {
    return { sent: false, reason: "RESEND_API_KEY is not configured" };
  }

  const recipients = Array.from(new Set(to.map((e) => e.trim().toLowerCase()).filter(Boolean)));
  if (recipients.length === 0) {
    return { sent: false, reason: "No valid recipients" };
  }

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: recipients,
      subject,
      html,
      text,
    }),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => response.statusText);
    return { sent: false, reason: detail || `HTTP ${response.status}` };
  }

  return { sent: true };
}
