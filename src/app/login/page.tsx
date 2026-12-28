import LoginForm from "./login-form";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string | string[] }>;
}) {
  const { mode } = await searchParams;
  return <LoginForm key={mode === "existing" ? "existing" : "pin"} initialMode={mode === "existing" ? "existing" : "pin"} />;
}
