
"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import Image from "next/image";
import Link, { useLinkStatus } from "next/link";
import { usePathname, useRouter } from "next/navigation";

import { createClient } from "@/lib/supabase/client";
import {
  LayoutDashboard,
  Users,
  ClipboardList,
  UserRound,
  UsersRound,
  Map,
  BarChart3,
  ScrollText,
  NotebookPen,
  Settings,
  Sun,
  Moon,
  Menu,
  X,
  CircleUserRound,
  BookOpen,
} from "lucide-react";
import NotificationBell from "@/components/notification-bell";
import ProfileAvatar from "@/components/profile-avatar";
import { roleLabel } from "@/lib/role-label";
import { MessageSquarePlus } from "lucide-react";
import UserPresence from "@/components/user-presence";
import WarmPeopleDirectory from "@/components/warm-people-directory";

const navigation = [
  { name: "Dashboard", href: "/", icon: LayoutDashboard },
  { name: "People", href: "/contacts", icon: Users },
  { name: "Visits", href: "/visits", icon: ClipboardList },
  { name: "Publishers", href: "/publishers", icon: UserRound },
  { name: "Territories", href: "/territories", icon: Map },
  { name: "Groups", href: "/groups", icon: UsersRound },
  { name: "Reports", href: "/reports", icon: BarChart3 },
  { name: "Activity", href: "/activity", icon: ScrollText },
  { name: "Personal Planner", href: "/planner", icon: NotebookPen },
  { name: "Feedback", href: "/feedback", icon: MessageSquarePlus },
  { name: "User Guide", href: "/guide", icon: BookOpen },
  { name: "Settings", href: "/settings", icon: Settings },
];

function NavigationPending() {
  const { pending } = useLinkStatus();
  return <span aria-hidden className={`ml-auto h-2 w-2 rounded-full bg-current ${pending ? "animate-pulse" : "invisible"}`} />;
}

type ThemeMode = "light" | "dark" | "system";

type AppShellProps = {
  children: ReactNode;
  fullName: string;
  role: string;
  avatar?: { id: string; path: string } | null;
  initialAccentColor: string;
  initialLightAccentColor: string;
  initialDarkAccentColor: string;
  initialThemeMode: ThemeMode;
  initialCongregationName: string;
  initialCongregationPhoto: string | null;
  viewerId?: string;
};

