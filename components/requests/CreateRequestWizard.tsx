"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  ClipboardList,
  Leaf,
  Save,
  Search,
  Send,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { FormField, Input, Select, Textarea } from "@/components/ui/FormField";
import { createClient } from "@/lib/supabase/client";
import { formatDisplayDate } from "@/lib/utils";
import type {
  DataRequestRow,
  MetricRow,
  RequestMetricRow,
  SupplierRow,
} from "@/types/database";

const detailsSchema = z
  .object({
    title: z.string().trim().min(3, "Request title must be at least 3 characters"),
    description: z.string().trim().optional(),
    reporting_period: z.string().trim().min(2, "Reporting period is required"),
    start_date: z.string().optional(),
    due_date: z.string().min(1, "Due date is required"),
    instructions: z.string().trim().optional(),
  })
  .refine(
    (v) => !v.start_date || !v.due_date || v.due_date >= v.start_date,
    { path: ["due_date"], message: "Due date must be on or after the start date" },
  );

type DetailsValues = z.infer<typeof detailsSchema>;

const STEPS = [
  { id: 1, title: "Request Details" },
  { id: 2, title: "Select Suppliers" },
  { id: 3, title: "Select Metrics" },
  { id: 4, title: "Review & Publish" },
];

const PERIOD_SUGGESTIONS = ["Q4 2026", "Q1 2027", "Q2 2027", "Q3 2026", "FY 2026"];

