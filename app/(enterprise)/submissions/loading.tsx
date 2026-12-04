import { Skeleton } from "@/components/ui/EmptyState";

export default function SubmissionsLoading() {
  return (
    <div className="space-y-5" aria-label="Loading submissions">
      <Skeleton className="h-9 w-56" />
      <Skeleton className="h-12 rounded-xl" />
      <Skeleton className="h-16 rounded-2xl" />
      <Skeleton className="h-80 rounded-2xl" />
    </div>
  );
}