export default function AppShell({
  children,
  fullName,
  role,
  avatar,
  initialAccentColor,
  initialLightAccentColor,
  initialDarkAccentColor,
  initialThemeMode,
  initialCongregationName,
  initialCongregationPhoto,
  viewerId,
}: AppShellProps) {

  const pathname = usePathname();
  const router = useRouter();
  useEffect(() => {
    // Warm the most-used screens after the current page has settled.
    const paths = ["/contacts", "/visits", "/"];
    const timers = paths.map((path, index) => window.setTimeout(() => {
      if (path !== pathname && document.visibilityState === "visible") router.prefetch(path);
    }, 4000 + index * 1500));
    return () => timers.forEach(window.clearTimeout);
  }, [pathname, router]);
  const supabase = createClient();
  const isAdmin = role === "admin";

  const initialDark =
    initialThemeMode === "dark" ||
    (initialThemeMode === "system" &&
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches);

  const [theme, setTheme] = useState<"light" | "dark">(
    initialDark ? "dark" : "light"
  );
  const [colors, setColors] = useState({ light: initialLightAccentColor, dark: initialDarkAccentColor });
  const [mode, setMode] = useState<ThemeMode>(initialThemeMode);
  const accentColor = colors[theme] || initialAccentColor;
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [pendingDeletionCount, setPendingDeletionCount] = useState(0);
  const [congregationPhoto, setCongregationPhoto] = useState(initialCongregationPhoto);
  const [congregationName, setCongregationName] = useState(initialCongregationName);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setMobileMenuOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = previous; window.removeEventListener("keydown", onKey); };
  }, [mobileMenuOpen]);

  useEffect(() => {
    let mounted = true;
    async function loadName() {
      const { data } = await supabase.from("congregation_settings").select("congregation_name, photo_path").eq("id", 1).maybeSingle();
      if (mounted && data?.congregation_name) { setCongregationName(data.congregation_name); setCongregationPhoto(data.photo_path ?? null); }
    }
    // The server already supplies the current branding on navigation.
    const refresh = () => { void loadName(); };
    const channel = supabase.channel("congregation-branding")
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "congregation_settings" }, refresh)
      .subscribe();
    window.addEventListener("focus", refresh);
    window.addEventListener("congregation-name-updated", refresh);
    return () => {
      mounted = false;
      window.removeEventListener("focus", refresh);
      window.removeEventListener("congregation-name-updated", refresh);
      void supabase.removeChannel(channel);
    };
  }, [supabase]);

  useEffect(() => {
    if (!isAdmin) {
      return;
    }

    let mounted = true;

    async function loadPendingCount() {
      const { count, error } = await supabase
        .from("deletion_requests")
        .select("id", { count: "exact", head: true })
        .eq("status", "pending");

      if (!mounted) return;

      if (error) {
        console.error("Unable to load pending deletion count:", error.message);
        return;
      }

      setPendingDeletionCount(count ?? 0);
    }

    loadPendingCount();

    const channel = supabase
      .channel("pending-deletion-notifications")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "deletion_requests",
        },
        () => {
          loadPendingCount();
        }
      )
      .subscribe();

    return () => {
      mounted = false;
      supabase.removeChannel(channel);
    };
  }, [isAdmin, supabase]);

  const applyTheme = useCallback((nextMode: ThemeMode, nextColors: { light: string; dark: string }) => {
    const isDark =
      nextMode === "dark" ||
      (nextMode === "system" &&
        window.matchMedia("(prefers-color-scheme: dark)").matches);

    setTheme(isDark ? "dark" : "light");
    setMode(nextMode);
    setColors(nextColors);

    document.documentElement.classList.toggle("dark", isDark);
    document.documentElement.style.setProperty("--accent-color", isDark ? nextColors.dark : nextColors.light);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", initialDark);
    document.documentElement.style.setProperty(
      "--accent-color",
      initialDark ? initialDarkAccentColor : initialLightAccentColor
    );

    function handleThemeUpdate(event: Event) {
      const customEvent = event as CustomEvent<{
        mode: ThemeMode;
        colors: { light: string; dark: string };
      }>;

      applyTheme(customEvent.detail.mode, customEvent.detail.colors);
    }

    window.addEventListener("theme-settings-updated", handleThemeUpdate);

    return () => {
      window.removeEventListener("theme-settings-updated", handleThemeUpdate);
    };
  }, [applyTheme, initialDark, initialDarkAccentColor, initialLightAccentColor]);

  useEffect(() => {
    if (mode !== "system") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const update = () => {
      setTheme(media.matches ? "dark" : "light");
      document.documentElement.classList.toggle("dark", media.matches);
      document.documentElement.style.setProperty("--accent-color", media.matches ? colors.dark : colors.light);
    };
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [mode, colors]);

  async function toggleTheme() {
    const nextMode = theme === "light" ? "dark" : "light";

    applyTheme(nextMode, colors);

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      const { error } = await supabase
        .from("profiles")
        .update({ theme_preference: nextMode })
        .eq("id", user.id);

      if (error) {
        console.error("Unable to save theme preference:", error.message);
      }
    }
  }

  function isActive(href: string) {
    return href === "/"
      ? pathname === "/"
      : pathname.startsWith(href);
  }

  function NotificationBadge() {
    if (!isAdmin || pendingDeletionCount === 0) return null;

    return (
      <span className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1.5 text-[11px] font-bold leading-none text-white">
        {pendingDeletionCount > 99 ? "99+" : pendingDeletionCount}
      </span>
    );
  }

  function renderNavigation() {
    return navigation.map((item) => {
      const Icon = item.icon;
      const active = isActive(item.href);
      const showBadge = item.href === "/settings" && isAdmin;

      return (
        <Link
          key={item.href}
          href={item.href}
          prefetch={false}
          onMouseEnter={() => router.prefetch(item.href)}
          onFocus={() => router.prefetch(item.href)}
          onClick={() => setMobileMenuOpen(false)}
          style={active ? { backgroundColor: accentColor } : undefined}
          className={`flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium transition-colors ${
            active
              ? "text-white"
              : "text-slate-400 hover:bg-slate-800 hover:text-white"
          }`}
        >
          <Icon size={20} strokeWidth={1.8} />

          <span>{item.name}</span>
          <NavigationPending />

          {showBadge && <NotificationBadge />}
        </Link>
      );
    });
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 transition-colors dark:bg-slate-950 dark:text-slate-100">
      <UserPresence />
      {viewerId && <WarmPeopleDirectory userId={viewerId} />}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col bg-slate-900 text-white lg:flex">
        <div className="flex h-20 items-center gap-3 border-b border-slate-800 px-6">
          {congregationPhoto ? <Image src={`/api/congregation-icon?v=${encodeURIComponent(congregationPhoto)}`} alt="Congregation logo" width={40} height={40} unoptimized className="h-10 w-10 rounded-xl object-contain" /> :
            <div className="flex h-10 w-10 items-center justify-center rounded-xl text-white" style={{ backgroundColor: accentColor }}><Users size={22} /></div>}

          <div>
            <p className="font-semibold">JW Field Ministry</p>
            <p className="max-w-40 truncate text-xs text-slate-400" title={congregationName}>
              {congregationName}
            </p>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6">
          <p className="mb-3 px-3 text-xs font-semibold uppercase tracking-wider text-slate-500">
            Workspace
          </p>

          <nav className="space-y-1">{renderNavigation()}</nav>
        </div>

        <div className="mt-auto border-t border-slate-800 p-4">
          <div className="flex items-center gap-3 rounded-xl bg-slate-800 p-3">
            {avatar ? <ProfileAvatar id={avatar.id} path={avatar.path} name={fullName} className="h-10 w-10" /> :
              <div className="flex h-10 w-10 items-center justify-center rounded-full font-semibold text-white" style={{ backgroundColor: accentColor }}>{fullName.charAt(0).toUpperCase()}</div>}

            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{fullName}</p>
              <p className="text-xs text-slate-400">{roleLabel(role)}</p>
            </div>
          </div>
        </div>
      </aside>

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            aria-label="Close navigation"
            className="absolute inset-0 bg-black/50"
            onClick={() => setMobileMenuOpen(false)}
          />

          <aside role="dialog" aria-modal="true" aria-label="Navigation" className="relative flex h-full w-72 max-w-[90vw] flex-col bg-slate-900 text-white">
            <div className="flex h-20 items-center justify-between border-b border-slate-800 px-5">
              <div className="flex min-w-0 items-center gap-2">
                {congregationPhoto && <Image src={`/api/congregation-icon?v=${encodeURIComponent(congregationPhoto)}`} alt="Congregation logo" width={32} height={32} unoptimized className="h-8 w-8 rounded-lg object-contain" />}
                <div className="min-w-0"><span className="font-semibold">JW Field Ministry</span><p className="truncate text-xs text-slate-400">{congregationName}</p></div>
              </div>

              <button
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close menu"
              >
                <X size={22} />
              </button>
            </div>

            <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto p-4">
              {renderNavigation()}
            </nav>
          </aside>
        </div>
      )}

      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-2 border-b border-slate-200 bg-white/90 px-3 backdrop-blur dark:border-slate-800 dark:bg-slate-900/90 sm:h-20 sm:px-5 lg:px-8">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg p-2 hover:bg-slate-100 dark:hover:bg-slate-800 lg:hidden"
              aria-label="Open navigation"
            >
              <Menu size={22} />
            </button>

            <div className="min-w-0">
              <p className="max-w-32 truncate text-sm text-slate-500 dark:text-slate-400 sm:max-w-xs">
                {congregationName}
              </p>

              <h1 className="font-semibold">
                {navigation.find((item) => isActive(item.href))?.name ??
                  "Workspace"}
              </h1>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            <button
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="rounded-xl border border-slate-200 p-2.5 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              {theme === "light" ? <Moon size={19} /> : <Sun size={19} />}
            </button>

            <NotificationBell />

            <Link
              href="/settings"
              aria-label="Open settings and profile"
              className="ml-1 flex h-10 w-10 items-center justify-center rounded-full font-semibold text-white"
              style={{ backgroundColor: accentColor }}
            >
            <CircleUserRound size={20} aria-hidden="true" />
          </Link>
          </div>
        </header>

        <main className="min-w-0 p-3 sm:p-5 lg:p-8">
          <div className="mx-auto min-w-0 max-w-7xl">{children}</div>
        </main>
      </div>


    </div>
  );
}
