"use client";
export default function Error({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="rounded-2xl border border-line bg-card p-10 text-center">
      <p className="font-semibold">The dashboard couldn’t load.</p>
      <button onClick={reset} className="mt-4 rounded-full bg-brand px-4 py-2 text-sm text-white">Try again</button>
    </div>
  );
}
