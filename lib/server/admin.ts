import "server-only";
import { connection } from "next/server";
import { needsStock, stockOf } from "../cart";
import { ORDER_STATUSES, type Category, type Coupon, type HeroSlide, type Order, type OrderStatus, type Product } from "../types";
import { getSettings } from "./catalog";
import { PRODUCT_COLUMNS, toCategory, toCoupon, toHeroSlide, toOrder, toProduct } from "./mappers";
import { requireAdmin } from "./session";
import { allRows, db, must } from "./supabase";

// Reads for the admin panel: always fresh, never cached, admin only.
async function admin() {
  await connection();
  await requireAdmin();
  return db();
}

export async function adminCategories(): Promise<(Category & { productCount: number })[]> {
  const sb = await admin();
  const [cats, prods] = await Promise.all([
    sb.from("categories").select("*").order("sort_order").order("name"),
    allRows((from, to) => sb.from("products").select("category_id").order("id").range(from, to)),
  ]);
  const counts = new Map<string, number>();
  for (const p of prods) {
    if (p.category_id) counts.set(p.category_id, (counts.get(p.category_id) ?? 0) + 1);
  }
  return (must(cats) ?? []).map((c) => ({ ...toCategory(c), productCount: counts.get(c.id) ?? 0 }));
}

export async function adminProducts(): Promise<Product[]> {
  const sb = await admin();
  const rows = await allRows((from, to) =>
    sb
      .from("products")
      .select(PRODUCT_COLUMNS)
      .order("sort_order")
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, to),
  );
  return rows.map((r) => toProduct(r));
}

export async function adminProduct(id: string): Promise<Product | null> {
  const sb = await admin();
  const { data } = await sb.from("products").select(PRODUCT_COLUMNS).eq("id", id).maybeSingle();
  return data ? toProduct(data) : null;
}

export const ORDERS_PER_PAGE = 30;

type OrderFilter = { status?: string; q?: string; page?: number; customer?: string };

export async function adminOrders(opts: OrderFilter): Promise<{ orders: Order[]; total: number; page: number }> {
  const sb = await admin();
  const page = Math.max(1, opts.page ?? 1);
  let query = sb
    .from("orders")
    .select("*", { count: "exact" })
    .order("created_at", { ascending: false })
    .range((page - 1) * ORDERS_PER_PAGE, page * ORDERS_PER_PAGE - 1);
  if (opts.customer) query = query.eq("customer_id", opts.customer);
  if (opts.status === "open") query = query.in("status", ["Confirmed", "Processing"]);
  else if (opts.status && opts.status !== "all") query = query.eq("status", opts.status);
  const q = opts.q?.trim().replace(/[%,()]/g, " ");
  if (q) {
    query = query.or(
      `order_number.ilike.%${q}%,customer_name.ilike.%${q}%,phone.ilike.%${q}%,email.ilike.%${q}%,city.ilike.%${q}%`,
    );
  }
  const res = await query;
  // A page past the end (an old link, or its last order was deleted): show the first one.
  if (res.error?.code === "PGRST103" && page > 1) return adminOrders({ ...opts, page: 1 });
  return { orders: (must(res) ?? []).map(toOrder), total: res.count ?? 0, page };
}

export async function adminOrder(id: string): Promise<Order | null> {
  const sb = await admin();
  const { data } = await sb.from("orders").select("*").eq("id", id).maybeSingle();
  return data ? toOrder(data) : null;
}

export async function adminOrderCounts(customer?: string): Promise<Record<OrderStatus | "all" | "open", number>> {
  const sb = await admin();
  const out = { all: 0, open: 0, Confirmed: 0, Processing: 0, Shipped: 0, Delivered: 0, Cancelled: 0 };
  await Promise.all(
    ORDER_STATUSES.map(async (status) => {
      let query = sb.from("orders").select("id", { count: "exact", head: true }).eq("status", status);
      if (customer) query = query.eq("customer_id", customer);
      const res = await query;
      must(res);
      out[status] = res.count ?? 0;
    }),
  );
  out.open = out.Confirmed + out.Processing;
  out.all = ORDER_STATUSES.reduce((sum, s) => sum + out[s], 0);
  return out;
}

export async function adminCustomerName(id: string): Promise<string | null> {
  const sb = await admin();
  const { data } = await sb.from("customers").select("name").eq("id", id).maybeSingle();
  return data?.name ?? null;
}

export type AdminCustomer = {
  id: string;
  name: string;
  email: string;
  phone: string;
  isBlocked: boolean;
  createdAt: string;
  lastLoginAt: string | null;
  orders: number;
  spent: number;
};

export async function adminCustomers(): Promise<AdminCustomer[]> {
  const sb = await admin();
  const [cs, os] = await Promise.all([
    allRows((from, to) =>
      sb
        .from("customers")
        .select("id, name, email, phone, is_blocked, created_at, last_login_at")
        .order("created_at", { ascending: false })
        .order("id")
        .range(from, to),
    ),
    allRows((from, to) =>
      sb.from("orders").select("customer_id, total, status").not("customer_id", "is", null).order("id").range(from, to),
    ),
  ]);
  const agg = new Map<string, { orders: number; spent: number }>();
  for (const o of os) {
    const a = agg.get(o.customer_id) ?? { orders: 0, spent: 0 };
    a.orders += 1;
    if (o.status !== "Cancelled") a.spent += o.total;
    agg.set(o.customer_id, a);
  }
  return cs.map((c) => ({
    id: c.id,
    name: c.name,
    email: c.email,
    phone: c.phone,
    isBlocked: c.is_blocked,
    createdAt: c.created_at,
    lastLoginAt: c.last_login_at,
    ...(agg.get(c.id) ?? { orders: 0, spent: 0 }),
  }));
}

