import { RouteLoading } from "@/components/route-boundary";

export default function SchedulesLoading() {
  return <RouteLoading routeName="schedules" blocks={3} split={false} />;
}
