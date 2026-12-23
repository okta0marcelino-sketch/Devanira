import { Unsubscribe } from "@/components/account";

export const metadata = { title: "Stop emails" };
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  return <Unsubscribe token={(await params).token} />;
}
