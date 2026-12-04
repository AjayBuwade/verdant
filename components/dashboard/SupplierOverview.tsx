import Link from "next/link";
import Card from "@/components/ui/Card";
import StatusBadge from "@/components/ui/StatusBadge";
import { formatDate, type getDashboard } from "@/lib/calculations/dashboard";

export default function SupplierOverview({ rows }: { rows: ReturnType<typeof getDashboard>["recentSuppliers"] }) {
  return (
    <Card title="Supplier Overview" href="/suppliers">
      {rows.length === 0 ? <p className="text-sm text-muted">No supplier activity in this period.</p> : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-muted">
              <tr>{["Supplier", "Industry", "Submission status", "Last activity"].map((h) => <th key={h} className={`pb-2 pr-3 font-medium ${h === "Industry" || h === "Last activity" ? "hidden sm:table-cell" : ""}`}>{h}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map((x) => (
                <tr key={x.supplier.id} className="border-t border-line">
                  <td className="py-3 pr-3"><Link href={`/suppliers/${x.supplier.id}`} className="font-medium hover:underline">{x.supplier.name}</Link></td>
                  <td className="hidden pr-3 text-muted sm:table-cell">{x.supplier.industry}</td>
                  <td className="pr-3"><StatusBadge status={x.submission!.status} /></td>
                  <td className="hidden whitespace-nowrap text-muted sm:table-cell">{formatDate(x.submission!.updated)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
