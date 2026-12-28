import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/supabase/server";
import PasswordForm from "./password-form";
import { PASSWORD_MINIMUM } from "./password-policy";

export default async function UpdatePasswordPage() {
  const { data: { user } } = await getCurrentUser();
  if (!user) redirect("/login");
  return <PasswordForm minimum={PASSWORD_MINIMUM} />;
}
