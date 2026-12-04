import { Check, FilePlus2, RotateCcw, Upload } from "lucide-react";
import Card from "@/components/ui/Card";
import { formatDate, type getDashboard } from "@/lib/calculations/dashboard";

const KIND = {
  submitted: { icon: Upload, cls: "bg-tint-blue text-blue", text: "submitted data" },
  created: { icon: FilePlus2, cls: "bg-tint-purple text-purple", text: "Request created" },
  approved: { icon: Check, cls: "bg-tint-green text-accent", text: "— submission approved" },
  correction: { icon: RotateCcw, cls: "bg-tint-amber text-amber", text: "— correction requested" },
};

export default function RecentActivity({ items }: { items: ReturnType<typeof getDashboard>["activity"] }) {
  return (
    <Card title="Recent Activity">
      {items.length === 0 && <p className="text-sm text-muted">No activity yet.</p>}
      <ul className="space-y-4">
        {items.map((a) => {
          const { icon: Icon, cls, text } = KIND[a.type];
          return (
            <li key={a.id} className="flex gap-3">
              <span className={`grid size-8 shrink-0 place-items-center rounded-full ${cls}`}><Icon size={15} /></span>
              <div className="min-w-0 text-sm">
                <p>{a.supplier ? <><b className="font-medium">{a.supplier.name}</b> {text}</> : <b className="font-medium">{text}</b>}</p>
                <p className="text-xs text-muted">{a.request.title} · {formatDate(a.date)}</p>
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
