import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/auth-shell";
import { NewPasswordForm } from "@/components/auth/auth-forms";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("auth.newPassword.title"), robots: { index: false } };

export default function NewPasswordPage() {
  return (
    <AuthShell title={t("auth.newPassword.title")}>
      <NewPasswordForm />
    </AuthShell>
  );
}
