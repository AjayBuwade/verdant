// Seeded demo data. Replace with Supabase queries; the calculations take these arrays as input.
import type { Activity, DataRequest, Submission, SubmissionStatus, Supplier } from "@/types";

/** Fixed "today" so overdue/deadline results stay stable in the demo. */
export const TODAY = "2026-12-03";
export const PERIODS = ["Q3 2026", "Q2 2026"] as const;
export const ORG = { name: "Northwind Manufacturing", user: "Ajay", role: "Enterprise Admin" };

const s = (n: number, name: string, industry: string, city: string): Supplier =>
  ({ id: `s${n}`, name, code: `SUP-${String(n).padStart(3, "0")}`, industry, city });

export const suppliers: Supplier[] = [
  s(1, "Narmada Steel Works", "Metals", "Bhopal"),
  s(2, "Sahyadri Packaging", "Packaging", "Pune"),
  s(3, "Deccan Polymers", "Chemicals", "Hyderabad"),
  s(4, "Kaveri Textiles", "Textiles", "Coimbatore"),
  s(5, "Aravalli Components", "Electronics", "Jaipur"),
  s(6, "Konkan Logistics", "Logistics", "Mumbai"),
  s(7, "Vindhya Castings", "Metals", "Indore"),
  s(8, "Ganga Paper Mills", "Packaging", "Kanpur"),
  s(9, "Malabar Coatings", "Chemicals", "Kochi"),
  s(10, "Satpura Electricals", "Electronics", "Nagpur"),
  s(11, "Thar Solar Fabricators", "Energy", "Jodhpur"),
  s(12, "Brahmaputra Agro Inputs", "Agriculture", "Guwahati"),
];

const ids = (...n: number[]) => n.map((i) => `s${i}`);

export const requests: DataRequest[] = [
  { id: "r1", title: "Q3 Energy & Fuel Data", period: "Q3 2026", created: "2026-10-05", due: "2026-12-08", status: "active", supplierIds: ids(1, 2, 3, 4, 5, 6, 7, 10) },
  { id: "r2", title: "Q3 Water Consumption", period: "Q3 2026", created: "2026-10-08", due: "2026-11-20", status: "active", supplierIds: ids(3, 4, 8, 9, 12) },
  { id: "r3", title: "Q3 Waste Declaration", period: "Q3 2026", created: "2026-11-02", due: "2026-12-22", status: "active", supplierIds: ids(1, 2, 8, 11) },
  { id: "r4", title: "Q2 Environmental Baseline", period: "Q2 2026", created: "2026-07-06", due: "2026-08-15", status: "completed", supplierIds: ids(1, 2, 3, 4, 5, 6) },
  { id: "r5", title: "Q2 Water Consumption", period: "Q2 2026", created: "2026-07-10", due: "2026-08-30", status: "active", supplierIds: ids(8, 9, 12) },
];

const sub = (requestId: string, supplier: number, status: SubmissionStatus, updated: string): Submission =>
  ({ id: `${requestId}-s${supplier}`, requestId, supplierId: `s${supplier}`, status, updated });

export const submissions: Submission[] = [
  sub("r1", 1, "submitted", "2026-12-02"), sub("r1", 2, "approved", "2026-11-28"),
  sub("r1", 3, "under_review", "2026-11-30"), sub("r1", 4, "changes_requested", "2026-12-01"),
  sub("r1", 5, "draft", "2026-11-26"), sub("r1", 7, "submitted", "2026-11-29"),
  sub("r2", 3, "approved", "2026-11-18"), sub("r2", 4, "submitted", "2026-11-19"),
  sub("r2", 9, "draft", "2026-11-15"),
  sub("r3", 2, "submitted", "2026-12-03"), sub("r3", 8, "draft", "2026-11-24"),
  ...[1, 2, 3, 4, 5, 6].map((n) => sub("r4", n, "approved", `2026-08-${String(8 + n).padStart(2, "0")}`)),
  sub("r5", 8, "approved", "2026-08-27"), sub("r5", 9, "submitted", "2026-08-29"),
];

const a = (id: string, type: Activity["type"], requestId: string, date: string, supplier?: number): Activity =>
  ({ id, type, requestId, date, supplierId: supplier ? `s${supplier}` : undefined });

export const activity: Activity[] = [
  a("a1", "submitted", "r3", "2026-12-03", 2),
  a("a2", "submitted", "r1", "2026-12-02", 1),
  a("a3", "correction", "r1", "2026-12-01", 4),
  a("a4", "approved", "r1", "2026-11-28", 2),
  a("a5", "approved", "r2", "2026-11-18", 3),
  a("a6", "created", "r3", "2026-11-02"),
  a("a7", "submitted", "r5", "2026-08-29", 9),
  a("a8", "approved", "r5", "2026-08-27", 8),
  a("a9", "created", "r5", "2026-07-10"),
  a("a10", "created", "r4", "2026-07-06"),
];
