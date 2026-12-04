import { Leaf } from "lucide-react";

export default function OnboardingLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-surface">
      <header className="border-b border-line bg-card px-4 py-4 sm:px-8">
        <div className="mx-auto flex max-w-4xl items-center justify-between">
          <div className="flex items-center gap-2.5 text-lg font-bold text-ink">
            <span className="grid size-8 place-items-center rounded-lg bg-brand text-mint">
              <Leaf size={17} />
            </span>
            <span>Verdant</span>
          </div>
          <span className="text-xs font-medium text-muted">Enterprise Workspace Setup</span>
        </div>
      </header>
      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-8">{children}</main>
    </div>
  );
}
