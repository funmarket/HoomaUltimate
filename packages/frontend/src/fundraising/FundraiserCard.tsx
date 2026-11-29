import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { FundraiserCampaign } from "@hooma/contracts/fundraising";
import { currencyMinorUnitExponent } from "@hooma/contracts/money";
import { createFundraisingApi } from "./api.js";
import type { HoomaTransport } from "../http.js";

const categoryLabel: Record<FundraiserCampaign["category"], string> = {
  EQUIPMENT_GEAR: "Equipment & gear",
  INFRASTRUCTURE: "Infrastructure",
  EVENTS: "Events",
  TRAVEL: "Travel",
  OTHER: "Other",
};

function money(amountMinor: number, currency: FundraiserCampaign["currency"]) {
  return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(
    amountMinor / 10 ** currencyMinorUnitExponent[currency],
  );
}

export function FundraiserCard({
  campaign,
  transport,
  member,
}: {
  readonly campaign: FundraiserCampaign;
  readonly transport: HoomaTransport;
  readonly member: boolean;
}) {
  const [coverUrl, setCoverUrl] = useState("");
  useEffect(() => {
    let active = true;
    if (!campaign.cover) {
      setCoverUrl("");
      return () => {
        active = false;
      };
    }
    void createFundraisingApi(transport)
      .coverDelivery(campaign.id, member)
      .then((delivery) => {
        if (active) setCoverUrl(delivery.contentUrl);
      })
      .catch(() => {
        if (active) setCoverUrl("");
      });
    return () => {
      active = false;
    };
  }, [campaign.cover?.id, campaign.id, member, transport]);

  const progress = Math.min(
    100,
    Math.round((campaign.raisedAmountMinor / campaign.goalAmountMinor) * 100),
  );
  return (
    <article className="panel fundraiser-card">
      {coverUrl ? <img className="fundraiser-card__cover" src={coverUrl} alt="" /> : null}
      <div className="fundraiser-card__meta">
        <span className="fundraiser-chip">{categoryLabel[campaign.category]}</span>
        <span className={`fundraiser-status fundraiser-status--${campaign.status.toLowerCase()}`}>
          {campaign.status.toLowerCase()}
        </span>
      </div>
      <h2>
        <Link to={`/requests/fundme/${encodeURIComponent(campaign.id)}`}>{campaign.title}</Link>
      </h2>
      <p>{campaign.summary}</p>
      {campaign.publisherLabel ? (
        <p className="fundraiser-card__publisher">For {campaign.publisherLabel}</p>
      ) : null}
      <div
        className="fundraiser-progress"
        role="progressbar"
        aria-label={`Campaign progress: ${progress}%`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress}
      >
        <span style={{ width: `${progress}%` }} />
      </div>
      <div className="fundraiser-card__totals">
        <strong>{money(campaign.raisedAmountMinor, campaign.currency)}</strong>
        <span>of {money(campaign.goalAmountMinor, campaign.currency)}</span>
        <span>{campaign.supporterCount} supporters</span>
      </div>
      <Link
        className="fundraiser-card__open"
        to={`/requests/fundme/${encodeURIComponent(campaign.id)}`}
      >
        View campaign
      </Link>
    </article>
  );
}
