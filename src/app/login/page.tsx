import LoginForm from "./login-form";
import { congregationPhotoAdmin } from "@/lib/congregation-photo-storage";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string | string[] }>;
}) {
  const { mode } = await searchParams;
  let congregationName: string | null = null;
  try {
    const admin = congregationPhotoAdmin();
    const settings = admin
      ? await admin.from("congregation_settings").select("congregation_name").eq("id", 1).maybeSingle()
      : null;
    congregationName = settings?.data?.congregation_name?.trim() || null;
  } catch {
    // Sign-in remains available if branding cannot be loaded.
  }
  return <LoginForm key={mode === "existing" ? "existing" : "pin"} initialMode={mode === "existing" ? "existing" : "pin"} congregationName={congregationName} />;
}
