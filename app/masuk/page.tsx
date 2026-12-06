import type { Metadata } from "next";
import { Access } from "@/components/access";
import { PublicHeader } from "@/components/site";

type AccessPageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

function accessOptions(params: Awaited<AccessPageProps["searchParams"]>) {
  const single = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? null;
  const destination = single(params.tujuan);
  const mode = single(params.mode);
  const guest = destination === "screening" && mode !== "login" && mode !== "daftar";
  const title = guest ? "Skrining mandiri" : mode === "daftar" ? "Daftar akun warga" : "Masuk";
  const draft = destination === "screening" && !guest ? single(params.draft) : null;
  return { title, destination, mode, draft, guest };
}

export async function generateMetadata({ searchParams }: AccessPageProps): Promise<Metadata> {
  return { title: accessOptions(await searchParams).title };
}

export default async function AccessPage({ searchParams }: AccessPageProps) {
  const { destination, mode, draft, guest } = accessOptions(await searchParams);
  return (
    <>
      <PublicHeader current={guest ? "screening" : mode === "daftar" ? undefined : "login"} />
      <main className="site-width access-main">
        <Access key={JSON.stringify([destination, mode, draft])} destination={destination} mode={mode} draft={draft} />
      </main>
    </>
  );
}
