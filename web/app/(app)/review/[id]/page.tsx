import { Review } from "@/components/campaigns";

export const metadata = { title: "Review" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <Review id={(await params).id} />;
}
