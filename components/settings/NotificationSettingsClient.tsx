"use client";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import { createClient } from "@/lib/supabase/client";
import type { NotificationPreferences } from "@/types/database";

const ITEMS: {
  key: keyof NotificationPreferences;
  title: string;
  description: string;
}[] = [
  {
    key: "submissions",
    title: "Submission notifications",
    description: "Receive alerts when a supplier submits data for an active request.",
  },
  {
    key: "reviews",
    title: "Review notifications",
    description: "Receive updates when a submission is assigned for review or approved.",
  },
  {
    key: "corrections",
    title: "Correction notifications",
    description: "Be notified when corrections are requested or a supplier resubmits revised figures.",
  },
  {
    key: "due_reminders",
    title: "Due date reminders",
    description: "Get reminders for upcoming request deadlines and overdue supplier assignments.",
  },
];

export function NotificationSettingsClient({
  configured,
  userId,
  initialPreferences,
}: {
  configured: boolean;
  userId: string | null;
  initialPreferences: NotificationPreferences;
}) {
  const [prefs, setPrefs] = useState<NotificationPreferences>(initialPreferences);
  const [saving, setSaving] = useState(false);

  function toggle(key: keyof NotificationPreferences) {
    setPrefs((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  async function handleSave() {
    if (!configured || !userId) {
      toast.info("Connect Supabase in .env.local to save notification settings.");
      return;
    }

    setSaving(true);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from("profiles")
        .update({ notification_preferences: prefs })
        .eq("id", userId);

      if (error) {
        toast.error(error.message);
        return;
      }

      toast.success("Notification preferences saved.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card title="Notification Preferences">
      <div className="space-y-4">
        <div className="divide-y divide-line rounded-xl border border-line">
          {ITEMS.map((item) => (
            <label
              key={item.key}
              className="flex cursor-pointer items-center justify-between gap-4 p-4 hover:bg-surface/50"
            >
              <div>
                <p className="text-sm font-medium text-ink">{item.title}</p>
                <p className="text-xs text-muted">{item.description}</p>
              </div>
              <input
                type="checkbox"
                checked={prefs[item.key]}
                onChange={() => toggle(item.key)}
                className="size-4 shrink-0 rounded border-line accent-brand"
              />
            </label>
          ))}
        </div>

        <div className="flex justify-end border-t border-line pt-4">
          <Button type="button" loading={saving} disabled={!configured} onClick={() => void handleSave()}>
            Save Preferences
          </Button>
        </div>
      </div>
    </Card>
  );
}
