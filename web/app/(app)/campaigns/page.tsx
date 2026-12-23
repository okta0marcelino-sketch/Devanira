import { Suspense } from "react";
import { Campaigns } from "@/components/campaigns";

export const metadata = { title: "Campaigns" };
export default function Page() {
  return <Suspense><Campaigns /></Suspense>;
}
