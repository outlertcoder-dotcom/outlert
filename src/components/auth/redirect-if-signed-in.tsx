import { redirect } from "next/navigation";
import { getViewer } from "@/server/auth/guards";
import { safeInternalPath } from "@/lib/url";

/** Server component: send already-signed-in visitors away from auth screens. Render inside <Suspense>. */
export async function RedirectIfSignedIn({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const viewer = await getViewer();
  if (viewer) {
    const next = (await searchParams).next;
    redirect(safeInternalPath(typeof next === "string" ? next : null, "/dashboard"));
  }
  return null;
}
