"use client";

import Image from "next/image";
import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { needsStock, stockOf } from "@/lib/cart";
import { formatINR } from "@/lib/data";
import type { Category, Product } from "@/lib/types";
import { deleteProduct, reorderProducts, setColorStock, setProductFlag, setProductStock } from "../../_actions/catalog";
import { useRunAction } from "../../_ui/Toast";
import { actionsCell, Badge, btnSm, cell, ColourStockBadges, DataTable, EmptyState, inputCls, row, selectCls, Toggle } from "../../_ui/ui";

const stockInput =
  "min-h-11 w-20 rounded-md border border-line bg-white px-2 text-base tabular-nums outline-none focus:border-forest focus:ring-2 focus:ring-forest/20 lg:min-h-9";

export default function ProductsList({ products, categories }: { products: Product[]; categories: Category[] }) {
  const run = useRunAction();
  const [moving, startMove] = useTransition();
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("all");
  const [show, setShow] = useState<"all" | "live" | "hidden" | "low">("all");

  const catName = (id: string | null) => categories.find((c) => c.id === id)?.name ?? "No category";
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const list = products.filter((p) => {
    if (cat !== "all" && (cat === "none" ? p.categoryId : p.categoryId !== cat)) return false;
    if (show === "live" && !p.isActive) return false;
    if (show === "hidden" && p.isActive) return false;
    if (show === "low" && !needsStock(p)) return false;
    const hay = `${p.name} ${p.code ?? ""} ${p.slug} ${catName(p.categoryId)}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });

  // Moves a product past the one next to it in the list on screen, so it also
  // works inside one category. The products not on screen keep their places.
  const moveProduct = (i: number, dir: -1 | 1) => {
    const other = list[i + dir];
    if (!other) return;
    const ids = products.map((p) => p.id).filter((id) => id !== list[i].id);
    ids.splice(ids.indexOf(other.id) + (dir === 1 ? 1 : 0), 0, list[i].id);
    startMove(async () => void (await run(() => reorderProducts(ids), "Order saved")));
  };

  return (
    <>
      <div className="mb-4 grid gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)] lg:max-w-4xl">
        <div>
          <label htmlFor="p-search" className="sr-only">
            Search products
          </label>
          <input
            id="p-search"
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search products"
            className={inputCls}
          />
        </div>
        <div>
          <label htmlFor="p-cat" className="sr-only">
            Category
          </label>
          <select id="p-cat" value={cat} onChange={(e) => setCat(e.target.value)} className={selectCls}>
            <option value="all">All categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
            <option value="none">No category</option>
          </select>
        </div>
        <div>
          <label htmlFor="p-show" className="sr-only">
            Show
          </label>
          <select id="p-show" value={show} onChange={(e) => setShow(e.target.value as typeof show)} className={selectCls}>
            <option value="all">All products</option>
            <option value="live">Shown on the shop</option>
            <option value="hidden">Hidden</option>
            <option value="low">Low stock</option>
          </select>
        </div>
      </div>

      <p className="mb-3 text-sm text-muted" aria-live="polite">
        {list.length} of {products.length} products
      </p>

      {list.length === 0 ? (
        <EmptyState title={products.length ? "No products match." : "No products yet."}>
          {!products.length && (
            <Link href="/admin/products/new" className="font-semibold text-forest underline">
              Add your first product
            </Link>
          )}
        </EmptyState>
      ) : (
        <DataTable
          label="Products, in the order shown on the shop"
          minWidth="min-w-[67rem]"
          columns={[
            { label: "Product" },
            { label: "Category" },
            { label: "Price", align: "right" },
            { label: "Stock" },
            { label: "On shop" },
            { label: "Featured" },
            { label: "Order" },
            { label: "Actions", actions: true },
          ]}
        >
          {list.map((p, i) => (
            <ProductRow
              key={p.id}
              product={p}
              categoryName={catName(p.categoryId)}
              moving={moving}
              onUp={i > 0 ? () => moveProduct(i, -1) : undefined}
              onDown={i < list.length - 1 ? () => moveProduct(i, 1) : undefined}
            />
          ))}
        </DataTable>
      )}
    </>
  );
}

function ProductRow({
  product: p,
  categoryName,
  moving,
  onUp,
  onDown,
}: {
  product: Product;
  categoryName: string;
  moving: boolean;
  /** Not set for the first (up) and last (down) product. */
  onUp?: () => void;
  onDown?: () => void;
}) {
  const run = useRunAction();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const openButton = useRef<HTMLButtonElement>(null);
  const total = stockOf(p);
  const panelId = `colour-stock-${p.id}`;
  const onlyColor = p.colors.length === 1 ? p.colors[0] : null;
  const image = p.images[0] ?? p.colors.find((c) => c.images[0])?.images[0];

  const flag = (f: "is_active" | "is_featured", v: boolean, msg: string) =>
    start(async () => void (await run(() => setProductFlag(p.id, f, v), msg)));

  const closePanel = () => {
    setOpen(false);
    openButton.current?.focus();
  };

  return (
    <>
      <tr className={row}>
        <td className={cell}>
          <div className="flex min-w-48 items-center gap-3">
            <Link href={`/admin/products/${p.id}`} tabIndex={-1} aria-hidden="true" className="relative size-14 shrink-0 overflow-hidden rounded-lg bg-[#f3eee6]">
              {image && <Image src={image} alt="" fill sizes="56px" className="object-contain" />}
            </Link>
            <div className="min-w-0">
              <Link href={`/admin/products/${p.id}`} className="line-clamp-2 font-semibold hover:text-leather">
                {p.name}
              </Link>
              <div className="mt-1 flex flex-wrap gap-1 empty:hidden">
                {!p.isActive && <Badge tone="grey">Hidden</Badge>}
                {p.isNew && <Badge tone="blue">New</Badge>}
                {p.colors.length > 0 && <Badge tone="grey">{p.colors.length === 1 ? "1 colour" : `${p.colors.length} colours`}</Badge>}
              </div>
            </div>
          </div>
        </td>
        <td className={cell}>
          {categoryName}
          {p.code && <span className="block whitespace-nowrap text-xs text-muted">Code {p.code}</span>}
        </td>
        <td className={`${cell} whitespace-nowrap text-right tabular-nums`}>
          <span className="font-semibold">{formatINR(p.price)}</span>
          {p.mrp > p.price && <span className="block text-xs text-muted line-through">{formatINR(p.mrp)}</span>}
        </td>
        <td className={cell}>
          <div className="flex flex-wrap items-center gap-2">
            {p.colors.length <= 1 ? (
              <StockForm
                id={`stock-${p.id}`}
                label={onlyColor ? `Stock of ${p.name}, ${onlyColor.name}` : `Stock of ${p.name}`}
                stock={total}
                save={(n) => (onlyColor ? setColorStock(p.id, { [onlyColor.id]: n }) : setProductStock(p.id, n))}
              />
            ) : (
              <>
                <span className="whitespace-nowrap">
                  <strong className="tabular-nums">{total}</strong> <span className="text-xs text-muted">total</span>
                </span>
                <button
                  ref={openButton}
                  type="button"
                  aria-expanded={open}
                  aria-controls={open ? panelId : undefined}
                  onClick={() => setOpen(!open)}
                  className={btnSm.secondary}
                >
                  Update stock<span className="sr-only"> of {p.name}</span>
                </button>
              </>
            )}
            {total === 0 ? (
              <Badge tone="red">Sold out</Badge>
            ) : p.colors.length > 1 ? (
              <ColourStockBadges product={p} />
            ) : (
              total <= p.lowStockAt && <Badge tone="amber">Low</Badge>
            )}
          </div>
        </td>
        <td className={cell}>
          <Toggle
            hideLabel
            checked={p.isActive}
            disabled={pending}
            onChange={(v) => flag("is_active", v, v ? "Now on the shop" : "Hidden from the shop")}
            label={`Show ${p.name} on the shop`}
          />
        </td>
        <td className={cell}>
          <Toggle
            hideLabel
            checked={p.featured}
            disabled={pending}
            onChange={(v) => flag("is_featured", v, v ? "Added to Featured" : "Removed from Featured")}
            label={`Feature ${p.name}`}
          />
        </td>
        <td className={cell}>
          <div className="flex gap-1">
            <button type="button" disabled={moving || !onUp} onClick={onUp} className={btnSm.ghost} aria-label={`Move ${p.name} up`}>
              Up
            </button>
            <button type="button" disabled={moving || !onDown} onClick={onDown} className={btnSm.ghost} aria-label={`Move ${p.name} down`}>
              Down
            </button>
          </div>
        </td>
        <td className={actionsCell}>
          <div className="flex gap-2">
            <Link href={`/admin/products/${p.id}`} className={btnSm.secondary}>
              Edit
            </Link>
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                if (!confirm(`Delete “${p.name}”? This can't be undone. Past orders keep their copy.`)) return;
                start(async () => void (await run(() => deleteProduct(p.id), "Product deleted")));
              }}
              className={btnSm.danger}
            >
              Delete
            </button>
          </div>
        </td>
      </tr>
      {open && p.colors.length > 1 && (
        <tr id={panelId} className="bg-cream">
          <td colSpan={8} className="px-4 py-4">
            <ColourStockForm product={p} onClose={closePanel} />
          </td>
        </tr>
      )}
    </>
  );
}

