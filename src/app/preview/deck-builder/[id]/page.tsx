import { redirect } from "next/navigation";
import { auth } from "@/auth";

/** Temporary address for editing a deck in the new builder; see ../new. */
export default async function EditDeckPreviewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) {
    const { id } = await params;
    redirect(`/login?callbackUrl=/preview/deck-builder/${id}`);
  }
  return null;
}
