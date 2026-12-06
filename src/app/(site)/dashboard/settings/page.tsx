import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader, Section } from "@/components/dashboard/page-header";
import { InterestsPicker } from "@/components/settings/interests-picker";
import { NotificationPreferences } from "@/components/settings/notification-preferences";
import { ProfileForm } from "@/components/settings/profile-form";
import { Skeleton } from "@/components/ui/skeleton";
import { requireUserPage } from "@/server/auth/page-guards";
import { hasPermission } from "@/server/auth/permissions";
import { getAccountOverview, getInterestIds } from "@/server/modules/account/service";
import { getCategoryTree } from "@/server/modules/categories/queries";
import { listPreferences } from "@/server/modules/notifications/service";
import { toCityOption } from "@/server/modules/geo/cities";

export const metadata: Metadata = { title: "Settings", robots: { index: false } };

export default function SettingsPage() {
  return (
    <>
      <PageHeader title="Settings" description="Your profile, interests and notifications." />
      <Suspense fallback={<SettingsSkeleton />}>
        <SettingsContent />
      </Suspense>
    </>
  );
}

async function SettingsContent() {
  const { actor } = await requireUserPage("/dashboard/settings");
  const [o, interestIds, tree, prefs] = await Promise.all([
    getAccountOverview(actor.id),
    getInterestIds(actor.id),
    getCategoryTree(),
    listPreferences(actor.id),
  ]);
  return (
    <div className="flex flex-col gap-6">
      <Section id="profile" title="Profile" description="How you appear and where you are.">
        <ProfileForm
          email={o.user.email}
          initialCity={o.user.cityRef ? toCityOption(o.user.cityRef) : null}
          defaults={{
            name: o.user.name,
            countryCode: o.user.countryCode,
            postalCode: o.user.postalCode ?? "",
            cityId: o.user.cityId ?? null,
            timeZone: o.user.timeZone ?? "",
          }}
        />
      </Section>
      <Section
        id="interests"
        title="Interests"
        description="Pick categories you care about. We use them to personalize your feed."
      >
        <InterestsPicker categories={tree} initial={interestIds} />
      </Section>
      <Section id="notifications" title="Notifications" description="Choose how we keep you posted.">
        <NotificationPreferences initial={prefs} isSeller={Boolean(o.channel)} isModerator={hasPermission(actor, "DEALS_MODERATE")} />
      </Section>
    </div>
  );
}

function SettingsSkeleton() {
  return (
    <div className="flex flex-col gap-6" role="status" aria-label="Loading settings">
      <Skeleton className="h-96 rounded-xl" />
      <Skeleton className="h-72 rounded-xl" />
    </div>
  );
}
