import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { stockOf } from "@/lib/cart";
import { formatINR } from "@/lib/data";
import { adminOverview } from "@/lib/server/admin";
import { Badge, Card, cell, ColourStockBadges, DataTable, formatDate, orderStatusTone, PageHeader, row, Skeleton } from "../_ui/ui";

export default function OverviewPage() {
  return (
    <>
      <PageHeader title="Overview" description="Your shop at a glance." />
      <Suspense fallback={<Skeleton rows={6} />}>
        <Overview />
      </Suspense>
    </>
  );
}

/** ₹1.2L / ₹45.6K on small screens so big numbers never overflow. */
const compactINR = (n: number) =>
  n >= 1_00_000 ? `₹${(n / 1_00_000).toFixed(1)}L` : n >= 10_000 ? `₹${(n / 1000).toFixed(1)}K` : formatINR(n);

async function Overview() {
  const s = await adminOverview();

  const stats: { label: string; value: string; full?: string; href?: string; note?: string }[] = [
    { label: "Orders today", value: String(s.todayOrders), href: "/admin/orders" },
    { label: "Sales today", value: compactINR(s.todayRevenue), full: formatINR(s.todayRevenue) },
    { label: "Sales this month", value: compactINR(s.monthRevenue), full: formatINR(s.monthRevenue), note: `${s.monthOrders} orders` },
    { label: "Orders to pack", value: String(s.openOrders), href: "/admin/orders?status=open", note: "Confirmed or processing" },
    { label: "All orders", value: String(s.totalOrders), href: "/admin/orders" },
    { label: "Customers", value: String(s.customers), href: "/admin/customers" },
    { label: "New inquiries", value: String(s.unresolvedInquiries), href: "/admin/inquiries" },
    { label: "Reviews to check", value: String(s.pendingReviews), href: "/admin/reviews" },
  ];

  return (
    <div className="space-y-6 lg:space-y-8">
      {/* 2 columns on phones, 4 from laptop up */}
      <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-5">
        {stats.map((st) => {
          const body = (
            <>
              <p className="text-xs font-medium text-muted sm:text-sm">{st.label}</p>
              <p
                className="mt-1 truncate text-[clamp(1.25rem,1rem+1.5vw,2rem)] font-bold tabular-nums"
                title={st.full}
              >
                {st.value}
              </p>
              {st.note && <p className="truncate text-xs text-muted">{st.note}</p>}
            </>
          );
          return (
            <li key={st.label}>
              {st.href ? (
                <Link href={st.href} className="block h-full rounded-xl border border-line bg-white p-3 transition-colors hover:border-forest sm:p-4 lg:p-5">
                  {body}
                </Link>
              ) : (
                <div className="h-full rounded-xl border border-line bg-white p-3 sm:p-4 lg:p-5">{body}</div>
              )}
            </li>
          );
        })}
      </ul>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card className="min-w-0">
          <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
            <h2 className="font-semibold">Recent orders</h2>
            <Link href="/admin/orders" className="inline-flex min-h-11 items-center text-sm font-semibold text-forest hover:underline">
              All orders
            </Link>
          </div>
          {s.recent.length === 0 ? (
            <p className="p-6 text-center text-sm text-muted">No orders yet. They will show up here.</p>
          ) : (
            <DataTable
              bare
              label="Recent orders"
              minWidth="min-w-[36rem]"
              columns={[{ label: "Order" }, { label: "Customer" }, { label: "Status" }, { label: "Total", align: "right" }]}
            >
              {s.recent.map((o) => (
                <tr key={o.id} className={`relative ${row}`}>
                  <td className={`${cell} whitespace-nowrap`}>
                    <Link href={`/admin/orders/${o.id}`} className="font-semibold after:absolute after:inset-0">
                      {o.orderNumber}
                    </Link>
                    <span className="block text-xs text-muted">{formatDate(o.createdAt, true)}</span>
                  </td>
                  <td className={`${cell} min-w-36 wrap-anywhere`}>
                    {o.customerName}
                    <span className="block text-xs text-muted">{o.city}</span>
                  </td>
                  <td className={cell}>
                    <Badge tone={orderStatusTone[o.status]}>{o.status}</Badge>
                  </td>
                  <td className={`${cell} whitespace-nowrap text-right font-semibold tabular-nums`}>{formatINR(o.total)}</td>
                </tr>
              ))}
            </DataTable>
          )}
        </Card>

        <Card className="min-w-0">
          <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
            <h2 className="font-semibold">Low stock</h2>
            <Link href="/admin/products" className="inline-flex min-h-11 items-center text-sm font-semibold text-forest hover:underline">
              Products
            </Link>
          </div>
          {s.lowStock.length === 0 ? (
            <p className="p-6 text-center text-sm text-muted">Everything is well stocked.</p>
          ) : (
            <DataTable bare label="Low stock" minWidth="" columns={[{ label: "Product" }, { label: "Stock", align: "right" }]}>
              {s.lowStock.slice(0, 10).map((p) => {
                const n = stockOf(p);
                const image = p.images[0] ?? p.colors[0]?.images[0];
                return (
                  <tr key={p.id} className={`relative ${row}`}>
                    <td className={cell}>
                      <Link href={`/admin/products/${p.id}`} className="flex items-center gap-3 font-medium after:absolute after:inset-0">
                        <span className="relative size-11 shrink-0 overflow-hidden rounded-md bg-[#f3eee6]">
                          {image && <Image src={image} alt="" fill sizes="44px" className="object-contain" />}
                        </span>
                        {p.name}
                      </Link>
                    </td>
                    <td className={`${cell} text-right`}>
                      {n > 0 && p.colors.length > 1 ? (
                        <span className="inline-flex flex-wrap justify-end gap-1">
                          <ColourStockBadges product={p} />
                        </span>
                      ) : (
                        <Badge tone={n === 0 ? "red" : "amber"}>{n === 0 ? "Sold out" : `${n} left`}</Badge>
                      )}
                    </td>
                  </tr>
                );
              })}
            </DataTable>
          )}
        </Card>
      </div>
    </div>
  );
}
