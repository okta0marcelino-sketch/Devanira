import type { ReactNode } from "react";
import { Brand } from "@/components/shell";

export default function Open({ children }: { children: ReactNode }) {
  return (
    <main id="main" className="mx-auto grid min-h-dvh w-full max-w-md content-start gap-10 px-5 py-10 sm:content-center">
      <Brand />
      <div>{children}</div>
    </main>
  );
}
