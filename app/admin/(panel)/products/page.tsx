import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { adminCategories, adminProducts } from "@/lib/server/admin";
import { btn, PageHeader, Skeleton } from "../../_ui/ui";
import ProductsList from "./ProductsList";

export const metadata: Metadata = { title: "Products" };

export default function ProductsPage() {
  return (
    <>
      <PageHeader
        title="Products"
        description="Add, edit, hide and reorder products. Changes show on the shop straight away."
        actions={
          <Link href="/admin/products/new" className={btn.primary}>
            Add Product
          </Link>
        }
      />
      <Suspense fallback={<Skeleton rows={8} />}>
        <Products />
      </Suspense>
    </>
  );
}

async function Products() {
  const [products, categories] = await Promise.all([adminProducts(), adminCategories()]);
  return <ProductsList products={products} categories={categories} />;
}
