"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { BarChart3, CheckCircle2, Download, Droplets, Flame, Recycle, Table2, Zap } from "lucide-react";
import { CsvExportModal } from "@/components/reports/CsvExportModal";
import { Button } from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Select } from "@/components/ui/FormField";
import type { ReportsDataset } from "@/lib/calculations/reports-server";

export function ReportsOverviewClient({ dataset }: { dataset: ReportsDataset }) {
  const { rows, timeline } = dataset;

  const [periodFilter, setPeriodFilter] = useState("all");
  const [supplierFilter, setSupplierFilter] = useState("all");
  const [industryFilter, setIndustryFilter] = useState("all");
  const [metricFilter, setMetricFilter] = useState("all");
  const [verificationFilter, setVerificationFilter] = useState("all");
  const [exportOpen, setExportOpen] = useState(false);

  const periods = useMemo(
    () => Array.from(new Set(rows.map((r) => r.reportingPeriod).filter(Boolean))),
    [rows],
  );
  const suppliers = useMemo(
    () =>
      Array.from(new Map(rows.map((r) => [r.supplierId, r.supplierName])).entries()).sort((a, b) =>
        a[1].localeCompare(b[1]),
      ),
    [rows],
  );
  const industries = useMemo(
    () => Array.from(new Set(rows.map((r) => r.industry).filter(Boolean))).sort(),
    [rows],
  );

  const filtered = useMemo(() => {
    return rows.filter((r) => {
      if (periodFilter !== "all" && r.reportingPeriod !== periodFilter) return false;
      if (supplierFilter !== "all" && r.supplierId !== supplierFilter) return false;
      if (industryFilter !== "all" && r.industry !== industryFilter) return false;
      if (verificationFilter !== "all" && r.verificationStatus !== verificationFilter) return false;
      if (metricFilter === "electricity" && r.electricityKwh === null) return false;
      if (metricFilter === "fuel" && r.dieselLitres === null && r.petrolLitres === null && r.lpgKg === null) {
        return false;
      }
      if (metricFilter === "water" && r.waterM3 === null) return false;
      if (metricFilter === "waste" && r.wasteKg === null) return false;
      return true;
    });
  }, [rows, periodFilter, supplierFilter, industryFilter, metricFilter, verificationFilter]);

  const summary = useMemo(() => {
    let electricity = 0;
    let liquidFuel = 0;
    let lpg = 0;
    let water = 0;
    let waste = 0;
    const uniqueSuppliers = new Set<string>();

    for (const r of filtered) {
      uniqueSuppliers.add(r.supplierId);
      electricity += r.electricityKwh ?? 0;
      liquidFuel += (r.dieselLitres ?? 0) + (r.petrolLitres ?? 0);
      lpg += r.lpgKg ?? 0;
      water += r.waterM3 ?? 0;
      waste += r.wasteKg ?? 0;
    }

    return {
      electricity,
      liquidFuel,
      lpg,
      water,
      waste,
      completeSuppliers: uniqueSuppliers.size,
    };
  }, [filtered]);

  // Aggregate per supplier across filtered periods for clear bar charts
  const bySupplier = useMemo(() => {
    const map = new Map<
      string,
      {
        name: string;
        electricity: number;
        diesel: number;
        petrol: number;
        lpg: number;
        water: number;
        waste: number;
      }
    >();

    for (const r of filtered) {
      const cur = map.get(r.supplierId) ?? {
        name: r.supplierName,
        electricity: 0,
        diesel: 0,
        petrol: 0,
        lpg: 0,
        water: 0,
        waste: 0,
      };
      cur.electricity += r.electricityKwh ?? 0;
      cur.diesel += r.dieselLitres ?? 0;
      cur.petrol += r.petrolLitres ?? 0;
      cur.lpg += r.lpgKg ?? 0;
      cur.water += r.waterM3 ?? 0;
      cur.waste += r.wasteKg ?? 0;
      map.set(r.supplierId, cur);
    }

    return Array.from(map.values()).slice(0, 12);
  }, [filtered]);

  const activePeriodLabel = periodFilter === "all" ? "All Reporting Periods" : periodFilter;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-ink">Reports &amp; Analytics</h1>
          <p className="text-sm text-muted">
            Approved environmental metrics across suppliers · {activePeriodLabel}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/reports/supplier-data"
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-line bg-card px-4 text-sm font-medium text-ink hover:bg-surface"
          >
            <Table2 size={15} /> Supplier Data Table
          </Link>
          <Button type="button" onClick={() => setExportOpen(true)} disabled={rows.length === 0}>
            <Download size={15} /> Export CSV
          </Button>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="flex w-fit gap-1 rounded-xl border border-line bg-card p-1">
        <Link href="/reports" className="rounded-lg bg-mint px-3.5 py-1.5 text-xs font-semibold text-brand">
          Analytics Overview
        </Link>
        <Link
          href="/reports/supplier-data"
          className="rounded-lg px-3.5 py-1.5 text-xs font-medium text-muted hover:bg-surface hover:text-ink"
        >
          Supplier Data Table
        </Link>
      </div>

      {/* Filters */}
      <div className="grid gap-3 rounded-2xl border border-line bg-card p-4 sm:grid-cols-2 lg:grid-cols-5">
        <Select aria-label="Reporting period filter" value={periodFilter} onChange={(e) => setPeriodFilter(e.target.value)}>
          <option value="all">All Periods</option>
          {periods.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </Select>
        <Select aria-label="Supplier filter" value={supplierFilter} onChange={(e) => setSupplierFilter(e.target.value)}>
          <option value="all">All Suppliers</option>
          {suppliers.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </Select>
        <Select aria-label="Industry filter" value={industryFilter} onChange={(e) => setIndustryFilter(e.target.value)}>
          <option value="all">All Industries</option>
          {industries.map((ind) => (
            <option key={ind} value={ind}>
              {ind}
            </option>
          ))}
        </Select>
        <Select aria-label="Metric filter" value={metricFilter} onChange={(e) => setMetricFilter(e.target.value)}>
          <option value="all">All Metrics</option>
          <option value="electricity">Electricity (kWh)</option>
          <option value="fuel">Fuels (Diesel / Petrol / LPG)</option>
          <option value="water">Water (m³)</option>
          <option value="waste">Waste (kg / tonnes)</option>
        </Select>
        <Select
          aria-label="Verification status filter"
          value={verificationFilter}
          onChange={(e) => setVerificationFilter(e.target.value)}
        >
          <option value="all">All Verification Statuses</option>
          <option value="verified">Verified</option>
          <option value="unverified">Unverified</option>
          <option value="pending">Pending</option>
          <option value="flagged">Flagged</option>
        </Select>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <div className="rounded-2xl border border-line bg-tint-green p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-accent">
            <Zap size={14} /> Approved Electricity
          </div>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-ink">
            {summary.electricity.toLocaleString()}
          </p>
          <p className="text-xs text-muted">kWh · {activePeriodLabel}</p>
        </div>

        <div className="rounded-2xl border border-line bg-tint-amber p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-amber">
            <Flame size={14} /> Fuel Consumption
          </div>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-ink">
            {summary.liquidFuel.toLocaleString()} <span className="text-sm font-normal">L</span>
          </p>
          <p className="text-xs text-muted">
            Diesel + Petrol · LPG: {summary.lpg.toLocaleString()} kg
          </p>
        </div>

        <div className="rounded-2xl border border-line bg-tint-blue p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-blue">
            <Droplets size={14} /> Water Consumption
          </div>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-ink">
            {summary.water.toLocaleString()}
          </p>
          <p className="text-xs text-muted">m³ · {activePeriodLabel}</p>
        </div>

        <div className="rounded-2xl border border-line bg-tint-purple p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-purple">
            <Recycle size={14} /> Waste Generated
          </div>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-ink">
            {summary.waste.toLocaleString()}
          </p>
          <p className="text-xs text-muted">kg total ({(summary.waste / 1000).toFixed(2)} tonnes)</p>
        </div>

        <div className="rounded-2xl border border-line bg-card p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-muted">
            <CheckCircle2 size={14} className="text-accent" /> Suppliers w/ Complete Data
          </div>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-ink">
            {summary.completeSuppliers}
          </p>
          <p className="text-xs text-muted">Approved records: {filtered.length}</p>
        </div>
      </div>

      {filtered.length === 0 && timeline.length === 0 ? (
        <EmptyState
          icon={BarChart3}
          title="No approved environmental data yet"
          description="Environmental analytics only include submissions that have been approved through the review workflow."
          action={
            <Link
              href="/submissions"
              className="inline-flex h-10 items-center rounded-lg bg-brand px-4 text-sm font-medium text-white hover:bg-brand-btn"
            >
              View Submissions
            </Link>
          }
        />
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          {(metricFilter === "all" || metricFilter === "electricity") && (
            <Card title={`Electricity Consumption by Supplier (kWh · ${activePeriodLabel})`}>
              {bySupplier.length === 0 ? (
                <p className="py-12 text-center text-sm text-muted">No approved electricity data for this filter.</p>
              ) : (
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={bySupplier} margin={{ top: 8, right: 12, left: 0, bottom: 16 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e8eae8" />
                      <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip formatter={(v) => [`${Number(v).toLocaleString()} kWh`, "Electricity"]} />
                      <Bar dataKey="electricity" name="Electricity (kWh)" fill="#14804f" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>
          )}

          {(metricFilter === "all" || metricFilter === "fuel") && (
            <Card title={`Fuel Consumption by Supplier (L / kg · ${activePeriodLabel})`}>
              {bySupplier.length === 0 ? (
                <p className="py-12 text-center text-sm text-muted">No approved fuel data for this filter.</p>
              ) : (
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={bySupplier} margin={{ top: 8, right: 12, left: 0, bottom: 16 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e8eae8" />
                      <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: "12px" }} />
                      <Bar dataKey="diesel" name="Diesel (litres)" fill="#a86608" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="petrol" name="Petrol (litres)" fill="#d08a1e" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="lpg" name="LPG (kg)" fill="#6a4fc4" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>
          )}

          {(metricFilter === "all" || metricFilter === "water") && (
            <Card title={`Water Consumption by Supplier (m³ · ${activePeriodLabel})`}>
              {bySupplier.length === 0 ? (
                <p className="py-12 text-center text-sm text-muted">No approved water data for this filter.</p>
              ) : (
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={bySupplier} margin={{ top: 8, right: 12, left: 0, bottom: 16 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e8eae8" />
                      <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip formatter={(v) => [`${Number(v).toLocaleString()} m³`, "Water"]} />
                      <Bar dataKey="water" name="Water (m³)" fill="#1f6fb2" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>
          )}

          {(metricFilter === "all" || metricFilter === "waste") && (
            <Card title={`Waste Generation by Supplier (kg · ${activePeriodLabel})`}>
              {bySupplier.length === 0 ? (
                <p className="py-12 text-center text-sm text-muted">No approved waste data for this filter.</p>
              ) : (
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={bySupplier} margin={{ top: 8, right: 12, left: 0, bottom: 16 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e8eae8" />
                      <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip formatter={(v) => [`${Number(v).toLocaleString()} kg`, "Waste"]} />
                      <Bar dataKey="waste" name="Waste (kg)" fill="#6a4fc4" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>
          )}

          <Card title="Submission Completion Over Time" className="lg:col-span-2">
            {timeline.length === 0 ? (
              <p className="py-12 text-center text-sm text-muted">No submission timeline records yet.</p>
            ) : (
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={timeline} margin={{ top: 8, right: 12, left: 0, bottom: 16 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e8eae8" />
                    <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: "12px" }} />
                    <Area
                      type="monotone"
                      dataKey="submitted"
                      name="Submitted"
                      stroke="#1f6fb2"
                      fill="#ebf4fb"
                    />
                    <Area
                      type="monotone"
                      dataKey="approved"
                      name="Approved"
                      stroke="#14804f"
                      fill="#e1f0e9"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>
        </div>
      )}

      <CsvExportModal open={exportOpen} onClose={() => setExportOpen(false)} rows={rows} />
    </div>
  );
}
