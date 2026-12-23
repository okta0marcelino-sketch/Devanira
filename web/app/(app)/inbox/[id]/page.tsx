import { Conversation } from "@/components/inbox";

export const metadata = { title: "Conversation" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <Conversation id={(await params).id} />;
}
