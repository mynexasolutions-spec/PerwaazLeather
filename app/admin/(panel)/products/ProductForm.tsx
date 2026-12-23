"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { discountPercent, slugify } from "@/lib/data";
import type { Category, Product, ProductColor, StoreData } from "@/lib/types";
import { saveProduct, type ProductInput, type SavedProduct } from "../../_actions/catalog";
import ImageUploader from "../../_ui/ImageUploader";
import LivePreview from "../../_ui/LivePreview";
import { useRunAction } from "../../_ui/Toast";
import { btn, Card, CardTitle, Field, inputCls, selectCls, Toggle } from "../../_ui/ui";

type Draft = Omit<ProductInput, "price" | "mrp" | "stock" | "lowStockAt" | "colors"> & {
  price: string;
  mrp: string;
  stock: string;
  lowStockAt: string;
  colors: (Omit<ProductColor, "stock"> & { stock: string; key: string })[];
};

const toDraft = (p: Product | null): Draft => ({
  id: p?.id,
  name: p?.name ?? "",
  slug: p?.slug ?? "",
  categoryId: p?.categoryId ?? null,
  images: p?.images ?? [],
  price: p ? String(p.price) : "",
  mrp: p ? String(p.mrp) : "",
  stock: p ? String(p.stock) : "10",
  lowStockAt: p ? String(p.lowStockAt) : "3",
  colors: (p?.colors ?? []).map((c) => ({ ...c, stock: String(c.stock), key: c.id })),
  code: p?.code ?? "",
  size: p?.size ?? "",
  material: p?.material ?? "",
  description: p?.description ?? "",
  highlights: p?.highlights.length ? p.highlights : [""],
  featured: p?.featured ?? false,
  isNew: p?.isNew ?? !p,
  isActive: p?.isActive ?? true,
});

const colorId = (c: Draft["colors"][number]) => c.id || slugify(c.name) || c.key;

const stockIn = (d: Draft): ProductInput["stockWas"] => ({
  main: num(d.stock),
  colors: Object.fromEntries(d.colors.map((c) => [colorId(c), num(c.stock)])),
});

const num = (s: string) => (s.trim() === "" ? NaN : Number(s));

