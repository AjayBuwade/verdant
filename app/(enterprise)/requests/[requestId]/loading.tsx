import { Skeleton } from "@/components/ui/EmptyState";

export default function RequestDetailsLoading() {
  return (
    <div className="space-y-5" aria-label="Loading data request">
      <Skeleton className="h-28 rounded-2xl" />
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
        {[0, 1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-24 rounded-2xl" />
        ))}
      </div>
      <Skeleton className="h-72 rounded-2xl" />
    </div>
  );
}
