import { Wordmark } from "@/components/brand/wordmark";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="landing grid min-h-dvh grid-rows-[auto_1fr]">
      <header className="wrap flex h-14 items-center">
        <Wordmark className="inline-flex min-h-11 items-center" />
      </header>
      <main className="grid place-items-center px-4 pb-24 sm:px-6">{children}</main>
    </div>
  );
}
