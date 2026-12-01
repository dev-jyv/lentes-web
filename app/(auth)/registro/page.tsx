import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/auth-shell";
import { AuthTabs } from "@/components/auth/auth-tabs";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("auth.register.title"), robots: { index: false } };

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ next?: string; email?: string }> }) {
  const { next, email } = await searchParams;
  return (
    <AuthShell title={t("auth.register.heading")} subtitle={t("auth.register.subtitle")}>
      <AuthTabs initial="register" next={next} email={email?.slice(0, 254)} />
    </AuthShell>
  );
}
