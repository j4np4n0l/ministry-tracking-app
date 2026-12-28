export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { cleanNotificationStorage, usesNotificationBlob } = await import("./lib/notification-storage");
  // Vercel uses the authenticated scheduled cleanup endpoint.
  if (usesNotificationBlob()) return;
  const sweep = () => void cleanNotificationStorage().catch(() => console.error("Notification cleanup failed."));
  sweep();
  const timer = setInterval(sweep, 60 * 60 * 1000);
  timer.unref();
}
