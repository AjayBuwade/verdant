export default function Loading() {
  return (
    <div className="animate-pulse space-y-5" aria-label="Loading dashboard">
      <div className="h-12 w-64 rounded-xl bg-line" />
      <div className="h-36 rounded-2xl bg-line" />
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="h-32 rounded-2xl bg-line" />)}</div>
      <div className="h-64 rounded-2xl bg-line" />
    </div>
  );
}
