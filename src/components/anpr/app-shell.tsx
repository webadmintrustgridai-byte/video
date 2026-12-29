import {
  Download,
  LayoutDashboard,
  Lock,
  Moon,
  Sun,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Toaster } from "@/components/ui/sonner";
import { COMMAND_CENTER_URL } from "@/lib/anpr/app-links";
import type { AppPermission } from "@/lib/anpr/auth-types";
import { promptPwaInstall, usePwaStatus } from "@/lib/anpr/pwa-service";

import { AccountDialog } from "./account-dialog";
import { AppBrand, ThisApp, type BrandApp } from "./app-brand";
import { DemoChip, DemoDataByDefault } from "./demo-data-bar";
import { EmptyState } from "./ops-ui";
import { PlatformProviders } from "./platform-providers";
import { OfflineBar } from "./pwa-bar";
import { SharedDataNotice } from "./shared-data-notice";

export interface AppPage<T extends string> {
  id: T;
  label: string;
  icon: LucideIcon;
  /** The part of the app this page belongs to. */
  section: string;
  /** Who may open it. Pages a person may not open are not shown. */
  needs: AppPermission;
}

/** Light unless this person chose dark. The choice is the same in every app. */
export function useTheme() {
  const [isLight, setIsLight] = useState(() => localStorage.getItem("gatewatch_theme") !== "dark");
  useEffect(() => {
    document.documentElement.classList.toggle("dark", !isLight);
    document.documentElement.classList.toggle("light", isLight);
  }, [isLight]);
  const toggle = () => {
    localStorage.setItem("gatewatch_theme", isLight ? "dark" : "light");
    setIsLight(!isLight);
  };
  return { isLight, toggle };
}

