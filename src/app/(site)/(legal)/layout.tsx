/** Readable long-form layout for legal and help pages. */
export default function LegalLayout({ children }: LayoutProps<"/">) {
  return (
    <article className="mx-auto max-w-3xl py-2 [&_h1]:text-3xl [&_h1]:font-bold [&_h1]:tracking-tight [&_h2]:mt-10 [&_h2]:mb-3 [&_h2]:text-xl [&_h2]:font-semibold [&_li]:mt-1.5 [&_p]:mt-3 [&_p]:leading-7 [&_p]:text-foreground/85 [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:text-foreground/85">
      {children}
    </article>
  );
}
