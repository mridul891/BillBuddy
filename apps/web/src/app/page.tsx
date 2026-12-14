import { Button } from "@billbuddy/ui/components/button";
import { cn } from "@billbuddy/ui/lib/utils";
import { ArrowDown, ArrowRight, Camera, PencilLine, ScanText } from "lucide-react";
import Link from "next/link";
import { Wordmark } from "@/components/brand/wordmark";
import { Bento } from "@/components/landing/bento";
import { BillDemo } from "@/components/landing/bill-demo";
import { FeatureRows, type FeatureRow } from "@/components/landing/feature-rows";
import { ReviewPreview } from "@/components/landing/review-preview";

// One wording for the main action everywhere on the page, the same words as the button on
// /sign-in. New and returning users take the same Google step.
const MAIN_ACTION = "Continue with Google";

// Mono uppercase actions, as on autosend.com; 44px tall on phones.
const ACTION = "caps text-xs max-sm:h-11";

const STEPS: FeatureRow[] = [
  {
    icon: Camera,
    title: "Upload the photo",
    body: "From your phone's camera roll, or a PDF from email. The original is stored privately.",
  },
  {
    icon: ScanText,
    title: "Fields are read",
    body: "Vendor, GSTIN, invoice number, tax and total, each with a confidence score.",
  },
  {
    icon: PencilLine,
    title: "Fix what's flagged",
    body: "A bill that fails a check waits for you with the doubtful field marked. The rest are ready.",
  },
];

