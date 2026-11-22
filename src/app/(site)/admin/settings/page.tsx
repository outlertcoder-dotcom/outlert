import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { SettingRow } from "@/components/admin/settings-form";
import { PageHeader, Section } from "@/components/dashboard/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { requireOwnerPage } from "@/server/auth/page-guards";
import { editableSettings } from "@/server/modules/settings/service";

export const metadata: Metadata = { title: "Settings · Admin", robots: { index: false, follow: false } };

export default function SettingsPage() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Platform settings" description="Changes take effect straight away and are recorded in the audit log." />
      <Suspense fallback={<Skeleton className="h-96 rounded-xl" />}>
        <Settings />
      </Suspense>
    </div>
  );
}

async function Settings() {
  await connection();
  await requireOwnerPage("/admin/settings");
  const all = await editableSettings();
  const groups = [...new Set(all.map((s) => s.group))];
  return (
    <>
      {groups.map((g) => (
        <Section key={g} id={g.toLowerCase().replace(/\W+/g, "-")} title={g}>
          <div className="-my-4 divide-y">
            {all.filter((s) => s.group === g).map((s) => (
              <SettingRow key={s.key} k={s.key} label={s.label} help={s.help} value={s.value} defaultValue={s.defaultValue} min={s.min} max={s.max} unit={s.unit} />
            ))}
          </div>
        </Section>
      ))}
    </>
  );
}
