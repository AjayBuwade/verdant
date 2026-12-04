import Link from "next/link";

// Placeholder for screens outside the current scope. Delete as real routes are added.
export default async function NotBuiltYet({ params }: { params: Promise<{ slug: string[] }> }) {
  const { slug } = await params;
  return (
    <div className="rounded-2xl border border-line bg-card p-10 text-center">
      <h1 className="text-lg font-semibold">This screen isn’t built yet</h1>
      <p className="mt-1 text-sm text-muted">/{slug.join("/")} is planned for a later phase.</p>
      <Link href="/dashboard" className="mt-4 inline-block rounded-full bg-brand px-4 py-2 text-sm text-white">Back to dashboard</Link>
    </div>
  );
}
