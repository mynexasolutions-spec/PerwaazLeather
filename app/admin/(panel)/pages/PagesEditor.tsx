"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import {
  HOME_SECTION_LABELS,
  type AboutContent,
  type ContactContent,
  type HomeContent,
  type HomeSection,
  type PageContent,
} from "@/lib/content";
import type { HeroSlide, StoreData, Testimonial } from "@/lib/types";
import { savePageContent } from "../../_actions/content";
import LivePreview from "../../_ui/LivePreview";
import { useRunAction } from "../../_ui/Toast";
import { btn, Card, CardTitle, Toggle } from "../../_ui/ui";
import type { PreviewMessage } from "../../preview/PreviewFrame";
import { ColorsEditor, IconItemsEditor, move, ParagraphsEditor, PhotoEditor, PhotosEditor, StepsEditor, TextArea, TextInput } from "./editors";

type Page = keyof PageContent;
const PAGES: { id: Page; label: string; path: string }[] = [
  { id: "home", label: "Home", path: "/" },
  { id: "about", label: "About", path: "/about" },
  { id: "contact", label: "Contact", path: "/contact" },
];

/** Notes on where the rest of a home section's content is edited. */
const SECTION_NOTES: Partial<Record<HomeSection, { text: string; href?: string; link?: string }>> = {
  categories: { text: "The tiles are your active categories.", href: "/admin/categories", link: "Edit categories" },
  featured: { text: "Shows products marked Featured (up to 8).", href: "/admin/products", link: "Edit products" },
  colors: { text: "Also shown on the Leather & Material page. A colour without a name is not saved." },
  testimonials: { text: "Shows reviews you mark “On home page”.", href: "/admin/reviews", link: "Edit reviews" },
  contact: { text: "Phone, WhatsApp, email and address come from Settings.", href: "/admin/settings", link: "Edit settings" },
  instagram: { text: "Hidden until an Instagram link is set in Settings.", href: "/admin/settings", link: "Edit settings" },
};

