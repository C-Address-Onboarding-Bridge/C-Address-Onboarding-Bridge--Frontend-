import { RouteLoading } from "@/components/route-boundary";

export default function DashboardLoading() {
  return <RouteLoading routeName="dashboard" blocks={4} split={false} />;
}
