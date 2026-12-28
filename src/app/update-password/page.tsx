import { redirect } from "next/navigation";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import { isInstallationOwner } from "@/lib/installation-owner";
import PasswordForm from "./password-form";

export default async function UpdatePasswordPage() {
  const { data: { user } } = await getCurrentUser();
  if (!user) redirect("/login");
  const client = await createClient();
  const owner = await isInstallationOwner(client, user.id).catch(() => false);
  return <PasswordForm minimum={owner ? 8 : 12} />;
}
