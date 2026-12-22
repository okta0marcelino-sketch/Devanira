import { Monitor, Smartphone } from "lucide-react";
export const DeviceIcon = ({ app }: { app: boolean }) =>
  app ? <Smartphone aria-hidden /> : <Monitor aria-hidden />;
