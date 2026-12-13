"use client";

import { BookOpen, ClipboardCheck, House, LogOut, Pill, RefreshCw, UsersRound, UserRound, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Education } from "@/components/education";
import { ResidentWorkspace } from "@/components/resident";
import { Wordmark } from "@/components/site";
import { InAppGuide } from "@/components/in-app-guide";
import { ThemeControl } from "@/components/theme-control";
import { StaffWorkspace } from "@/components/staff";
import type { NavigationGuard } from "@/components/staff-navigation";
import type { Workspace } from "@/lib/server/contracts";
import { clearScreeningDraft, getScreeningDraft } from "@/lib/screening-draft";
import { loadWorkspace } from "@/lib/workspace-client";

type ResidentTab = "overview" | "screening" | "treatment" | "contacts" | "education";
type StaffTab = "overview" | "screenings" | "patients" | "contacts";
type Destination<T> = { id: T; label: string; icon: LucideIcon };

const residentNav: Destination<ResidentTab>[] = [
  { id: "overview", label: "Beranda", icon: House },
  { id: "screening", label: "Skrining", icon: ClipboardCheck },
  { id: "treatment", label: "Obat", icon: Pill },
  { id: "contacts", label: "Kontak erat", icon: UsersRound },
  { id: "education", label: "Kenali TB", icon: BookOpen },
];

const staffNav: Destination<StaffTab>[] = [
  { id: "overview", label: "Ringkasan", icon: House },
  { id: "screenings", label: "Skrining", icon: ClipboardCheck },
  { id: "patients", label: "Pasien", icon: UserRound },
  { id: "contacts", label: "Kontak erat", icon: UsersRound },
];

const roleName = { resident: "Warga", kader: "Kader Desa", staff: "Petugas PKM" };

function tabPath(tab: ResidentTab | StaffTab): string {
  return tab === "overview" ? "/ruang" : `/ruang?tab=${tab}`;
}