/** One stock box, with Save once the number is changed. */
function StockForm({
  id,
  label,
  stock,
  save,
}: {
  id: string;
  label: string;
  stock: number;
  save: (n: number) => ReturnType<typeof setProductStock>;
}) {
  const run = useRunAction();
  const [pending, start] = useTransition();
  // Only what was typed is kept here, so the box follows the live stock otherwise.
  const [typed, setTyped] = useState<string | null>(null);
  const value = typed ?? String(stock);

  return (
    <form
      className="flex items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          if (await run(() => save(Number(value)), "Stock updated")) setTyped(null);
        });
      }}
    >
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <input
        id={id}
        type="number"
        min={0}
        required
        inputMode="numeric"
        value={value}
        onChange={(e) => setTyped(e.target.value)}
        className={stockInput}
      />
      {value !== String(stock) && (
        <button type="submit" disabled={pending} className={btnSm.secondary}>
          Save
        </button>
      )}
    </form>
  );
}

/** The stock of every colour of a product, saved together. Opens under its row. */
function ColourStockForm({ product: p, onClose }: { product: Product; onClose: () => void }) {
  const run = useRunAction();
  const [pending, start] = useTransition();
  const [typed, setTyped] = useState<Record<string, string>>({});
  // Only changed colours are sent, so an order for another colour is never undone.
  const changed = p.colors.filter((c) => typed[c.id] !== undefined && typed[c.id] !== String(c.stock));

  return (
    // Stays in view on phones, where the table scrolls sideways.
    <form
      className="sticky left-4 w-fit max-w-[calc(100vw-5rem)]"
      onSubmit={(e) => {
        e.preventDefault();
        const stocks = Object.fromEntries(changed.map((c) => [c.id, Number(typed[c.id])]));
        start(async () => {
          if (await run(() => setColorStock(p.id, stocks), "Stock updated")) onClose();
        });
      }}
    >
      <fieldset disabled={pending}>
        <legend className="mb-2 font-semibold">Stock by colour</legend>
        <ul className="space-y-2">
          {p.colors.map((c, i) => (
            <li key={c.id} className="flex items-center gap-3">
              <label htmlFor={`stock-${p.id}-${c.id}`} className="flex w-32 min-w-0 items-center gap-2 sm:w-48">
                <span
                  aria-hidden="true"
                  className="size-5 shrink-0 rounded-full border border-line"
                  style={{ backgroundColor: c.hex }}
                />
                <span className="min-w-0 break-words">{c.name}</span>
              </label>
              <input
                id={`stock-${p.id}-${c.id}`}
                type="number"
                min={0}
                required
                autoFocus={i === 0}
                inputMode="numeric"
                value={typed[c.id] ?? String(c.stock)}
                onChange={(e) => setTyped({ ...typed, [c.id]: e.target.value })}
                className={stockInput}
              />
              {c.stock === 0 ? (
                <Badge tone="red">Sold out</Badge>
              ) : (
                c.stock <= p.lowStockAt && <Badge tone="amber">Low</Badge>
              )}
            </li>
          ))}
        </ul>
        <div className="mt-3 flex gap-2">
          <button type="submit" disabled={changed.length === 0} className={btnSm.primary}>
            {pending ? "Saving" : "Save"}
          </button>
          <button type="button" onClick={onClose} className={btnSm.secondary}>
            Cancel
          </button>
        </div>
      </fieldset>
    </form>
  );
}
