import { AdminCardBrowser } from "@/components/admin/card-browser/admin-card-browser";
import { CardBrowserShell } from "@/components/admin/card-browser/card-browser-shell";
import {
  getCardBrowserData,
  type CardBrowserSearchParams,
} from "@/lib/cards/browser";

export const dynamic = "force-dynamic";

export default async function AdminCardsPage({
  searchParams,
}: {
  searchParams: Promise<CardBrowserSearchParams>;
}) {
  const browserData = await getCardBrowserData(await searchParams);

  return (
    <CardBrowserShell>
      <AdminCardBrowser {...browserData} />
    </CardBrowserShell>
  );
}