/** The page is in the address, so it is still open after a refresh and the back button works. */
export function usePage<T extends string>(pages: ReadonlyArray<AppPage<T>>) {
  const [id, setId] = useState(() => window.location.hash.slice(1));
  useEffect(() => {
    const follow = () => {
      setId(window.location.hash.slice(1));
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, []);
  const page = pages.find((p) => p.id === id) ?? pages[0];
  return [page?.id, (next: T) => void (window.location.hash = next)] as const;
}

/** The frame of the app: its parts, the pages of the open part, and who is signed in. */
export function AppShell<T extends string>({
  pages,
  page,
  onOpen,
  children,
}: {
  /** Only the pages this person may open. */
  pages: ReadonlyArray<AppPage<T>>;
  page: T | undefined;
  onOpen: (page: T) => void;
  children: ReactNode;
}) {
  const { isLight, toggle } = useTheme();
  const { canInstall } = usePwaStatus();
  const [accountOpen, setAccountOpen] = useState(false);
  const isAllowed = page !== undefined;
  const sections = [...new Set(pages.map((p) => p.section))];
  const section = pages.find((p) => p.id === page)?.section;
  const shown = pages.filter((p) => p.section === section);
  const parts = sections.map((name) => (
    <button
      key={name}
      type="button"
      aria-current={name === section ? "true" : undefined}
      onClick={() => onOpen(pages.find((p) => p.section === name)!.id)}
      className={`h-10 flex-1 whitespace-nowrap rounded-lg px-2 text-sm font-semibold transition-colors lg:flex-none lg:px-5 ${
        name === section
          ? "bg-card text-primary shadow-xs"
          : "text-muted-foreground hover:text-foreground"
      }`}
    >
      {name}
    </button>
  ));

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header
        className="sticky top-0 z-30 border-b border-border/80 bg-card/95 backdrop-blur-md"
        style={{ paddingTop: "env(safe-area-inset-top)" }}
      >
        <div className="mx-auto flex max-w-[90rem] items-center gap-2 px-3 py-2.5 sm:px-5">
          <AppBrand />
          {isAllowed && (
            <nav
              aria-label="Parts"
              className="mx-auto hidden gap-1 rounded-xl bg-muted p-1 lg:flex"
            >
              {parts}
            </nav>
          )}
          <div className="ml-auto lg:ml-0 flex items-center gap-2">
            <span className="hidden sm:block">
              <DemoChip />
            </span>
            {canInstall && (
              <Button
                type="button"
                variant="outline"
                className="h-10"
                onClick={() => void promptPwaInstall()}
              >
                <Download className="size-4" aria-hidden="true" />
                <span className="hidden sm:inline">Install app</span>
                <span className="sr-only sm:hidden">Install app</span>
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="size-10"
              aria-label={isLight ? "Switch to Dark Mode" : "Switch to Light Mode"}
              onClick={toggle}
            >
              {isLight ? (
                <Moon className="size-4" aria-hidden="true" />
              ) : (
                <Sun className="size-4" aria-hidden="true" />
              )}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="size-10"
              aria-label="Your account"
              onClick={() => setAccountOpen(true)}
            >
              <UserRound className="size-5" aria-hidden="true" />
            </Button>
          </div>
        </div>
        {isAllowed && (
          <nav
            aria-label="Parts"
            className="mx-3 mb-2 flex gap-1 rounded-xl bg-muted p-1 lg:hidden"
          >
            {parts}
          </nav>
        )}
        {isAllowed && (
          <nav
            aria-label="Pages"
            className="flex gap-1 overflow-x-auto border-t border-border/60 px-2 py-1.5 lg:hidden"
          >
            {shown.map((p) => (
              <NavButton key={p.id} page={p} isOpen={p.id === page} onOpen={() => onOpen(p.id)} />
            ))}
          </nav>
        )}
      </header>
      <div className="mx-auto flex max-w-[90rem]">
        {isAllowed && (
          <nav
            aria-label="Pages"
            className="sticky top-16 hidden h-[calc(100vh-4rem)] w-56 shrink-0 flex-col gap-1 border-r border-border/70 p-3 lg:flex"
          >
            {shown.map((p) => (
              <NavButton key={p.id} page={p} isOpen={p.id === page} onOpen={() => onOpen(p.id)} />
            ))}
            <a
              href={COMMAND_CENTER_URL}
              className="mt-auto flex h-11 items-center gap-2.5 rounded-lg border border-border px-3 text-sm font-medium hover:bg-secondary"
            >
              <LayoutDashboard className="size-4 shrink-0" aria-hidden="true" />
              Command Center
            </a>
          </nav>
        )}
        <main className="min-w-0 flex-1 space-y-5 px-3 py-5 sm:px-5">
          <OfflineBar />
          <SharedDataNotice />
          {isAllowed ? (
            children
          ) : (
            <EmptyState
              icon={Lock}
              title="Your account cannot open this app"
              description="Ask your administrator to change your role, or sign in with another account."
            />
          )}
        </main>
      </div>
      <AccountDialog open={accountOpen} onOpenChange={setAccountOpen} />
    </div>
  );
}

function NavButton({
  page: { label, icon: Icon },
  isOpen,
  onOpen,
}: {
  page: AppPage<string>;
  isOpen: boolean;
  onOpen: () => void;
}) {
  const button = useRef<HTMLButtonElement>(null);
  // On a phone the page bar scrolls, so bring the open page into sight.
  useEffect(() => {
    if (isOpen) button.current?.scrollIntoView?.({ block: "nearest", inline: "center" });
  }, [isOpen]);
  return (
    <button
      ref={button}
      type="button"
      aria-current={isOpen ? "page" : undefined}
      onClick={onOpen}
      className={`flex h-11 shrink-0 items-center gap-2.5 rounded-lg px-3 text-left text-sm font-medium transition-colors ${
        isOpen
          ? "bg-primary text-primary-foreground shadow-xs"
          : "text-muted-foreground hover:bg-secondary hover:text-foreground"
      }`}
    >
      <Icon className="size-4 shrink-0" aria-hidden="true" />
      {label}
    </button>
  );
}

/** Signs people in, brings the shared records, and shows messages. The same for every app. */
export function StaffApp({ app, children }: { app: BrandApp; children: ReactNode }) {
  return (
    <ThisApp.Provider value={app}>
      <PlatformProviders withLogins>
        <DemoDataByDefault />
        {children}
        <Toaster position="top-right" />
      </PlatformProviders>
    </ThisApp.Provider>
  );
}

/** One step of a list of things to do once. */
export function StepList({
  label,
  steps,
}: {
  label: string;
  steps: { title: string; text: string; isDone: boolean; onOpen: () => void }[];
}) {
  const done = steps.filter((s) => s.isDone).length;
  return (
    <section
      aria-label={label}
      className="overflow-hidden rounded-xl border border-border/80 bg-card shadow-xs"
    >
      <div className="space-y-2 border-b border-border/70 p-4 sm:p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold">{label}</h2>
          <p className="text-sm font-medium text-muted-foreground">
            {done} of {steps.length} done
          </p>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden="true">
          <div
            className="h-full rounded-full bg-[var(--ops-positive)] transition-all"
            style={{ width: `${(done / steps.length) * 100}%` }}
          />
        </div>
      </div>
      <ol className="divide-y divide-border/70">
        {steps.map((s, i) => (
          <li key={s.title} className="flex items-center gap-3 p-3.5 sm:px-5">
            <span
              aria-hidden="true"
              className={`flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                s.isDone
                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                  : "bg-primary/10 text-primary"
              }`}
            >
              {s.isDone ? "✓" : i + 1}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">
                {s.title}
                <span className="sr-only">{s.isDone ? " (done)" : " (to do)"}</span>
              </p>
              <p className="text-xs text-muted-foreground sm:text-sm">{s.text}</p>
            </div>
            <Button
              type="button"
              size="sm"
              variant={s.isDone ? "outline" : "default"}
              className="h-9 shrink-0"
              onClick={s.onOpen}
            >
              {s.isDone ? "Open" : "Start"}
            </Button>
          </li>
        ))}
      </ol>
    </section>
  );
}
