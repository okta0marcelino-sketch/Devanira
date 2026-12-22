// Public pages that can be read without signing in.
import Link from "next/link";
import type { ReactNode } from "react";
import { Symbol, Wordmark } from "./brand";
export function InfoPage({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <main className="info">
      <Link className="lockup" href="/" aria-label="Devanira">
        <Symbol size={26} />
        <Wordmark height={19} />
      </Link>
      <article className="content">
        <h1>{title}</h1>
        {children}
      </article>
      <footer>
        <a href="/privacy">Privasi</a>
        <a href="/terms">Ketentuan</a>
        <a href="/changelog">Perubahan</a>
        <a href="/status">Status</a>
      </footer>
    </main>
  );
}