export default function ProductForm({
  product,
  categories,
  store,
}: {
  product: Product | null;
  categories: Category[];
  store: StoreData;
}) {
  const router = useRouter();
  const run = useRunAction();
  const [pending, start] = useTransition();
  const [d, setD] = useState<Draft>(() => toDraft(product));
  const [saved, setSaved] = useState(() => JSON.stringify(toDraft(product)));
  // Stock as last loaded or saved, so saving other changes never undoes an order.
  const [stockWas, setStockWas] = useState(() => (product ? stockIn(toDraft(product)) : undefined));
  const [slugTouched, setSlugTouched] = useState(!!product);
  const [tab, setTab] = useState<"edit" | "preview">("edit");
  const dirty = JSON.stringify(d) !== saved;

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));

  // Warn before leaving with unsaved changes.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const price = num(d.price);
  const mrp = num(d.mrp);
  const off = price >= 0 && mrp > price ? discountPercent(price, mrp) : 0;

  // The draft as the storefront sees it, for the preview.
  const previewProduct: Product = useMemo(
    () => ({
      id: d.id ?? "",
      slug: d.slug || "new-product",
      name: d.name || "Product name",
      category: categories.find((c) => c.id === d.categoryId)?.slug ?? "",
      categoryId: d.categoryId,
      images: d.images,
      price: Number.isFinite(price) ? price : 0,
      mrp: Number.isFinite(mrp) ? Math.max(mrp, price || 0) : price || 0,
      stock: Number(d.stock) || 0,
      lowStockAt: Number(d.lowStockAt) || 0,
      colors: d.colors.map((c) => ({ id: c.id || c.key, name: c.name || "Colour", hex: c.hex, images: c.images, stock: Number(c.stock) || 0 })),
      code: d.code.trim() || undefined,
      size: d.size.trim() || undefined,
      material: d.material.trim() || undefined,
      description: d.description,
      highlights: d.highlights.filter((h) => h.trim()),
      featured: d.featured,
      isNew: d.isNew,
      isActive: d.isActive,
      sortOrder: 0,
      rating: product?.rating ?? 0,
      reviews: product?.reviews ?? 0,
    }),
    [d, price, mrp, categories, product],
  );
  const message = useMemo(() => ({ kind: "product" as const, store, product: previewProduct }), [store, previewProduct]);

  const onSave = () =>
    start(async () => {
      const input: ProductInput = {
        ...d,
        price: num(d.price),
        mrp: d.mrp.trim() === "" ? num(d.price) : num(d.mrp),
        // With colours this box is hidden and not used, so an empty one must not stop the save.
        stock: d.colors.length > 0 ? num(d.stock) || 0 : num(d.stock),
        stockWas,
        lowStockAt: num(d.lowStockAt),
        colors: d.colors.map(({ key, ...c }) => ({ ...c, id: colorId({ ...c, key }), stock: num(c.stock) })),
        highlights: d.highlights.filter((h) => h.trim()),
      };
      const result: { saved?: SavedProduct } = {};
      const ok = await run(async () => {
        const res = await saveProduct(input);
        if (res.ok) result.saved = res.data;
        return res;
      }, product ? "Product saved" : "Product added");
      if (!ok) return;
      const saved = result.saved;
      // Show the live stock if orders changed it meanwhile.
      const next: Draft = saved
        ? {
            ...d,
            stock: String(saved.stock),
            colors: d.colors.map((c) => ({ ...c, stock: String(saved.colors.find((x) => x.id === colorId(c))?.stock ?? c.stock) })),
          }
        : d;
      setD((x) => (x === d ? next : x));
      setSaved(JSON.stringify(next));
      setStockWas(stockIn(next));
      if (!product && saved) router.replace(`/admin/products/${saved.id}`);
    });

  const colourRow = (c: Draft["colors"][number], i: number) => {
    const upd = (patch: Partial<Draft["colors"][number]>) =>
      set("colors", d.colors.map((x, j) => (j === i ? { ...x, ...patch } : x)));
    return (
      <li key={c.key} className="rounded-lg border border-line p-3">
        <div className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_auto_minmax(0,1fr)_auto] sm:items-end">
          <Field label="Colour name" htmlFor={`cn-${c.key}`}>
            <input
              id={`cn-${c.key}`}
              value={c.name}
              onChange={(e) => upd({ name: e.target.value, ...(product?.colors.some((x) => x.id === c.id) ? {} : { id: slugify(e.target.value) }) })}
              placeholder="e.g. Tan"
              className={inputCls}
            />
          </Field>
          <Field label="Swatch" htmlFor={`ch-${c.key}`}>
            <input
              id={`ch-${c.key}`}
              type="color"
              value={c.hex}
              onChange={(e) => upd({ hex: e.target.value })}
              className="block h-11 w-16 cursor-pointer rounded-md border border-line bg-white p-1"
            />
          </Field>
          <Field label="Stock" htmlFor={`cs-${c.key}`}>
            <input
              id={`cs-${c.key}`}
              type="number"
              min={0}
              inputMode="numeric"
              value={c.stock}
              onChange={(e) => upd({ stock: e.target.value })}
              className={`${inputCls} tabular-nums`}
            />
          </Field>
          <button
            type="button"
            onClick={() => set("colors", d.colors.filter((_, j) => j !== i))}
            className={btn.danger}
          >
            Remove
          </button>
        </div>
        <div className="mt-3">
          <ImageUploader
            label={`Photos of ${c.name || "this colour"}`}
            hint="Optional. Without photos, the main product photos are shown."
            value={c.images}
            onChange={(images) => upd({ images })}
            folder="products"
          />
        </div>
      </li>
    );
  };

  const form = (
    <div className="space-y-5">
      <Card className="p-4 sm:p-5">
        <CardTitle>Basics</CardTitle>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Product name" htmlFor="pf-name" className="sm:col-span-2">
            <input
              id="pf-name"
              value={d.name}
              onChange={(e) => {
                const name = e.target.value;
                setD((x) => ({ ...x, name, ...(slugTouched ? {} : { slug: slugify(name) }) }));
              }}
              className={inputCls}
            />
          </Field>
          <Field label="Web address" htmlFor="pf-slug" hint={`Page link: /shop/${d.slug || "…"}`}>
            <input
              id="pf-slug"
              value={d.slug}
              onChange={(e) => {
                setSlugTouched(true);
                set("slug", e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-"));
              }}
              className={inputCls}
            />
          </Field>
          <Field label="Category" htmlFor="pf-cat">
            <select
              id="pf-cat"
              value={d.categoryId ?? ""}
              onChange={(e) => set("categoryId", e.target.value || null)}
              className={selectCls}
            >
              <option value="">No category</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.isActive ? "" : " (hidden)"}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Product code" htmlFor="pf-code" optional hint="e.g. WC1. Shown on the product card.">
            <input id="pf-code" value={d.code} onChange={(e) => set("code", e.target.value)} className={inputCls} />
          </Field>
          <Field label="Size" htmlFor="pf-size" optional hint="e.g. 7 Inch (Custom also)">
            <input id="pf-size" value={d.size} onChange={(e) => set("size", e.target.value)} className={inputCls} />
          </Field>
          <Field label="Material" htmlFor="pf-material" optional hint="e.g. Genuine Buffalo Leather">
            <input id="pf-material" value={d.material} onChange={(e) => set("material", e.target.value)} className={inputCls} />
          </Field>
          <Field label="Description" htmlFor="pf-desc" className="sm:col-span-2">
            <textarea
              id="pf-desc"
              rows={5}
              value={d.description}
              onChange={(e) => set("description", e.target.value)}
              className={`${inputCls} py-2`}
            />
          </Field>
          <div className="sm:col-span-2">
            <p className="mb-1 text-sm font-semibold">Highlights</p>
            <p className="mb-2 text-xs text-muted">Short points shown with a tick, e.g. “Hand-stitched in Kanpur”.</p>
            <ul className="space-y-2">
              {d.highlights.map((h, i) => (
                <li key={i} className="flex gap-2">
                  <label htmlFor={`hl-${i}`} className="sr-only">
                    Highlight {i + 1}
                  </label>
                  <input
                    id={`hl-${i}`}
                    value={h}
                    onChange={(e) => set("highlights", d.highlights.map((x, j) => (j === i ? e.target.value : x)))}
                    className={inputCls}
                  />
                  <button
                    type="button"
                    onClick={() => set("highlights", d.highlights.length > 1 ? d.highlights.filter((_, j) => j !== i) : [""])}
                    aria-label={`Remove highlight ${i + 1}`}
                    className={btn.ghost}
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
            {d.highlights.length < 12 && (
              <button type="button" onClick={() => set("highlights", [...d.highlights, ""])} className={`${btn.secondary} mt-2`}>
                Add highlight
              </button>
            )}
          </div>
        </div>
      </Card>

      <Card className="p-4 sm:p-5">
        <CardTitle hint="The first photo is the main one on cards and the product page. Square photos on a plain background look best.">
          Photos
        </CardTitle>
        <ImageUploader label="Product photos" value={d.images} onChange={(v) => set("images", v)} folder="products" />
      </Card>

      <Card className="p-4 sm:p-5">
        <CardTitle>Price and stock</CardTitle>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Field label="Price (₹)" htmlFor="pf-price">
            <input id="pf-price" type="number" min={0} inputMode="numeric" value={d.price} onChange={(e) => set("price", e.target.value)} className={`${inputCls} tabular-nums`} />
          </Field>
          <Field label="MRP (₹)" htmlFor="pf-mrp" hint={off > 0 ? `Shows ${off}% OFF` : "Same as price: no discount shown"}>
            <input id="pf-mrp" type="number" min={0} inputMode="numeric" value={d.mrp} onChange={(e) => set("mrp", e.target.value)} className={`${inputCls} tabular-nums`} />
          </Field>
          {d.colors.length === 0 && (
            <Field label="In stock" htmlFor="pf-stock">
              <input id="pf-stock" type="number" min={0} inputMode="numeric" value={d.stock} onChange={(e) => set("stock", e.target.value)} className={`${inputCls} tabular-nums`} />
            </Field>
          )}
          <Field label="Low stock alert at" htmlFor="pf-low" hint="Shows “Only N left”">
            <input id="pf-low" type="number" min={0} inputMode="numeric" value={d.lowStockAt} onChange={(e) => set("lowStockAt", e.target.value)} className={`${inputCls} tabular-nums`} />
          </Field>
        </div>
      </Card>

      <Card className="p-4 sm:p-5">
        <CardTitle hint="Add colours if this product comes in more than one. Each colour has its own stock and, if you like, its own photos.">
          Colours
        </CardTitle>
        {d.colors.length > 0 && <ul className="mb-3 space-y-3">{d.colors.map(colourRow)}</ul>}
        <button
          type="button"
          onClick={() =>
            set("colors", [...d.colors, { key: crypto.randomUUID(), id: "", name: "", hex: "#8b4a2b", images: [], stock: d.colors.length ? "0" : d.stock }])
          }
          className={btn.secondary}
        >
          Add colour
        </button>
      </Card>

      <Card className="p-4 sm:p-5">
        <CardTitle>Visibility</CardTitle>
        <div className="grid gap-1 sm:grid-cols-3">
          <Toggle checked={d.isActive} onChange={(v) => set("isActive", v)} label="Show on the shop" description="Off hides it everywhere" />
          <Toggle checked={d.featured} onChange={(v) => set("featured", v)} label="Featured" description="Shown on the home page" />
          <Toggle checked={d.isNew} onChange={(v) => set("isNew", v)} label="New badge" description="Shows a “New” label" />
        </div>
      </Card>
    </div>
  );

  return (
    <>
      {/* Below 1280px: switch between the form and the preview */}
      <div role="tablist" aria-label="Edit or preview" className="mb-4 grid grid-cols-2 rounded-lg border border-line bg-white p-1 xl:hidden">
        {(["edit", "preview"] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className="min-h-11 rounded-md text-sm font-semibold text-muted aria-selected:bg-forest aria-selected:text-white"
          >
            {t === "edit" ? "Edit" : "Preview"}
          </button>
        ))}
      </div>

      <div className="grid items-start gap-6 pb-24 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className={tab === "edit" ? "" : "hidden xl:block"}>{form}</div>
        <div className={`xl:sticky xl:top-6 ${tab === "preview" ? "" : "hidden xl:block"}`}>
          <LivePreview message={message} title="Product page preview" />
        </div>
      </div>

      {/* Save bar */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white/95 backdrop-blur lg:left-64">
        <div className="mx-auto flex max-w-[1800px] items-center justify-between gap-3 px-[clamp(1rem,3vw,2.5rem)] py-3">
          <p className="text-sm text-muted" aria-live="polite">
            {dirty ? "You have unsaved changes." : product ? "All changes saved." : ""}
          </p>
          <div className="flex gap-2">
            {product && (
              <a href={`/shop/${product.slug}`} target="_blank" rel="noopener noreferrer" className={btn.secondary}>
                View on shop
              </a>
            )}
            {!product && (
              <Link href="/admin/products" className={btn.secondary}>
                Cancel
              </Link>
            )}
            <button type="button" onClick={onSave} disabled={pending || (!dirty && !!product)} className={btn.primary}>
              {pending ? "Saving…" : product ? "Save Changes" : "Add Product"}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
