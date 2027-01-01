import { SetBrowser } from "@/components/admin/card-browser/set-browser";

export const dynamic = "force-dynamic";

export default function AdminSetsPage() {
  return <SetBrowser cardsRoute="/admin/cards" />;
}
