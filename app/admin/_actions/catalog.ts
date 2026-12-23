"use server";

import { updateTag } from "next/cache";
import { TAGS } from "@/lib/server/catalog";
import { imagekitUploadAuth } from "@/lib/server/imagekit";
import { requireAdmin } from "@/lib/server/session";
import { allRows, db, must } from "@/lib/server/supabase";
import type { ProductColor } from "@/lib/types";
import { attempt, fail, imageList, int, SLUG_RE, text, type ActionResult } from "./shared";

// ---------- uploads ----------

export async function getUploadAuth() {
  await requireAdmin();
  return imagekitUploadAuth();
}

// ---------- products ----------

export type ProductInput = {
  id?: string;
  name: string;
  slug: string;
  categoryId: string | null;
  images: string[];
  price: number;
  mrp: number;
  stock: number;
  /** Stock numbers as the form loaded them (colours by id). Unchanged ones keep the live stock. */
  stockWas?: { main: number; colors: Record<string, number> };
  lowStockAt: number;
  colors: ProductColor[];
  code: string;
  size: string;
  material: string;
  description: string;
  highlights: string[];
  featured: boolean;
  isNew: boolean;
  isActive: boolean;
};

export type SavedProduct = { id: string; slug: string; stock: number; colors: ProductColor[] };

