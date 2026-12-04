import { Skeleton } from "@/components/ui/EmptyState";

export default function SuppliersLoading() {
  return (
    <div className="space-y-5" aria-label="Loading suppliers">
      <div className="flex items-center justify-between">
        <Skeleton className="h-9 w-52" />
        <div className="flex gap-2">
          <Skeleton className="h-10 w-28" />
          <Skeleton className="h-10 w-32" />
        </div>
      </div>
      <Skeleton className="h-14 rounded-xl" />
      <Skeleton className="h-96 rounded-xl" />
    </div>
  );
}