export default function HomePage() {
  return (
    <div className="landing min-h-screen">
      <header className="sticky top-0 z-40 border-b border-transparent bg-(--paper)/85 backdrop-blur">
        <div className="wrap flex h-14 items-center justify-between gap-4">
          <Wordmark className="inline-flex min-h-11 items-center" />
          <nav aria-label="Sections" className="caps hidden gap-8 text-xs md:flex">
            <a href="#review" className="hover:text-muted-foreground">
              How it works
            </a>
            <a href="#checks" className="hover:text-muted-foreground">
              GST checks
            </a>
            <a href="#report" className="hover:text-muted-foreground">
              CA report
            </a>
          </nav>
          <div className="flex items-center gap-2">
            <Button asChild variant="outline" size="sm" className={cn(ACTION, "max-sm:hidden")}>
              <Link href="/sign-in">Sign in</Link>
            </Button>
            <Button asChild size="sm" className={ACTION}>
              <Link href="/sign-in">{MAIN_ACTION}</Link>
            </Button>
          </div>
        </div>
      </header>

      <main>
        {/* Hero: centred claim, two actions, then the product live in a framed panel. */}
        <section className="pt-16 pb-24 sm:pt-24">
          <div className="wrap grid justify-items-center gap-7 text-center">
            <p
              className="t-enter panel inline-flex items-center gap-2 rounded-md p-1 pr-3 text-xs"
              style={{ "--i": 0 } as React.CSSProperties}
            >
              <span className="caps rounded bg-foreground px-1.5 py-0.5 text-[10px] text-background">
                GST
              </span>
              Built for Indian GST: CGST, SGST and IGST
            </p>
            <h1
              className="t-enter display max-w-4xl text-5xl text-balance sm:text-6xl lg:text-7xl"
              style={{ "--i": 1 } as React.CSSProperties}
            >
              GST bookkeeping for <em>freelancers</em> and <em>small shops</em>
            </h1>
            <p
              className="t-enter max-w-xl text-lg text-pretty text-muted-foreground"
              style={{ "--i": 2 } as React.CSSProperties}
            >
              Photograph a bill. BillBuddy reads the vendor, GSTIN and tax, checks the maths, and
              keeps it ready for your CA.
            </p>
            <div
              className="t-enter flex flex-wrap justify-center gap-3"
              style={{ "--i": 3 } as React.CSSProperties}
            >
              <Button asChild variant="outline" size="lg" className={ACTION}>
                <a href="#review">
                  See how it works
                  <ArrowDown aria-hidden="true" />
                </a>
              </Button>
              <Button asChild size="lg" className={ACTION}>
                <Link href="/sign-in">{MAIN_ACTION}</Link>
              </Button>
            </div>
            <p
              className="t-enter text-sm text-muted-foreground"
              style={{ "--i": 3 } as React.CSSProperties}
            >
              JPG, PNG, HEIC or PDF, up to 10 MB a bill.
            </p>
          </div>

          <div className="wrap t-enter mt-16" style={{ "--i": 4 } as React.CSSProperties}>
            <div className="panel">
              <BillDemo />
              <div className="hair grid divide-y divide-(--hair) border-t sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                {[
                  { href: "#review", title: "Review", body: "Only doubtful fields need you." },
                  { href: "#checks", title: "GST checks", body: "Four checks run on every bill." },
                  { href: "#report", title: "CA report", body: "One Excel file at month end." },
                ].map((c) => (
                  <a
                    key={c.href}
                    href={c.href}
                    className="group grid gap-1.5 p-6 text-left transition-colors duration-150 hover:bg-(--paper)"
                  >
                    <span className="caps flex items-center justify-between text-[13px]">
                      {c.title}
                      <ArrowRight
                        className="size-4 transition-transform duration-150 ease-(--ease-out) group-hover:translate-x-0.5"
                        aria-hidden="true"
                      />
                    </span>
                    <span className="text-[15px] text-muted-foreground">{c.body}</span>
                  </a>
                ))}
              </div>
            </div>
          </div>
        </section>

        <FeatureSection
          id="review"
          n="01"
          eyebrow="Review"
          title={
            <>
              How a bill gets <em>filed</em>
            </>
          }
          rows={STEPS}
          picture={<ReviewPreview />}
        />
        <section id="checks" className="scroll-mt-20 pb-24">
          <div className="wrap panel">
            <div className="grid gap-4 px-6 pt-10 pb-8 sm:px-8 sm:pt-12">
              <p className="caps text-xs text-primary">#02 · Checks and reports</p>
              <h2 className="display max-w-2xl text-4xl text-balance sm:text-5xl">
                Every bill <em>checked</em> before your CA sees it
              </h2>
            </div>
            <div className="hair border-t">
              <Bento />
            </div>
          </div>
        </section>

        <section className="pb-24">
          <div className="wrap panel grid justify-items-center gap-6 px-6 py-20 text-center">
            <h2 className="display max-w-2xl text-4xl text-balance sm:text-5xl">
              Start with <em>this month&apos;s</em> bills
            </h2>
            <p className="max-w-md text-pretty text-muted-foreground">
              Your Google account creates your workspace, so there is no password to remember.
            </p>
            <Button asChild size="lg" className={ACTION}>
              <Link href="/sign-in">{MAIN_ACTION}</Link>
            </Button>
          </div>
        </section>
      </main>

      <footer className="hair border-t">
        <div className="wrap flex flex-wrap items-center justify-between gap-4 py-8 text-sm text-muted-foreground">
          <Wordmark className="inline-flex min-h-11 items-center" />
          <p>BillBuddy keeps your books. Your CA files your returns.</p>
        </div>
      </footer>
    </div>
  );
}

function FeatureSection({
  id,
  n,
  eyebrow,
  title,
  rows,
  picture,
}: {
  id: string;
  n: string;
  eyebrow: string;
  title: React.ReactNode;
  rows: FeatureRow[];
  picture: React.ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-20 pb-24">
      <div className="wrap panel">
        <div className="grid gap-4 px-6 pt-10 pb-8 sm:px-8 sm:pt-12">
          <p className="caps text-xs text-primary">
            #{n} · {eyebrow}
          </p>
          <h2 className="display max-w-2xl text-4xl text-balance sm:text-5xl">{title}</h2>
        </div>
        <div className="hair grid border-t lg:grid-cols-2">
          <FeatureRows rows={rows} />
          <div className="hair border-t lg:border-t-0 lg:border-l">{picture}</div>
        </div>
      </div>
    </section>
  );
}
