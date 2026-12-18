import { RouteLoading } from "@/components/route-boundary";

export default function TransactionsLoading() {
  return <RouteLoading routeName="transactions" blocks={5} split={false} />;
}
