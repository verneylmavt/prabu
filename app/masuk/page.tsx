import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Access } from "@/components/access";
import { AccountRecovery } from "@/components/account-recovery";
import { PublicHeader } from "@/components/site";
import { InAppGuideProvider } from "@/components/in-app-guide";
import { GuideContent } from "@/app/panduan/guide-content";
import { accessHref, isResidentService } from "@/lib/access-route";
import type { Role } from "@/lib/server/contracts";
import { demoEnabled } from "@/lib/server/database";
import { recoveryEnabled } from "@/lib/server/recovery";

type AccessPageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

function accessOptions(params: Awaited<AccessPageProps["searchParams"]>) {
  const single = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? null;
  const destination = single(params.tujuan);
  const requestedMode = single(params.mode);
  const service = isResidentService(destination);
  const mode = requestedMode === "login" || requestedMode === "daftar" || requestedMode === "lupa"
    || (requestedMode === "pilih" && service) ? requestedMode : service ? "login" : null;
  const reset = single(params.reset) === "1";
  const recovering = reset || mode === "lupa";
  const guest = destination === "screening" && mode === null;
  const title = reset ? "Atur ulang kata sandi" : mode === "lupa" ? "Lupa kata sandi"
    : guest ? "Skrining mandiri" : mode === "daftar" ? "Daftar akun warga" : "Masuk";
  const draft = destination === "screening" && !guest ? single(params.draft) : null;
  const selected = single(params.role);
  const role: Role = mode === "login" && destination !== "screening" && (selected === "kader" || selected === "staff") ? selected : "resident";
  return { title, destination, mode, role, draft, guest, reset, recovering };
}

export async function generateMetadata({ searchParams }: AccessPageProps): Promise<Metadata> {
  const { title, recovering } = accessOptions(await searchParams);
  return recovering ? { title, referrer: "no-referrer", robots: { index: false, follow: false } } : { title };
}

export default async function AccessPage({ searchParams }: AccessPageProps) {
  const { destination, mode, role, draft, guest, reset, recovering } = accessOptions(await searchParams);
  const canRecover = recoveryEnabled();
  const signInHref = accessHref("login", destination, draft);
  if (recovering && !canRecover) notFound();
  return (
    <InAppGuideProvider content={<GuideContent panel />}>
      <PublicHeader inAppGuide current={guest ? "screening" : mode === "daftar" ? undefined : "login"} showSignIn={mode === "daftar"} signInHref={signInHref} />
      <main className="site-width access-main">
        {recovering
          ? <AccountRecovery key={reset ? "reset" : "request"} reset={reset} signInHref={signInHref} requestHref={accessHref("lupa", destination, draft)} />
          : <Access key={JSON.stringify([destination, mode, role, draft])} destination={destination} mode={mode} role={role} draft={draft} canRecover={canRecover} demoAvailable={demoEnabled} />}
      </main>
    </InAppGuideProvider>
  );
}