export function WorkspaceShell() {
  const router = useRouter();
  const params = useSearchParams();
  const requestedTab = params.get("tab");
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [leaving, setLeaving] = useState(false);
  const latestRequest = useRef(0);
  const writes = useRef(0);
  const currentTab = useRef(requestedTab);
  const staffNavigationGuard = useRef<NavigationGuard | null>(null);

  useEffect(() => { currentTab.current = requestedTab; }, [requestedTab]);

  const refresh = useCallback(function fetchWorkspace(quiet = false) {
    if (writes.current) return;
    const request = ++latestRequest.current;
    void loadWorkspace().then((data) => {
      if (latestRequest.current !== request) return;
      if (!data.user) {
        const query = currentTab.current ? new URLSearchParams({ tujuan: currentTab.current }).toString() : "";
        router.replace(query ? `/masuk?${query}` : "/masuk");
      } else if (data.user.role === "staff" && staffNavigationGuard.current) {
        staffNavigationGuard.current(() => {
          // A poll may have superseded this response while the discard dialog was open.
          if (latestRequest.current === request) setWorkspace(data);
          else fetchWorkspace();
        }, { userId: data.user.id, quiet });
      } else {
        setWorkspace(data);
      }
    }).catch((cause: unknown) => {
      if (!quiet && latestRequest.current === request) {
        setError(cause instanceof Error ? cause.message : "Ruang layanan belum dapat dimuat.");
      }
    }).finally(() => {
      if (latestRequest.current === request) setLoading(false);
    });
  }, [router]);

  function refreshNow() {
    if (writes.current) return;
    setLoading(true);
    setError("");
    refresh();
  }

  useEffect(() => {
    refresh();
    const onFocus = () => { if (document.visibilityState === "visible") refresh(true); };
    const timer = window.setInterval(onFocus, 60_000);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      latestRequest.current += 1;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [refresh]);

  const submitAction = useCallback(async (action: string, fields?: Record<string, unknown>) => {
    const request = ++latestRequest.current;
    writes.current += 1;
    try {
      const data = await loadWorkspace(action, fields);
      if (data.user && request === latestRequest.current) setWorkspace(data);
      return data;
    } finally {
      writes.current -= 1;
      if (request === latestRequest.current) setLoading(false);
    }
  }, []);

  const refreshWorkspace = useCallback(async () => {
    if (writes.current) return loadWorkspace();
    const request = ++latestRequest.current;
    const data = await loadWorkspace();
    if (data.user && request === latestRequest.current) setWorkspace(data);
    return data;
  }, []);

  async function logout() {
    setLeaving(true);
    setError("");
    try {
      await submitAction("logout");
      clearScreeningDraft();
      setWorkspace(null);
      router.replace("/");
    } catch (cause) {
      setLeaving(false);
      setError(cause instanceof Error ? cause.message : "Gagal keluar.");
    }
  }

  if (!workspace?.user) {
    return (
      <main className="site-width shell-fallback">
        <Wordmark />
        {error ? (
          <section className="shell-error"><p className="form-message error" role="alert">{error}</p><button type="button" className="button button-primary" onClick={refreshNow}>Coba lagi</button></section>
        ) : <p role="status">Memuat ruang layanan…</p>}
      </main>
    );
  }

  const user = workspace.user;
  const isResident = user.role === "resident";
  const residentTab = residentNav.find(({ id }) => id === requestedTab)?.id ?? "overview";
  const staffTab = staffNav.find(({ id }) => id === requestedTab)?.id ?? "overview";
  const items = isResident ? residentNav : staffNav;
  const selected = isResident ? residentTab : staffTab;
  function guardTab(event: { preventDefault(): void }, tab: StaffTab | ResidentTab) {
    if (!staffNavigationGuard.current) return;
    event.preventDefault();
    staffNavigationGuard.current(() => router.push(tabPath(tab)));
  }

  function requestLogout() {
    if (staffNavigationGuard.current) staffNavigationGuard.current(logout);
    else void logout();
  }

  const navigation = (
    <nav className="workspace-nav" aria-label="Ruang layanan">
      {items.map(({ id, label, icon: Icon }) => (
        <Link href={tabPath(id)} key={id} onNavigate={(event) => guardTab(event, id)} aria-current={id === selected ? "page" : undefined}>
          <Icon size={20} aria-hidden="true" /><span>{label}</span>
        </Link>
      ))}
    </nav>
  );

  return (
    <div className={isResident ? "workspace-shell" : "workspace-shell staff-shell"}>
      <header className="workspace-header">
        <div className="site-width workspace-header-inner">
          <Wordmark workspace onNavigate={(event) => guardTab(event, "overview")} />
          {isResident && navigation}
          <div className="workspace-user">
            <span className="role-label">{roleName[user.role]}</span>
            <InAppGuide />
            <ThemeControl />
            <button type="button" className="icon-button" aria-label="Muat ulang data" title="Muat ulang data" disabled={loading || leaving} onClick={refreshNow}>
              <RefreshCw size={18} aria-hidden="true" />
            </button>
            <button type="button" className="icon-button" disabled={leaving} aria-label="Keluar" title="Keluar" onClick={requestLogout}>
              <LogOut size={19} aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>
      {!isResident && navigation}
      <main className="site-width workspace-main" aria-busy={loading}>
        {error && <p role="alert" className="form-message error workspace-error">{error}</p>}
        {isResident
          ? residentTab === "education"
            ? <Education embedded />
            : <ResidentWorkspace screeningDraft={getScreeningDraft(user.id)} onScreeningSent={clearScreeningDraft} active={residentTab} workspace={workspace} submitAction={submitAction} refreshWorkspace={refreshWorkspace} navigate={(tab) => router.push(tabPath(tab))} />
          : <StaffWorkspace active={staffTab} workspace={workspace} submitAction={submitAction} navigationGuard={staffNavigationGuard} navigate={(tab) => router.push(tabPath(tab))} />}
      </main>
    </div>
  );
}
