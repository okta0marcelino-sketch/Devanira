import { AgentPage } from "@/components/agents";

export const metadata = { title: "Agent" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <AgentPage id={(await params).id} />;
}