export async function adminCustomerOrders(customerId: string): Promise<Order[]> {
  const sb = await admin();
  const rows = must(
    await sb.from("orders").select("*").eq("customer_id", customerId).order("created_at", { ascending: false }),
  );
  return (rows ?? []).map(toOrder);
}

export async function adminCoupons(): Promise<Coupon[]> {
  const sb = await admin();
  return (must(await sb.from("coupons").select("*").order("created_at", { ascending: false })) ?? []).map(toCoupon);
}

export type AdminReview = {
  id: string;
  productId: string;
  productName: string;
  productSlug: string;
  name: string;
  title: string;
  body: string;
  rating: number;
  contact: string;
  /** Written from a customer account by someone who received the product. */
  verified: boolean;
  status: "pending" | "approved" | "rejected";
  isFeatured: boolean;
  createdAt: string;
};

export async function adminReviews(): Promise<AdminReview[]> {
  const sb = await admin();
  const rows = must(
    await sb.from("reviews").select("*, products(name, slug)").order("created_at", { ascending: false }).limit(500),
  );
  return (rows ?? []).map((r) => ({
    id: r.id,
    productId: r.product_id,
    productName: r.products?.name ?? "Deleted product",
    productSlug: r.products?.slug ?? "",
    name: r.name,
    title: r.title,
    body: r.body,
    rating: r.rating,
    contact: r.contact,
    verified: !!r.customer_id,
    status: r.status,
    isFeatured: r.is_featured,
    createdAt: r.created_at,
  }));
}

export type AdminInquiry = {
  id: string;
  name: string;
  phone: string;
  email: string;
  topic: string;
  message: string;
  status: "unresolved" | "resolved";
  createdAt: string;
};

export async function adminInquiries(): Promise<AdminInquiry[]> {
  const sb = await admin();
  const rows = must(await sb.from("inquiries").select("*").order("created_at", { ascending: false }).limit(500));
  return (rows ?? []).map((r) => ({
    id: r.id,
    name: r.name,
    phone: r.phone,
    email: r.email,
    topic: r.topic,
    message: r.message,
    status: r.status,
    createdAt: r.created_at,
  }));
}

export async function adminHeroSlides(): Promise<HeroSlide[]> {
  const sb = await admin();
  return (must(await sb.from("hero_slides").select("*").order("sort_order").order("created_at")) ?? []).map(toHeroSlide);
}

export async function adminSettings() {
  await admin();
  return getSettings();
}

/** Badge numbers for the sidebar. */
export async function adminBadges() {
  const sb = await admin();
  const head = { count: "exact" as const, head: true };
  const [orders, inquiries, reviews] = await Promise.all([
    sb.from("orders").select("id", head).in("status", ["Confirmed", "Processing"]),
    sb.from("inquiries").select("id", head).eq("status", "unresolved"),
    sb.from("reviews").select("id", head).eq("status", "pending"),
  ]);
  return { orders: orders.count ?? 0, inquiries: inquiries.count ?? 0, reviews: reviews.count ?? 0 };
}

/** Numbers and lists for the dashboard overview. */
export async function adminOverview() {
  const sb = await admin();
  // "Today" and "this month" in India.
  const ist = (d: Date) => new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 10);
  const today = ist(new Date());
  const monthStart = new Date(`${today.slice(0, 7)}-01T00:00:00+05:30`).toISOString();

  const [recent, allOrders, thisMonth, products, customers, badges] = await Promise.all([
    sb.from("orders").select("*").order("created_at", { ascending: false }).limit(8),
    sb.from("orders").select("id", { count: "exact", head: true }),
    allRows((from, to) =>
      sb
        .from("orders")
        .select("total, created_at")
        .gte("created_at", monthStart)
        .neq("status", "Cancelled")
        .order("id")
        .range(from, to),
    ),
    allRows((from, to) => sb.from("products").select(PRODUCT_COLUMNS).eq("is_active", true).order("id").range(from, to)),
    sb.from("customers").select("id", { count: "exact", head: true }),
    adminBadges(),
  ]);
  must(allOrders);
  const todays = thisMonth.filter((o) => ist(new Date(o.created_at)) === today);

  const lowStock = products
    .map((r) => toProduct(r))
    .filter(needsStock)
    .sort((a, b) => stockOf(a) - stockOf(b));

  return {
    todayOrders: todays.length,
    todayRevenue: todays.reduce((s, o) => s + o.total, 0),
    monthRevenue: thisMonth.reduce((s, o) => s + o.total, 0),
    monthOrders: thisMonth.length,
    totalOrders: allOrders.count ?? 0,
    openOrders: badges.orders,
    customers: customers.count ?? 0,
    unresolvedInquiries: badges.inquiries,
    pendingReviews: badges.reviews,
    lowStock,
    recent: (must(recent) ?? []).map(toOrder),
  };
}
