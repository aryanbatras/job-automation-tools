"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

interface DirtyState {
  dirty: boolean;
  setDirty: (value: boolean) => void;
}

const DirtyContext = React.createContext<DirtyState | null>(null);

export function ProfileGuard({ children }: { children: React.ReactNode }) {
  const [dirty, setDirty] = React.useState(false);

  React.useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const value = React.useMemo(() => ({ dirty, setDirty }), [dirty]);
  return <DirtyContext.Provider value={value}>{children}</DirtyContext.Provider>;
}

/** Tell the guard whether this panel has edits that are not saved yet. */
export function useUnsaved(dirty: boolean) {
  const context = React.useContext(DirtyContext);
  const setDirty = context?.setDirty;
  React.useEffect(() => {
    setDirty?.(dirty);
    return () => setDirty?.(false);
  }, [dirty, setDirty]);
}

export interface ProfileTab {
  id: string;
  title: string;
  meta: string;
  href: string;
  active: boolean;
}

export function ProfileTabs({ items }: { items: ProfileTab[] }) {
  const router = useRouter();
  const context = React.useContext(DirtyContext);
  const [pending, setPending] = React.useState<ProfileTab | null>(null);

  return (
    <>
      <nav aria-label="Profile sections" className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((item) =>
          item.active ? (
            <div key={item.id} className="min-w-0 rounded-xl bg-accent px-4 py-2.5 text-accent-foreground">
              <span className="block text-label font-semibold">{item.title}</span>
              <span className="mt-0.5 block truncate text-caption opacity-70">{item.meta}</span>
            </div>
          ) : (
            <Link
              key={item.id}
              href={item.href}
              onClick={(event) => {
                if (!context?.dirty) return;
                event.preventDefault();
                setPending(item);
              }}
              className="min-w-0 rounded-xl bg-card px-4 py-2.5 transition-colors hover:bg-secondary"
            >
              <span className="block text-label font-semibold">{item.title}</span>
              <span className="mt-0.5 block truncate text-caption text-muted-foreground">{item.meta}</span>
            </Link>
          ),
        )}
      </nav>

      <Dialog open={pending !== null} onOpenChange={(open) => !open && setPending(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>You have unsaved changes</DialogTitle>
            <DialogDescription>
              If you leave this tab, your edits on this page are lost. Save them first, or leave without saving.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="ghost" onClick={() => setPending(null)}>
              Keep editing
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                const target = pending;
                setPending(null);
                context?.setDirty(false);
                if (target) router.push(target.href);
              }}
            >
              Discard and leave
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
