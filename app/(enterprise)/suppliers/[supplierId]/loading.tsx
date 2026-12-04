import { Skeleton } from "@/components/ui/EmptyState";

export default function SupplierProfileLoading() {
  return (
    <div className="space-y-5" aria-label="Loading supplier profile">
      <Skeleton className="h-32 rounded-2xl" />
      <Skeleton className="h-12 rounded-xl" />
      <div className="grid gap-5 lg:grid-cols-2">
        <Skeleton className="h-64 rounded-2xl" />
        <Skeleton className="h-64 rounded-2xl" />
      </div>
    </div>
  );
}