export function CreateRequestWizard({
  configured,
  organizationId,
  userId,
  suppliers,
  metrics,
  draftRequest,
  draftMetrics,
  draftSupplierIds,
}: {
  configured: boolean;
  organizationId: string;
  userId: string | null;
  suppliers: SupplierRow[];
  metrics: MetricRow[];
  draftRequest: DataRequestRow | null;
  draftMetrics: RequestMetricRow[];
  draftSupplierIds: string[];
}) {
  const router = useRouter();
  const [step, setStep] = useState(1);

  // Step 2: Supplier selection & filters
  const [selectedSupplierIds, setSelectedSupplierIds] = useState<string[]>(() =>
    Array.from(new Set(draftSupplierIds)),
  );
  const [supSearch, setSupSearch] = useState("");
  const [supIndustry, setSupIndustry] = useState("all");
  const [supLocation, setSupLocation] = useState("all");

  // Step 3: Metrics selection & required toggle
  const [metricSelections, setMetricSelections] = useState<
    Record<string, { selected: boolean; required: boolean }>
  >(() => {
    const initial: Record<string, { selected: boolean; required: boolean }> = {};
    const draftMap = new Map(draftMetrics.map((dm) => [dm.metric_id, dm]));
    for (const m of metrics) {
      const existing = draftMap.get(m.id);
      if (draftRequest) {
        initial[m.id] = {
          selected: Boolean(existing),
          required: existing ? existing.is_required : true,
        };
      } else {
        initial[m.id] = { selected: true, required: true };
      }
    }
    return initial;
  });

  const [submittingMode, setSubmittingMode] = useState<"draft" | "active" | null>(null);

  const {
    register,
    trigger,
    getValues,
    setValue,
    formState: { errors },
  } = useForm<DetailsValues>({
    resolver: zodResolver(detailsSchema),
    defaultValues: {
      title: draftRequest?.title ?? "",
      description: draftRequest?.description ?? "",
      reporting_period: draftRequest?.reporting_period ?? "Q4 2026",
      start_date: draftRequest?.start_date ?? "",
      due_date: draftRequest?.due_date ?? "",
      instructions: draftRequest?.instructions ?? "",
    },
  });

  const industries = useMemo(
    () =>
      Array.from(new Set(suppliers.map((s) => s.industry).filter((i): i is string => Boolean(i)))).sort(),
    [suppliers],
  );

  const locations = useMemo(
    () =>
      Array.from(
        new Set(
          suppliers
            .map((s) => [s.city, s.country].filter(Boolean).join(", "))
            .filter(Boolean),
        ),
      ).sort(),
    [suppliers],
  );

  const filteredSuppliers = useMemo(() => {
    const q = supSearch.trim().toLowerCase();
    return suppliers.filter((s) => {
      if (supIndustry !== "all" && s.industry !== supIndustry) return false;
      const loc = [s.city, s.country].filter(Boolean).join(", ");
      if (supLocation !== "all" && loc !== supLocation) return false;
      if (!q) return true;
      return [s.name, s.code, s.contact_email, s.city, s.country]
        .filter(Boolean)
        .some((v) => v!.toLowerCase().includes(q));
    });
  }, [suppliers, supSearch, supIndustry, supLocation]);

  const selectedSet = useMemo(() => new Set(selectedSupplierIds), [selectedSupplierIds]);

  const selectedMetrics = useMemo(
    () =>
      metrics
        .filter((m) => metricSelections[m.id]?.selected)
        .map((m, idx) => ({
          metric: m,
          isRequired: metricSelections[m.id]?.required ?? true,
          sortOrder: idx + 1,
        })),
    [metrics, metricSelections],
  );

  function toggleSupplier(id: string) {
    setSelectedSupplierIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

  function selectAllFiltered() {
    const merged = new Set(selectedSupplierIds);
    for (const s of filteredSuppliers) {
      merged.add(s.id);
    }
    setSelectedSupplierIds(Array.from(merged));
  }

  function clearFilteredSelection() {
    const filteredSet = new Set(filteredSuppliers.map((s) => s.id));
    setSelectedSupplierIds((prev) => prev.filter((id) => !filteredSet.has(id)));
  }

  async function goNextFromStep1() {
    const valid = await trigger();
    if (valid) setStep(2);
  }

  function goNextFromStep2() {
    if (selectedSupplierIds.length === 0) {
      toast.error("Select at least one supplier to continue (or add suppliers first).");
      return;
    }
    setStep(3);
  }

  function goNextFromStep3() {
    if (selectedMetrics.length === 0) {
      toast.error("Select at least one environmental metric to continue.");
      return;
    }
    setStep(4);
  }

  async function submitRequest(targetStatus: "draft" | "active") {
    if (!configured || !organizationId) {
      toast.info("Connect Supabase in .env.local to save and publish data requests.");
      return;
    }

    const validDetails = await trigger();
    if (!validDetails) {
      setStep(1);
      return;
    }

    const uniqueSupplierIds = Array.from(new Set(selectedSupplierIds));
    if (targetStatus === "active" && uniqueSupplierIds.length === 0) {
      toast.error("Select at least one supplier before publishing.");
      setStep(2);
      return;
    }

    if (selectedMetrics.length === 0) {
      toast.error("Select at least one metric before saving.");
      setStep(3);
      return;
    }

    setSubmittingMode(targetStatus);
    try {
      const supabase = createClient();
      const details = getValues();

      const requestPayload = {
        organization_id: organizationId,
        title: details.title.trim(),
        description: details.description?.trim() || null,
        reporting_period: details.reporting_period.trim(),
        start_date: details.start_date || null,
        due_date: details.due_date,
        instructions: details.instructions?.trim() || null,
        status: targetStatus,
      };

      let requestId = draftRequest?.id ?? null;

      if (requestId) {
        const { error: updateErr } = await supabase
          .from("data_requests")
          .update(requestPayload)
          .eq("id", requestId);

        if (updateErr) {
          toast.error(updateErr.message);
          return;
        }

        // Cleanly replace draft assignments before inserting updated selections
        await Promise.all([
          supabase.from("request_metrics").delete().eq("request_id", requestId),
          supabase.from("request_suppliers").delete().eq("request_id", requestId),
        ]);
      } else {
        const { data: created, error: createErr } = await supabase
          .from("data_requests")
          .insert({
            ...requestPayload,
            created_by: userId,
          })
          .select("id")
          .single<{ id: string }>();

        if (createErr || !created) {
          toast.error(createErr?.message ?? "Failed to create data request.");
          return;
        }
        requestId = created.id;
      }

      // Insert request_metrics
      const metricsRows = selectedMetrics.map((item) => ({
        request_id: requestId!,
        metric_id: item.metric.id,
        is_required: item.isRequired,
        sort_order: item.sortOrder,
      }));
      const { error: rmErr } = await supabase.from("request_metrics").insert(metricsRows);
      if (rmErr) {
        toast.error(`Saved request, but failed to attach metrics: ${rmErr.message}`);
        return;
      }

      // Insert deduplicated request_suppliers
      if (uniqueSupplierIds.length > 0) {
        const supplierRows = uniqueSupplierIds.map((supplierId) => ({
          request_id: requestId!,
          supplier_id: supplierId,
          status: "pending" as const,
        }));
        const { error: rsErr } = await supabase.from("request_suppliers").insert(supplierRows);
        if (rsErr) {
          toast.error(`Saved request, but failed to assign suppliers: ${rsErr.message}`);
          return;
        }
      }

      if (targetStatus === "active") {
        await supabase.from("submission_events").insert({
          organization_id: organizationId,
          request_id: requestId,
          actor_id: userId,
          event_type: "created",
          metadata: { supplier_count: uniqueSupplierIds.length },
        });
      }

      toast.success(
        targetStatus === "active"
          ? "Data request published to selected suppliers."
          : "Data request saved as draft.",
      );
      router.push(`/requests/${requestId}`);
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save data request.");
    } finally {
      setSubmittingMode(null);
    }
  }

  const values = getValues();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            href="/requests"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-ink"
          >
            <ArrowLeft size={15} /> Back to Data Requests
          </Link>
          <h1 className="mt-2 text-2xl font-semibold text-ink">
            {draftRequest ? "Edit Draft Data Request" : "Create Data Request"}
          </h1>
          <p className="text-sm text-muted">
            Configure reporting period, target suppliers, and sustainability metrics in four steps.
          </p>
        </div>
      </div>

      {/* Stepper */}
      <nav aria-label="Request creation steps" className="rounded-2xl border border-line bg-card p-4 sm:p-5">
        <ol className="grid gap-3 sm:grid-cols-4">
          {STEPS.map((s) => {
            const done = step > s.id;
            const current = step === s.id;
            return (
              <li key={s.id} className="flex items-center gap-3">
                <span
                  className={`grid size-8 shrink-0 place-items-center rounded-full text-xs font-semibold ${
                    done
                      ? "bg-accent text-white"
                      : current
                        ? "bg-brand text-white"
                        : "bg-surface text-muted"
                  }`}
                >
                  {done ? <CheckCircle2 size={16} /> : s.id}
                </span>
                <div className="min-w-0">
                  <p className="text-[11px] font-medium uppercase tracking-wide text-muted">Step {s.id}</p>
                  <p className={`truncate text-sm ${current ? "font-semibold text-ink" : "text-muted"}`}>
                    {s.title}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      </nav>

      {/* Step 1 */}
      {step === 1 && (
        <Card title="Step 1: Request Details">
          <div className="space-y-4">
            <FormField label="Request Title" htmlFor="req-title" error={errors.title?.message} required>
              <Input
                id="req-title"
                placeholder="e.g. Q4 2026 Energy & Resource Consumption"
                {...register("title")}
              />
            </FormField>

            <FormField label="Description" htmlFor="req-desc" error={errors.description?.message}>
              <Textarea
                id="req-desc"
                rows={3}
                placeholder="Briefly describe the purpose and scope of this data request..."
                {...register("description")}
              />
            </FormField>

            <div className="grid gap-4 sm:grid-cols-3">
              <FormField
                label="Reporting Period"
                htmlFor="req-period"
                error={errors.reporting_period?.message}
                required
              >
                <div className="space-y-2">
                  <Input id="req-period" placeholder="Q4 2026" {...register("reporting_period")} />
                  <div className="flex flex-wrap gap-1.5">
                    {PERIOD_SUGGESTIONS.map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setValue("reporting_period", p, { shouldValidate: true })}
                        className="rounded-md bg-surface px-2 py-0.5 text-[11px] font-medium text-muted hover:bg-mint hover:text-brand"
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                </div>
              </FormField>

              <FormField label="Start Date" htmlFor="req-start" error={errors.start_date?.message}>
                <Input id="req-start" type="date" {...register("start_date")} />
              </FormField>

              <FormField label="Due Date" htmlFor="req-due" error={errors.due_date?.message} required>
                <Input id="req-due" type="date" {...register("due_date")} />
              </FormField>
            </div>

            <FormField
              label="Supplier Instructions"
              htmlFor="req-inst"
              error={errors.instructions?.message}
              hint="Visible to suppliers on their submission form"
            >
              <Textarea
                id="req-inst"
                rows={3}
                placeholder="Attach supporting monthly utility invoices where applicable..."
                {...register("instructions")}
              />
            </FormField>

            <div className="flex justify-end border-t border-line pt-4">
              <Button type="button" onClick={() => void goNextFromStep1()}>
                Next: Select Suppliers <ArrowRight size={15} />
              </Button>
            </div>
          </div>
        </Card>
      )}

      {/* Step 2 */}
      {step === 2 && (
        <Card title="Step 2: Select Suppliers">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-mint-soft px-4 py-3 text-sm">
              <span className="font-medium text-brand">
                {selectedSupplierIds.length} supplier{selectedSupplierIds.length === 1 ? "" : "s"} selected
              </span>
              <div className="flex gap-2">
                <Button type="button" size="sm" variant="outline" onClick={selectAllFiltered}>
                  Select All Visible ({filteredSuppliers.length})
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={clearFilteredSelection}>
                  Clear Visible
                </Button>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-[1fr_180px_200px]">
              <div className="relative">
                <Search size={15} className="absolute left-3 top-3 text-muted" />
                <Input
                  value={supSearch}
                  onChange={(e) => setSupSearch(e.target.value)}
                  placeholder="Search suppliers by name or code..."
                  className="pl-9"
                />
              </div>
              <Select value={supIndustry} onChange={(e) => setSupIndustry(e.target.value)}>
                <option value="all">All Industries</option>
                {industries.map((ind) => (
                  <option key={ind} value={ind}>
                    {ind}
                  </option>
                ))}
              </Select>
              <Select value={supLocation} onChange={(e) => setSupLocation(e.target.value)}>
                <option value="all">All Locations</option>
                {locations.map((loc) => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
              </Select>
            </div>

            {filteredSuppliers.length === 0 ? (
              <EmptyState
                icon={Building2}
                title="No suppliers available"
                description={
                  suppliers.length === 0
                    ? "Add active suppliers in the Suppliers directory first."
                    : "Try clearing your search or industry/location filters."
                }
                action={
                  suppliers.length === 0 ? (
                    <Link
                      href="/suppliers"
                      className="inline-flex h-9 items-center rounded-lg bg-brand px-3 text-xs font-medium text-white"
                    >
                      Go to Suppliers
                    </Link>
                  ) : undefined
                }
              />
            ) : (
              <div className="max-h-96 divide-y divide-line overflow-y-auto rounded-xl border border-line">
                {filteredSuppliers.map((s) => {
                  const checked = selectedSet.has(s.id);
                  const loc = [s.city, s.country].filter(Boolean).join(", ");
                  return (
                    <label
                      key={s.id}
                      className={`flex cursor-pointer items-center justify-between gap-4 px-4 py-3 text-sm transition-colors hover:bg-surface/60 ${
                        checked ? "bg-mint-soft/40" : ""
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSupplier(s.id)}
                          className="size-4 rounded border-line accent-brand"
                        />
                        <div className="min-w-0">
                          <p className="truncate font-medium text-ink">
                            {s.name}{" "}
                            <span className="ml-1 font-mono text-xs text-muted">{s.code}</span>
                          </p>
                          <p className="truncate text-xs text-muted">
                            {s.industry || "No industry"} · {loc || "No location"} · {s.contact_email || "No email"}
                          </p>
                        </div>
                      </div>
                      {checked && <Check size={16} className="shrink-0 text-accent" />}
                    </label>
                  );
                })}
              </div>
            )}

            <div className="flex justify-between border-t border-line pt-4">
              <Button type="button" variant="outline" onClick={() => setStep(1)}>
                <ArrowLeft size={15} /> Back
              </Button>
              <Button type="button" onClick={goNextFromStep2}>
                Next: Select Metrics <ArrowRight size={15} />
              </Button>
            </div>
          </div>
        </Card>
      )}

      {/* Step 3 */}
      {step === 3 && (
        <Card title="Step 3: Select Sustainability Metrics">
          <div className="space-y-4">
            <p className="text-sm text-muted">
              Choose the environmental metrics suppliers must report and mark each as required or optional.
            </p>

            {metrics.length === 0 ? (
              <EmptyState
                icon={Leaf}
                title="No metric definitions found"
                description="Ensure the metrics table is seeded in Supabase before creating a data request."
              />
            ) : (
              <div className="divide-y divide-line rounded-xl border border-line">
                {metrics.map((m) => {
                  const sel = metricSelections[m.id] ?? { selected: false, required: true };
                  return (
                    <div
                      key={m.id}
                      className={`flex flex-wrap items-center justify-between gap-4 p-4 ${
                        sel.selected ? "bg-mint-soft/30" : ""
                      }`}
                    >
                      <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-3">
                        <input
                          type="checkbox"
                          checked={sel.selected}
                          onChange={(e) =>
                            setMetricSelections((prev) => ({
                              ...prev,
                              [m.id]: { selected: e.target.checked, required: sel.required },
                            }))
                          }
                          className="mt-1 size-4 rounded border-line accent-brand"
                        />
                        <div className="min-w-0">
                          <p className="font-medium text-ink">
                            {m.name}{" "}
                            <span className="ml-1 rounded bg-surface px-2 py-0.5 text-xs font-normal text-muted">
                              {m.allowed_units.length > 1 ? m.allowed_units.join(" / ") : m.unit}
                            </span>
                          </p>
                          {m.description && <p className="mt-0.5 text-xs text-muted">{m.description}</p>}
                        </div>
                      </label>

                      {sel.selected && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setMetricSelections((prev) => ({
                                ...prev,
                                [m.id]: { selected: true, required: true },
                              }))
                            }
                            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                              sel.required
                                ? "bg-brand text-white"
                                : "border border-line bg-card text-muted hover:text-ink"
                            }`}
                          >
                            Required
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setMetricSelections((prev) => ({
                                ...prev,
                                [m.id]: { selected: true, required: false },
                              }))
                            }
                            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                              !sel.required
                                ? "bg-brand text-white"
                                : "border border-line bg-card text-muted hover:text-ink"
                            }`}
                          >
                            Optional
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            <div className="flex justify-between border-t border-line pt-4">
              <Button type="button" variant="outline" onClick={() => setStep(2)}>
                <ArrowLeft size={15} /> Back
              </Button>
              <Button type="button" onClick={goNextFromStep3}>
                Next: Review &amp; Publish <ArrowRight size={15} />
              </Button>
            </div>
          </div>
        </Card>
      )}

      {/* Step 4 */}
      {step === 4 && (
        <div className="space-y-5">
          <Card title="Step 4: Review and Publish">
            <div className="grid gap-5 md:grid-cols-2">
              <div className="space-y-3 rounded-xl border border-line bg-surface/50 p-4 text-sm">
                <div className="flex items-center gap-2 font-semibold text-ink">
                  <ClipboardList size={16} className="text-accent" /> Request Details
                </div>
                <dl className="space-y-2">
                  <div>
                    <dt className="text-xs text-muted">Title</dt>
                    <dd className="font-medium text-ink">{values.title}</dd>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <dt className="text-xs text-muted">Reporting Period</dt>
                      <dd className="font-medium text-ink">{values.reporting_period}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted">Due Date</dt>
                      <dd className="font-medium text-ink">{formatDisplayDate(values.due_date)}</dd>
                    </div>
                  </div>
                  {values.description && (
                    <div>
                      <dt className="text-xs text-muted">Description</dt>
                      <dd className="text-muted">{values.description}</dd>
                    </div>
                  )}
                  {values.instructions && (
                    <div>
                      <dt className="text-xs text-muted">Instructions</dt>
                      <dd className="text-muted">{values.instructions}</dd>
                    </div>
                  )}
                </dl>
              </div>

              <div className="space-y-4">
                <div className="rounded-xl border border-line bg-surface/50 p-4 text-sm">
                  <div className="mb-2 flex items-center justify-between font-semibold text-ink">
                    <span className="flex items-center gap-2">
                      <Building2 size={16} className="text-accent" /> Selected Suppliers
                    </span>
                    <span className="rounded bg-mint px-2 py-0.5 text-xs text-brand">
                      {selectedSupplierIds.length}
                    </span>
                  </div>
                  <ul className="max-h-32 space-y-1 overflow-y-auto text-xs text-muted">
                    {suppliers
                      .filter((s) => selectedSet.has(s.id))
                      .map((s) => (
                        <li key={s.id}>
                          <span className="font-medium text-ink">{s.name}</span> ({s.code})
                        </li>
                      ))}
                  </ul>
                </div>

                <div className="rounded-xl border border-line bg-surface/50 p-4 text-sm">
                  <div className="mb-2 flex items-center justify-between font-semibold text-ink">
                    <span className="flex items-center gap-2">
                      <Leaf size={16} className="text-accent" /> Selected Metrics
                    </span>
                    <span className="rounded bg-mint px-2 py-0.5 text-xs text-brand">
                      {selectedMetrics.length}
                    </span>
                  </div>
                  <ul className="space-y-1.5 text-xs">
                    {selectedMetrics.map(({ metric, isRequired }) => (
                      <li key={metric.id} className="flex items-center justify-between">
                        <span className="text-ink">
                          {metric.name} ({metric.unit})
                        </span>
                        <span
                          className={`rounded px-2 py-0.5 font-medium ${
                            isRequired ? "bg-tint-green text-accent" : "bg-surface text-muted"
                          }`}
                        >
                          {isRequired ? "Required" : "Optional"}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
              <Button type="button" variant="outline" onClick={() => setStep(3)} disabled={submittingMode !== null}>
                <ArrowLeft size={15} /> Back
              </Button>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  loading={submittingMode === "draft"}
                  disabled={!configured || submittingMode === "active"}
                  onClick={() => void submitRequest("draft")}
                >
                  <Save size={15} /> Save as Draft
                </Button>
                <Button
                  type="button"
                  loading={submittingMode === "active"}
                  disabled={!configured || submittingMode === "draft"}
                  onClick={() => void submitRequest("active")}
                >
                  <Send size={15} /> Publish Request
                </Button>
              </div>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
