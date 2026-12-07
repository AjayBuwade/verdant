import { Skeleton } from "@/components/ui/EmptyState";

export default function EnterpriseSubmissionReviewLoading() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-14 w-96" />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
        <div className="space-y-4">
          <Skeleton className="h-44 rounded-2xl" />
          <Skeleton className="h-44 rounded-2xl" />
        </div>
        <div className="space-y-4">
          <Skeleton className="h-96 rounded-2xl" />
          <Skeleton className="h-44 rounded-2xl" />
        </div>
      </div>
    </div>
  );
}
