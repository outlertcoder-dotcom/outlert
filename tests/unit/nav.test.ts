import { describe, expect, it } from "vitest";
import { hasSectionSidebar } from "@/config/nav";

describe("hasSectionSidebar (only one sidebar per page)", () => {
  it.each(["/dashboard", "/dashboard/saved", "/admin", "/admin/reports", "/business/deals", "/business/analytics"])(
    "%s uses its own section sidebar",
    (path) => expect(hasSectionSidebar(path)).toBe(true),
  );

  it.each(["/", "/deals", "/deals/abc-123", "/channels/x", "/business/upgrade", "/dashboarding", "/administrator"])(
    "%s uses the global rail",
    (path) => expect(hasSectionSidebar(path)).toBe(false),
  );
});
