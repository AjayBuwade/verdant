import { Skeleton } from "@/components/ui/EmptyState";

export default function RequestsLoading() {
  return (
    <div className="space-y-5" aria-label="Loading data requests">
      <div className="flex items-center justify-between">
        <Skeleton className="h-9 w-48" />
        <Skeleton className="h-10 w-36" />
      </div>
      <Skeleton className="h-14 rounded-xl" />
      <Skeleton className="h-80 rounded-xl" />
    </div>
  );
}