export async function saveProduct(input: ProductInput): Promise<ActionResult<SavedProduct>> {
  return attempt<SavedProduct>(async () => {
    await requireAdmin();
    const name = text(input.name, 150);
    const slug = text(input.slug, 80);
    const price = int(input.price);
    const mrp = int(input.mrp);
    const stock = int(input.stock, 0, 100_000);
    const lowStockAt = int(input.lowStockAt, 0, 1000);
    if (!name) return fail("Please enter the product name.");
    if (!SLUG_RE.test(slug)) return fail("The web address can only use small letters, numbers and dashes.");
    if (price === null) return fail("Please enter a valid price.");
    if (mrp === null || mrp < price) return fail("MRP must be a number and not less than the price.");
    if (stock === null) return fail("Please enter a valid stock number.");

    const colors: ProductColor[] = [];
    for (const c of Array.isArray(input.colors) ? input.colors.slice(0, 20) : []) {
      const cName = text(c.name, 40);
      const id = text(c.id, 40);
      const cStock = int(c.stock, 0, 100_000);
      if (!cName || !SLUG_RE.test(id)) return fail("Every colour needs a name.");
      if (!/^#[0-9a-f]{6}$/i.test(c.hex)) return fail(`Pick a swatch colour for ${cName}.`);
      if (cStock === null) return fail(`Enter a valid stock number for ${cName}.`);
      if (colors.some((x) => x.id === id)) return fail(`Two colours are called ${cName}.`);
      colors.push({ id, name: cName, hex: c.hex.toLowerCase(), images: imageList(c.images, 12), stock: cStock });
    }

    const images = imageList(input.images, 12);
    if (images.length === 0 && colors.every((c) => c.images.length === 0)) {
      return fail("Please add at least one photo.");
    }

    const row = {
      name,
      slug,
      category_id: input.categoryId || null,
      images,
      price,
      mrp,
      stock,
      low_stock_at: lowStockAt ?? 3,
      colors,
      code: text(input.code, 40),
      size: text(input.size, 80),
      material: text(input.material, 80),
      description: text(input.description, 5000),
      highlights: (Array.isArray(input.highlights) ? input.highlights : [])
        .map((h) => text(h, 200))
        .filter(Boolean)
        .slice(0, 12),
      is_featured: !!input.featured,
      is_new: !!input.isNew,
      is_active: !!input.isActive,
    };

    const columns = "id, slug, stock, colors";
    if (!input.id) {
      const saved: SavedProduct = must(await db().from("products").insert(row).select(columns).single());
      updateTag(TAGS.catalog);
      return { ok: true, data: saved };
    }

    // Orders may have changed the stock while the form was open. Only numbers
    // the admin typed are written; the rest keep what is in the database. If an
    // order lands between the read and the write, updated_at differs: try again.
    const was = input.stockWas;
    for (let tries = 0; tries < 4; tries++) {
      const now = must(
        await db().from("products").select("stock, colors, updated_at").eq("id", input.id).maybeSingle(),
      );
      if (!now) return fail("This product no longer exists.");
      const liveColors = (Array.isArray(now.colors) ? now.colors : []) as ProductColor[];
      const { data: saved, error } = await db()
        .from("products")
        .update({
          ...row,
          stock: was && was.main === stock ? now.stock : stock,
          colors: colors.map((c) => {
            const live = liveColors.find((x) => x.id === c.id);
            return live && was?.colors?.[c.id] === c.stock ? { ...c, stock: live.stock } : c;
          }),
        })
        .eq("id", input.id)
        .eq("updated_at", now.updated_at)
        .select(columns)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (saved) {
        updateTag(TAGS.catalog);
        return { ok: true, data: saved as SavedProduct };
      }
    }
    return fail("An order changed this product just now. Please save again.");
  });
}

export async function setProductFlag(
  id: string,
  flag: "is_active" | "is_featured" | "is_new",
  value: boolean,
): Promise<ActionResult> {
  return attempt(async () => {
    await requireAdmin();
    if (!["is_active", "is_featured", "is_new"].includes(flag)) return fail("Unknown setting.");
    must(await db().from("products").update({ [flag]: !!value }).eq("id", id));
    updateTag(TAGS.catalog);
    return { ok: true };
  });
}

export async function setProductStock(id: string, stock: number): Promise<ActionResult> {
  return attempt(async () => {
    await requireAdmin();
    const n = int(stock, 0, 100_000);
    if (n === null) return fail("Please enter a valid stock number.");
    must(await db().from("products").update({ stock: n }).eq("id", id));
    updateTag(TAGS.catalog);
    return { ok: true };
  });
}

/**
 * Sets the stock of some colours of a product, by colour id. Only the colours
 * given are written. If an order lands between the read and the write,
 * updated_at differs: try again, so the order's stock is never undone.
 */
export async function setColorStock(id: string, stocks: Record<string, number>): Promise<ActionResult> {
  return attempt(async () => {
    await requireAdmin();
    const wanted = new Map<string, number>();
    for (const [colorId, stock] of Object.entries(stocks ?? {})) {
      const n = int(stock, 0, 100_000);
      if (n === null) return fail("Please enter a valid stock number.");
      wanted.set(colorId, n);
    }
    if (wanted.size === 0) return { ok: true };

    for (let tries = 0; tries < 4; tries++) {
      const now = must(await db().from("products").select("colors, updated_at").eq("id", id).maybeSingle());
      if (!now) return fail("This product no longer exists.");
      const live = (Array.isArray(now.colors) ? now.colors : []) as ProductColor[];
      if ([...wanted.keys()].some((colorId) => !live.some((c) => c.id === colorId)))
        return fail("The colours of this product have changed. Please reload the page.");
      const saved = must(
        await db()
          .from("products")
          .update({ colors: live.map((c) => ({ ...c, stock: wanted.get(c.id) ?? c.stock })) })
          .eq("id", id)
          .eq("updated_at", now.updated_at)
          .select("id")
          .maybeSingle(),
      );
      if (saved) {
        updateTag(TAGS.catalog);
        return { ok: true };
      }
    }
    return fail("An order changed this product just now. Please save again.");
  });
}

/** Saves the order of the products on the shop. `ids` is every product, first to last. */
export async function reorderProducts(ids: string[]): Promise<ActionResult> {
  return attempt(async () => {
    await requireAdmin();
    if (!Array.isArray(ids)) return fail("Unknown order.");
    const live = await allRows((from, to) =>
      db()
        .from("products")
        .select("id, sort_order")
        .order("sort_order")
        .order("created_at", { ascending: false })
        .order("id")
        .range(from, to),
    );
    const now = new Map(live.map((p) => [p.id as string, p.sort_order as number]));
    const sent = new Set(ids);
    // Products added since the page loaded stay first; deleted ones are left out.
    const order = [...live.map((p) => p.id as string).filter((id) => !sent.has(id)), ...[...sent].filter((id) => now.has(id))];
    // Only the ones that moved are written, a few at a time.
    const moved = order.map((id, i) => ({ id, i })).filter(({ id, i }) => now.get(id) !== i);
    for (let n = 0; n < moved.length; n += 25) {
      const done = await Promise.all(
        moved.slice(n, n + 25).map(({ id, i }) => db().from("products").update({ sort_order: i }).eq("id", id)),
      );
      const failed = done.find((r) => r.error);
      if (failed?.error) throw new Error(failed.error.message);
    }
    updateTag(TAGS.catalog);
    return { ok: true };
  });
}

export async function deleteProduct(id: string): Promise<ActionResult> {
  return attempt(async () => {
    await requireAdmin();
    // Past orders keep their own copy of the product name, price and photo.
    must(await db().from("products").delete().eq("id", id));
    updateTag(TAGS.catalog);
    return { ok: true };
  });
}

// ---------- categories ----------

export type CategoryInput = { id?: string; name: string; slug: string; image: string; isActive: boolean };

export async function saveCategory(input: CategoryInput): Promise<ActionResult<{ id: string }>> {
  return attempt<{ id: string }>(async () => {
    await requireAdmin();
    const name = text(input.name, 80);
    const slug = text(input.slug, 80);
    if (!name) return fail("Please enter the category name.");
    if (!SLUG_RE.test(slug)) return fail("The web address can only use small letters, numbers and dashes.");
    const [image] = imageList([input.image], 1);
    const row = { name, slug, image: image ?? "", is_active: !!input.isActive };

    let saved;
    if (input.id) {
      saved = must(await db().from("categories").update(row).eq("id", input.id).select("id").single());
    } else {
      const last = must(
        await db().from("categories").select("sort_order").order("sort_order", { ascending: false }).limit(1),
      );
      saved = must(
        await db()
          .from("categories")
          .insert({ ...row, sort_order: (last?.[0]?.sort_order ?? -1) + 1 })
          .select("id")
          .single(),
      );
    }
    updateTag(TAGS.catalog);
    return { ok: true, data: saved };
  });
}

export async function reorderCategories(ids: string[]): Promise<ActionResult> {
  return attempt(async () => {
    await requireAdmin();
    await Promise.all(
      ids.slice(0, 200).map((id, i) => db().from("categories").update({ sort_order: i }).eq("id", id)),
    );
    updateTag(TAGS.catalog);
    return { ok: true };
  });
}

export async function deleteCategory(id: string): Promise<ActionResult> {
  return attempt(async () => {
    await requireAdmin();
    // Its products stay, without a category (the database sets it to empty).
    must(await db().from("categories").delete().eq("id", id));
    updateTag(TAGS.catalog);
    return { ok: true };
  });
}

// ---------- hero slides ----------

export type HeroInput = {
  id?: string;
  eyebrow: string;
  title: string;
  subtitle: string;
  buttonLabel: string;
  buttonHref: string;
  imageDesktop: string;
  imageMobile: string;
  imageAlt: string;
  isActive: boolean;
};

export async function saveHeroSlide(input: HeroInput): Promise<ActionResult<{ id: string }>> {
  return attempt<{ id: string }>(async () => {
    await requireAdmin();
    const title = text(input.title, 120);
    const [desktop] = imageList([input.imageDesktop], 1);
    const [mobile] = imageList([input.imageMobile], 1);
    const href = text(input.buttonHref, 300);
    if (!title) return fail("Please enter a heading.");
    if (!desktop) return fail("Please add the wide (desktop) photo.");
    if (href && !href.startsWith("/") && !/^https:\/\//.test(href)) {
      return fail("The button link must start with / (a page on this site) or https://");
    }
    const row = {
      eyebrow: text(input.eyebrow, 60),
      title,
      subtitle: text(input.subtitle, 300),
      button_label: text(input.buttonLabel, 40),
      button_href: href,
      image_desktop: desktop,
      image_mobile: mobile ?? "",
      image_alt: text(input.imageAlt, 200),
      is_active: !!input.isActive,
    };
    let saved;
    if (input.id) {
      saved = must(await db().from("hero_slides").update(row).eq("id", input.id).select("id").single());
    } else {
      const last = must(
        await db().from("hero_slides").select("sort_order").order("sort_order", { ascending: false }).limit(1),
      );
      saved = must(
        await db()
          .from("hero_slides")
          .insert({ ...row, sort_order: (last?.[0]?.sort_order ?? -1) + 1 })
          .select("id")
          .single(),
      );
    }
    updateTag(TAGS.hero);
    return { ok: true, data: saved };
  });
}

export async function reorderHeroSlides(ids: string[]): Promise<ActionResult> {
  return attempt(async () => {
    await requireAdmin();
    await Promise.all(ids.slice(0, 50).map((id, i) => db().from("hero_slides").update({ sort_order: i }).eq("id", id)));
    updateTag(TAGS.hero);
    return { ok: true };
  });
}

export async function deleteHeroSlide(id: string): Promise<ActionResult> {
  return attempt(async () => {
    await requireAdmin();
    must(await db().from("hero_slides").delete().eq("id", id));
    updateTag(TAGS.hero);
    return { ok: true };
  });
}
