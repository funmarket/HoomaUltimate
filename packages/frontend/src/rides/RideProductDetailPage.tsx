import { useSearchParams } from "react-router-dom";
import { RideOfferDetailPage } from "./RideOfferDetailPage";
import { RideRequestDetailPage } from "./RideRequestDetailPage";
import type { RideActivitySide } from "./ride-activity-data";

export function RideProductDetailPage({ side, id }: { side: RideActivitySide; id: string }) {
  const [search] = useSearchParams();
  const communityId = search.get("community");
  return side === "offers" ? (
    <RideOfferDetailPage key={id} offerId={id} version="v2" />
  ) : (
    <RideRequestDetailPage
      key={JSON.stringify([id, communityId])}
      requestId={id}
      version="v2"
      productCommunityId={communityId}
    />
  );
}
