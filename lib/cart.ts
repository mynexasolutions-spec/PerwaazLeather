import type { DeliverySettings, Product, ProductColor } from "./types";

export const MAX_QTY = 10;

// ---------- cart keys ----------
// A cart line is keyed by product slug, plus the colour id when the product
// has colours: "tan-leather-belt" or "tan-leather-belt~dark-brown".

export const cartKey = (slug: string, color?: string | null) => (color ? `${slug}~${color}` : slug);

export const parseCartKey = (key: string) => {
  const [slug, color] = key.split("~");
  return { slug, color: color ?? null };
};

// ---------- stock ----------

/** Pieces in stock for the product, or for one colour of it. */
export function stockOf(product: Product, color?: string | null): number {
  if (product.colors.length === 0) return product.stock;
  if (color) return product.colors.find((c) => c.id === color)?.stock ?? 0;
  return product.colors.reduce((sum, c) => sum + c.stock, 0);
}

/** Low or sold out, in total or in any one colour. */
export const needsStock = (p: Product) =>
  stockOf(p) <= p.lowStockAt || p.colors.some((c) => c.stock <= p.lowStockAt);

/** The colour picked by default: the first one in stock, else the first one. */
export const defaultColor = (product: Product): ProductColor | null =>
  product.colors.find((c) => c.stock > 0) ?? product.colors[0] ?? null;

/** Photos for a colour, falling back to the product photos. */
export function imagesFor(product: Product, color?: string | null): string[] {
  const c = color ? product.colors.find((x) => x.id === color) : null;
  return c && c.images.length > 0 ? c.images : product.images;
}

/** Most a customer can pick: 10, or fewer if fewer are in stock. */
export const maxQty = (product: Product, color?: string | null) =>
  Math.max(0, Math.min(MAX_QTY, stockOf(product, color)));

// ---------- lines and totals ----------

export type CartLine = {
  key: string;
  product: Product;
  color: ProductColor | null;
  image: string;
  qty: number;
  /** Pieces in stock right now. */
  available: number;
  lineTotal: number;
  lineMrp: number;
};

/** Turns { key: qty } into priced lines, skipping unknown products or colours. */
export function cartLines(
  items: Record<string, number>,
  getProduct: (slug: string) => Product | undefined,
): CartLine[] {
  return Object.entries(items).flatMap(([key, qty]) => {
    const { slug, color } = parseCartKey(key);
    const product = getProduct(slug);
    if (!product || !Number.isInteger(qty) || qty < 1) return [];
    const c = color ? product.colors.find((x) => x.id === color) ?? null : null;
    // A colour is required when the product has colours, and must still exist.
    if (product.colors.length > 0 ? !c : color) return [];
    return [
      {
        key,
        product,
        color: c,
        image: imagesFor(product, c?.id)[0] ?? "",
        qty,
        available: stockOf(product, c?.id),
        lineTotal: product.price * qty,
        lineMrp: Math.max(product.mrp, product.price) * qty,
      },
    ];
  });
}

/** Cart keys that are not in `lines`: the product or colour was removed or hidden. */
export const unavailableKeys = (items: Record<string, number>, lines: CartLine[]) => {
  const shown = new Set(lines.map((l) => l.key));
  return Object.keys(items).filter((k) => !shown.has(k));
};

/** Delivery charge for an order worth `amount` (after any coupon discount). */
export const deliveryFee = (amount: number, d: DeliverySettings) =>
  d.freeAbove > 0 && amount >= d.freeAbove ? 0 : d.flatFee;

export type CartTotals = {
  count: number;
  mrp: number;
  /** Sum of selling prices. */
  subtotal: number;
  /** MRP minus selling price. */
  savings: number;
  coupon: { code: string; discount: number } | null;
  delivery: number;
  total: number;
};

export function cartTotals(
  lines: CartLine[],
  delivery: DeliverySettings,
  coupon: { code: string; discount: number } | null = null,
): CartTotals {
  const subtotal = lines.reduce((s, l) => s + l.lineTotal, 0);
  const mrp = lines.reduce((s, l) => s + l.lineMrp, 0);
  const discount = coupon ? Math.min(coupon.discount, subtotal) : 0;
  const fee = lines.length > 0 ? deliveryFee(subtotal - discount, delivery) : 0;
  return {
    count: lines.reduce((s, l) => s + l.qty, 0),
    mrp,
    subtotal,
    savings: mrp - subtotal,
    coupon: coupon && discount > 0 ? { code: coupon.code, discount } : null,
    delivery: fee,
    total: subtotal - discount + fee,
  };
}

// ---------- form checks ----------

/** Indian mobile number: 10 digits starting 6–9, optional +91 / 0 prefix. */
export const normalisePhone = (raw: string) => {
  const digits = raw.replace(/\D/g, "").replace(/^(91|0)(?=\d{10}$)/, "");
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
};

export const isPincode = (raw: string) => /^[1-9]\d{5}$/.test(raw.trim());

export const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