export default function PagesEditor({
  initial,
  data,
  slides,
  testimonials,
}: {
  initial: PageContent;
  data: StoreData;
  slides: HeroSlide[];
  testimonials: Testimonial[];
}) {
  const run = useRunAction();
  const [pending, start] = useTransition();
  const [page, setPage] = useState<Page>("home");
  const [tab, setTab] = useState<"edit" | "preview">("edit");
  const [saved, setSaved] = useState(initial);
  const [draft, setDraft] = useState(initial);
  // Home sections added to the list since the last save, and whether the ones left out are showing.
  const [added, setAdded] = useState<HomeSection[]>([]);
  const [adding, setAdding] = useState(false);

  const dirty = (p: Page) => JSON.stringify(draft[p]) !== JSON.stringify(saved[p]);
  const home = draft.home;
  const about = draft.about;
  const contact = draft.contact;
  const setHome = (patch: Partial<HomeContent>) => setDraft((d) => ({ ...d, home: { ...d.home, ...patch } }));
  const setAbout = (patch: Partial<AboutContent>) => setDraft((d) => ({ ...d, about: { ...d.about, ...patch } }));
  const setContact = (patch: Partial<ContactContent>) => setDraft((d) => ({ ...d, contact: { ...d.contact, ...patch } }));

  const message: PreviewMessage = useMemo(() => {
    if (page === "home") return { kind: "home", store: data, content: home, slides, testimonials };
    if (page === "about") return { kind: "about", store: data, content: about };
    return { kind: "contact", store: data, content: contact };
  }, [page, data, home, about, contact, slides, testimonials]);

  const save = () =>
    start(async () => {
      const value = draft[page];
      const ok = await run(() => savePageContent(page, value), `${PAGES.find((p) => p.id === page)?.label} page saved`);
      if (!ok) return;
      setSaved((s) => ({ ...s, [page]: value }));
      if (page === "home") setAdded([]);
    });

  const isShown = (s: HomeSection) => !home.hidden.includes(s);
  const setShown = (s: HomeSection, on: boolean) =>
    setHome({ hidden: on ? home.hidden.filter((x) => x !== s) : [...home.hidden, s] });

  /** Some sections show nothing on the site until they have content. Same checks as the section components. */
  const hasContent = (s: HomeSection, content: HomeContent) => {
    switch (s) {
      case "features":
        return content.features.length > 0;
      case "categories":
        return data.categories.length > 0;
      case "featured":
        return data.products.some((p) => p.featured);
      case "colors":
        return content.colors.items.length > 0;
      case "testimonials":
        return testimonials.length > 0;
      case "instagram":
        return !!data.store.instagram && content.instagram.photos.length > 0;
      default:
        return true;
    }
  };
  // Only what is on the home page now is listed. It goes by the saved page, so a
  // section does not jump away while it is being edited or switched off.
  const isListed = (s: HomeSection) =>
    added.includes(s) || (!saved.home.hidden.includes(s) && hasContent(s, saved.home));
  const listed = home.order.filter(isListed);
  const unlisted = home.order.filter((s) => !isListed(s));
  const moveSection = (from: number, to: number) => setHome({ order: [...move(listed, from, to), ...unlisted] });
  const addSection = (s: HomeSection) => {
    setAdded((x) => [...x, s]);
    setHome({ order: [...listed, s, ...unlisted.filter((x) => x !== s)], hidden: home.hidden.filter((x) => x !== s) });
  };

  // ---------- home ----------
  const homeForm = (
    <div className="space-y-5">
      <Card className="p-4 sm:p-5">
        <CardTitle hint="The sections on your home page. Switch them off or change their order. The hero banner always comes first.">
          Sections
        </CardTitle>
        <ol className="divide-y divide-line rounded-lg border border-line">
          <li className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
            <span className="text-sm font-semibold">
              Hero banner <span className="font-normal text-muted">({slides.length} active)</span>
            </span>
            <Link href="/admin/hero" className={`${btn.ghost} min-h-9 px-2.5 text-forest`}>
              Edit slides
            </Link>
          </li>
          {listed.map((s, i) => (
            <li key={s} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-1">
              <Toggle checked={isShown(s)} onChange={(on) => setShown(s, on)} label={HOME_SECTION_LABELS[s]} />
              <div className="flex gap-1.5">
                <button
                  type="button"
                  disabled={i === 0}
                  onClick={() => moveSection(i, i - 1)}
                  className={`${btn.ghost} min-h-9 px-2.5`}
                  aria-label={`Move ${HOME_SECTION_LABELS[s]} up`}
                >
                  Up
                </button>
                <button
                  type="button"
                  disabled={i === listed.length - 1}
                  onClick={() => moveSection(i, i + 1)}
                  className={`${btn.ghost} min-h-9 px-2.5`}
                  aria-label={`Move ${HOME_SECTION_LABELS[s]} down`}
                >
                  Down
                </button>
              </div>
            </li>
          ))}
        </ol>
        {unlisted.length > 0 && (
          <div className="mt-3">
            <button type="button" aria-expanded={adding} onClick={() => setAdding(!adding)} className={btn.secondary}>
              {adding ? "Close" : "Add a section"}
            </button>
            {adding && (
              <ul aria-label="Sections not on the home page" className="mt-3 divide-y divide-line rounded-lg border border-line">
                {unlisted.map((s) => (
                  <li key={s} className="flex items-center justify-between gap-3 px-3 py-1">
                    <span className="min-w-0 text-sm font-semibold">{HOME_SECTION_LABELS[s]}</span>
                    <button
                      type="button"
                      onClick={() => addSection(s)}
                      className={`${btn.ghost} text-forest`}
                      aria-label={`Add ${HOME_SECTION_LABELS[s]} to the home page`}
                    >
                      Add
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </Card>

      {listed.map((s) => {
        const note = SECTION_NOTES[s];
        const body = homeSectionFields(s);
        return (
          <Card key={s} className={`p-4 sm:p-5 ${isShown(s) ? "" : "opacity-70"}`}>
            <CardTitle
              hint={
                <>
                  {!isShown(s) && <span className="font-semibold text-red-700">Hidden on the site. </span>}
                  {isShown(s) && !hasContent(s, home) && (
                    <span className="font-semibold text-red-700">Nothing to show yet, so it is not on the site. </span>
                  )}
                  {note?.text}{" "}
                  {note?.href && (
                    <Link href={note.href} className="font-semibold text-forest underline">
                      {note.link}
                    </Link>
                  )}
                </>
              }
            >
              {HOME_SECTION_LABELS[s]}
            </CardTitle>
            {body}
          </Card>
        );
      })}
    </div>
  );

  function homeSectionFields(s: HomeSection) {
    switch (s) {
      case "features":
        return (
          <IconItemsEditor
            id="hf"
            items={home.features}
            onChange={(features) => setHome({ features })}
            max={8}
            addLabel="Add highlight"
          />
        );
      case "categories":
        return (
          <TextInput id="hc-title" label="Heading" value={home.categories.title} onChange={(title) => setHome({ categories: { title } })} />
        );
      case "featured":
        return (
          <div className="grid gap-4 sm:grid-cols-2">
            <TextInput id="hfe-title" label="Heading" value={home.featured.title} onChange={(title) => setHome({ featured: { ...home.featured, title } })} />
            <TextInput
              id="hfe-btn"
              label="Button text"
              optional
              hint="Opens the shop. Leave empty to hide the button."
              value={home.featured.buttonLabel}
              onChange={(buttonLabel) => setHome({ featured: { ...home.featured, buttonLabel } })}
            />
          </div>
        );
      case "craft": {
        const c = home.craft;
        const set = (patch: Partial<HomeContent["craft"]>) => setHome({ craft: { ...c, ...patch } });
        return (
          <div className="grid gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInput id="hcr-eyebrow" label="Small label" optional value={c.eyebrow} onChange={(eyebrow) => set({ eyebrow })} />
              <TextInput id="hcr-title" label="Heading" value={c.title} onChange={(title) => set({ title })} />
            </div>
            <TextArea id="hcr-text" label="Text" rows={4} value={c.text} onChange={(text) => set({ text })} />
            <TextInput
              id="hcr-btn"
              label="Button text"
              optional
              hint="Opens the About page. Leave empty to hide the button."
              value={c.buttonLabel}
              onChange={(buttonLabel) => set({ buttonLabel })}
            />
            <PhotoEditor id="hcr-img" label="Photo" hint="Landscape works best (3:2). Shown whole, never cropped." value={c.image} onChange={(image) => set({ image })} />
            <div>
              <p className="mb-2 text-sm font-semibold">Points beside the text</p>
              <IconItemsEditor id="hcr-pt" items={c.points} onChange={(points) => set({ points })} max={6} addLabel="Add point" />
            </div>
          </div>
        );
      }
      case "colors": {
        const c = home.colors;
        const set = (patch: Partial<HomeContent["colors"]>) => setHome({ colors: { ...c, ...patch } });
        return (
          <div className="grid gap-4">
            <TextInput id="hcl-title" label="Heading" value={c.title} onChange={(title) => set({ title })} />
            <TextArea id="hcl-text" label="Text" optional rows={2} value={c.text} onChange={(text) => set({ text })} />
            <ColorsEditor id="hcl-it" items={c.items} onChange={(items) => set({ items })} max={36} />
          </div>
        );
      }
      case "testimonials":
        return (
          <TextInput id="ht-title" label="Heading" value={home.testimonials.title} onChange={(title) => setHome({ testimonials: { title } })} />
        );
      case "contact": {
        const c = home.contact;
        const set = (patch: Partial<HomeContent["contact"]>) => setHome({ contact: { ...c, ...patch } });
        return (
          <div className="grid gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInput id="hco-eyebrow" label="Small label" optional value={c.eyebrow} onChange={(eyebrow) => set({ eyebrow })} />
              <TextInput id="hco-title" label="Heading" value={c.title} onChange={(title) => set({ title })} />
            </div>
            <TextArea id="hco-text" label="Text" optional rows={2} value={c.text} onChange={(text) => set({ text })} />
            <Toggle
              checked={c.showForm}
              onChange={(showForm) => set({ showForm })}
              label="Show the message form"
              description="Messages arrive under Inquiries. Off shows only the contact cards."
            />
          </div>
        );
      }
      case "instagram":
        return (
          <div className="grid gap-4">
            <TextInput
              id="hi-title"
              label="Heading"
              value={home.instagram.title}
              onChange={(title) => setHome({ instagram: { ...home.instagram, title } })}
            />
            <PhotosEditor
              id="hi-ph"
              label="Photos"
              hint="Up to 5 square photos. Phones show the first 4."
              max={5}
              value={home.instagram.photos}
              onChange={(photos) => setHome({ instagram: { ...home.instagram, photos } })}
            />
          </div>
        );
      case "newsletter":
        return (
          <div className="grid gap-4 sm:grid-cols-2">
            <TextInput
              id="hn-title"
              label="Heading"
              value={home.newsletter.title}
              onChange={(title) => setHome({ newsletter: { ...home.newsletter, title } })}
            />
            <TextInput
              id="hn-text"
              label="Text"
              optional
              value={home.newsletter.text}
              onChange={(text) => setHome({ newsletter: { ...home.newsletter, text } })}
            />
          </div>
        );
    }
  }

  // ---------- about ----------
  const a = about;
  const aboutForm = (
    <div className="space-y-5">
      <Card className="p-4 sm:p-5">
        <CardTitle hint="The top of the page.">Introduction</CardTitle>
        <div className="grid gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <TextInput id="ai-eyebrow" label="Small label" optional value={a.intro.eyebrow} onChange={(eyebrow) => setAbout({ intro: { ...a.intro, eyebrow } })} />
            <TextInput id="ai-title" label="Main heading" value={a.intro.title} onChange={(title) => setAbout({ intro: { ...a.intro, title } })} />
          </div>
          <TextArea id="ai-text" label="Text" rows={4} value={a.intro.text} onChange={(text) => setAbout({ intro: { ...a.intro, text } })} />
          <PhotoEditor
            id="ai-img"
            label="Photo"
            hint="Landscape works best (3:2). Shown whole, never cropped."
            value={a.intro.image}
            onChange={(image) => setAbout({ intro: { ...a.intro, image } })}
          />
        </div>
      </Card>

      <Card className="p-4 sm:p-5">
        <CardTitle>Our story</CardTitle>
        <Toggle checked={a.story.show} onChange={(show) => setAbout({ story: { ...a.story, show } })} label="Show this section" />
        <div className="mt-3 grid gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <TextInput id="as-eyebrow" label="Small label" optional value={a.story.eyebrow} onChange={(eyebrow) => setAbout({ story: { ...a.story, eyebrow } })} />
            <TextInput id="as-title" label="Heading" value={a.story.title} onChange={(title) => setAbout({ story: { ...a.story, title } })} />
          </div>
          <ParagraphsEditor id="as-p" value={a.story.paragraphs} onChange={(paragraphs) => setAbout({ story: { ...a.story, paragraphs } })} max={8} />
        </div>
      </Card>

      <Card className="p-4 sm:p-5">
        <CardTitle>Our promise</CardTitle>
        <Toggle checked={a.values.show} onChange={(show) => setAbout({ values: { ...a.values, show } })} label="Show this section" />
        <div className="mt-3 grid gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <TextInput id="av-eyebrow" label="Small label" optional value={a.values.eyebrow} onChange={(eyebrow) => setAbout({ values: { ...a.values, eyebrow } })} />
            <TextInput id="av-title" label="Heading" value={a.values.title} onChange={(title) => setAbout({ values: { ...a.values, title } })} />
          </div>
          <IconItemsEditor id="av-it" items={a.values.items} onChange={(items) => setAbout({ values: { ...a.values, items } })} max={8} addLabel="Add promise" />
        </div>
      </Card>

      <Card className="p-4 sm:p-5">
        <CardTitle>How it is made</CardTitle>
        <Toggle checked={a.process.show} onChange={(show) => setAbout({ process: { ...a.process, show } })} label="Show this section" />
        <div className="mt-3 grid gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <TextInput id="ap-eyebrow" label="Small label" optional value={a.process.eyebrow} onChange={(eyebrow) => setAbout({ process: { ...a.process, eyebrow } })} />
            <TextInput id="ap-title" label="Heading" value={a.process.title} onChange={(title) => setAbout({ process: { ...a.process, title } })} />
          </div>
          <StepsEditor id="ap-st" steps={a.process.steps} onChange={(steps) => setAbout({ process: { ...a.process, steps } })} max={8} />
          <PhotosEditor
            id="ap-ph"
            label="Photos"
            hint="Up to 3. With 3, the first is shown tall on the left."
            max={3}
            value={a.process.photos}
            onChange={(photos) => setAbout({ process: { ...a.process, photos } })}
          />
        </div>
      </Card>

      <Card className="p-4 sm:p-5">
        <CardTitle hint="The address and map link come from Settings.">Visit us</CardTitle>
        <Toggle checked={a.visit.show} onChange={(show) => setAbout({ visit: { ...a.visit, show } })} label="Show this section" />
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <TextInput id="avi-eyebrow" label="Small label" optional value={a.visit.eyebrow} onChange={(eyebrow) => setAbout({ visit: { ...a.visit, eyebrow } })} />
          <TextInput id="avi-title" label="Heading" value={a.visit.title} onChange={(title) => setAbout({ visit: { ...a.visit, title } })} />
        </div>
      </Card>
    </div>
  );

  // ---------- contact ----------
  const contactForm = (
    <Card className="p-4 sm:p-5">
      <CardTitle
        hint={
          <>
            Phone, WhatsApp, email and address come from{" "}
            <Link href="/admin/settings" className="font-semibold text-forest underline">
              Settings
            </Link>
            . Messages arrive under Inquiries.
          </>
        }
      >
        Contact page
      </CardTitle>
      <div className="grid gap-4">
        <TextInput id="cp-title" label="Heading" value={contact.title} onChange={(title) => setContact({ title })} />
        <TextArea id="cp-text" label="Text under the heading" optional rows={2} value={contact.text} onChange={(text) => setContact({ text })} />
      </div>
    </Card>
  );

  const current = PAGES.find((p) => p.id === page)!;

  return (
    <>
      <div role="tablist" aria-label="Page" className="mb-4 grid grid-cols-3 rounded-lg border border-line bg-white p-1 sm:inline-grid sm:min-w-96">
        {PAGES.map((p) => (
          <button
            key={p.id}
            type="button"
            role="tab"
            aria-selected={page === p.id}
            onClick={() => setPage(p.id)}
            className="min-h-11 rounded-md px-4 text-sm font-semibold text-muted aria-selected:bg-forest aria-selected:text-white"
          >
            {p.label}
            {dirty(p.id) && <span className="sr-only"> (unsaved changes)</span>}
            {dirty(p.id) && <span aria-hidden="true" className="ml-1.5 inline-block size-2 rounded-full bg-gold align-middle" />}
          </button>
        ))}
      </div>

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
        <div className={tab === "edit" ? "" : "hidden xl:block"}>
          {page === "home" ? homeForm : page === "about" ? aboutForm : contactForm}
        </div>
        <div className={`xl:sticky xl:top-6 ${tab === "preview" ? "" : "hidden xl:block"}`}>
          <LivePreview message={message} title={`${current.label} page preview`} />
        </div>
      </div>

      {/* Save bar */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white/95 backdrop-blur lg:left-64">
        <div className="mx-auto flex max-w-[1800px] flex-wrap items-center justify-between gap-3 px-[clamp(1rem,3vw,2.5rem)] py-3">
          <p className="text-sm text-muted" aria-live="polite">
            {dirty(page) ? `Unsaved changes on the ${current.label} page.` : "All changes saved."}
          </p>
          <div className="flex gap-2">
            {dirty(page) && (
              <button
                type="button"
                disabled={pending}
                onClick={() => {
                  setDraft((d) => ({ ...d, [page]: saved[page] }));
                  if (page === "home") setAdded([]);
                }}
                className={btn.secondary}
              >
                Undo changes
              </button>
            )}
            <a href={current.path} target="_blank" rel="noopener noreferrer" className={btn.secondary}>
              View page
            </a>
            <button type="button" disabled={pending || !dirty(page)} onClick={save} className={btn.primary}>
              {pending ? "Saving…" : `Save ${current.label} Page`}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
