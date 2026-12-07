import { Skeleton } from "@/components/ui/EmptyState";

export default function SupplierSubmitLoading() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-12 w-80" />
      {Array.from({ length: 2 }).map((_, i) => (
        <Skeleton key={i} className="h-64 rounded-2xl" />
      ))}
    </div>
  );
}
