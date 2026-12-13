"use client";

import { Toaster as Sonner, toast } from "sonner";

function Toaster() {
  return (
    <Sonner
      theme="light"
      position="bottom-right"
      toastOptions={{
        classNames: {
          toast:
            "!bg-background !text-foreground !border-transparent !rounded-xl !font-sans !text-body",
          description: "!text-muted-foreground",
          actionButton: "!bg-secondary !text-foreground",
          cancelButton: "!bg-secondary !text-foreground",
        },
      }}
    />
  );
}

export { Toaster, toast };
