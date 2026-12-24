import { HoomaBackIcon } from "@hooma/ui/shell";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import type {
  FundraiserCampaign,
  FundraiserContribution,
  FundraiserDetail,
  FundraiserUpdate,
} from "@hooma/contracts/fundraising";
import { currencyMinorUnitExponent } from "@hooma/contracts/money";
import { useHoomaFrontend } from "../context.js";
import { PageBanner } from "../page-banner/PageBanner.js";
import { HelpTabs } from "../requests/HelpTabs.js";
import { createFundraisingApi } from "./api.js";

function money(amountMinor: number, currency: FundraiserCampaign["currency"]) {
  return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(
    amountMinor / 10 ** currencyMinorUnitExponent[currency],
  );
}

function minorAmount(value: string, currency: FundraiserCampaign["currency"]) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return 0;
  return Math.round(parsed * 10 ** currencyMinorUnitExponent[currency]);
}

export function FundraiserDetailPage() {
  const { fundraiserId = "" } = useParams();
  const { api, transport, protectedError } = useHoomaFrontend();
  const fundraising = useMemo(() => createFundraisingApi(transport), [transport]);
  const [member, setMember] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [detail, setDetail] = useState<FundraiserDetail | null>(null);
  const [myContributions, setMyContributions] = useState<FundraiserContribution[]>([]);
  const [managedContributions, setManagedContributions] = useState<FundraiserContribution[]>([]);
  const [coverUrl, setCoverUrl] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const contributionAttempt = useRef<{ fingerprint: string; key: string } | null>(null);
  const [method, setMethod] = useState<"CASH" | "CRYPTO">("CASH");
  const [amount, setAmount] = useState("");
  const [visibility, setVisibility] = useState<"PUBLIC" | "ANONYMOUS">("ANONYMOUS");
  const [cryptoReference, setCryptoReference] = useState("");
  const [updateTitle, setUpdateTitle] = useState("");
  const [updateBody, setUpdateBody] = useState("");
  const [coverFile, setCoverFile] = useState<File | null>(null);

  useEffect(() => {
    let active = true;
    void api.identity
      .meOptional()
      .then((me) => {
        if (active) setMember(Boolean(me));
      })
      .catch(() => {
        if (active) setMember(false);
      })
      .finally(() => {
        if (active) setAuthReady(true);
      });
    return () => {
      active = false;
    };
  }, [api.identity]);

  useEffect(() => {
    if (!authReady || !fundraiserId) return;
    let active = true;
    setLoading(true);
    setError("");
    void fundraising
      .detail(fundraiserId, member)
      .then(async (loaded) => {
        if (!active) return;
        setDetail(loaded);
        if (member) {
          const own = await fundraising.myContributions(fundraiserId).catch(() => ({ items: [] }));
          if (active) setMyContributions(own.items);
          if (loaded.campaign.viewerCanManage) {
            const manager = await fundraising.managerContributions(fundraiserId);
            if (active) setManagedContributions(manager.items);
          } else if (active) {
            setManagedContributions([]);
          }
        }
        if (loaded.campaign.cover) {
          const delivery = await fundraising.coverDelivery(fundraiserId, member).catch(() => null);
          if (active) setCoverUrl(delivery?.contentUrl ?? "");
        } else if (active) {
          setCoverUrl("");
        }
      })
      .catch((reason) => {
        if (active) setError(protectedError(reason, "Unable to load this FundMe campaign"));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [authReady, fundraiserId, fundraising, member, protectedError]);

  async function reload() {
    const loaded = await fundraising.detail(fundraiserId, member);
    setDetail(loaded);
    if (member) {
      const own = await fundraising.myContributions(fundraiserId);
      setMyContributions(own.items);
      if (loaded.campaign.viewerCanManage) {
        const manager = await fundraising.managerContributions(fundraiserId);
        setManagedContributions(manager.items);
      } else setManagedContributions([]);
    }
    if (loaded.campaign.cover) {
      const delivery = await fundraising.coverDelivery(fundraiserId, member);
      setCoverUrl(delivery.contentUrl);
    } else setCoverUrl("");
  }

  async function contribute(event: FormEvent) {
    event.preventDefault();
    if (!detail || !member) {
      setError("Sign in to coordinate a contribution.");
      return;
    }
    const amountMinor = minorAmount(amount, detail.campaign.currency);
    if (!amountMinor) {
      setError("Enter a valid contribution amount.");
      return;
    }
    setBusy(true);
    setError("");
    const input = {
      method,
      amountMinor,
      visibility,
      cryptoReference: method === "CRYPTO" ? cryptoReference.trim() || null : null,
    };
    // One key per unchanged intent: a retry after a lost or failed response must replay the same
    // request, not record a second contribution. A changed intent gets a new key.
    const fingerprint = JSON.stringify(input);
    if (contributionAttempt.current?.fingerprint !== fingerprint)
      contributionAttempt.current = { fingerprint, key: crypto.randomUUID() };
    try {
      await fundraising.contribute(fundraiserId, {
        ...input,
        idempotencyKey: contributionAttempt.current.key,
      });
    } catch (reason) {
      setError(protectedError(reason, "Unable to record your contribution intent"));
      setBusy(false);
      return;
    }
    // Recorded: the next contribution is a new intent.
    contributionAttempt.current = null;
    setAmount("");
    setCryptoReference("");
    try {
      await reload();
    } catch {
      setError(
        "Your contribution intent was recorded, but this page could not refresh. Reload to see it.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function publishUpdate(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await fundraising.createUpdate(fundraiserId, { title: updateTitle, body: updateBody });
      setUpdateTitle("");
      setUpdateBody("");
      await reload();
    } catch (reason) {
      setError(protectedError(reason, "Unable to publish campaign update"));
    } finally {
      setBusy(false);
    }
  }

  async function updateStatus(status: FundraiserCampaign["status"]) {
    setBusy(true);
    setError("");
    try {
      await fundraising.changeStatus(fundraiserId, status);
      await reload();
    } catch (reason) {
      setError(protectedError(reason, "Unable to update campaign status"));
    } finally {
      setBusy(false);
    }
  }

  async function changeContributionStatus(
    event: FormEvent<HTMLFormElement>,
    contribution: FundraiserContribution,
  ) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const reason = values.get("reason");
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const action = submitter instanceof HTMLButtonElement ? submitter.value : null;
    if (typeof reason !== "string" || (action !== "confirm" && action !== "void")) return;
    setBusy(true);
    setError("");
    try {
      if (action === "confirm") {
        await fundraising.confirmContribution(fundraiserId, contribution.id, reason);
      } else {
        await fundraising.voidContribution(fundraiserId, contribution.id, reason);
      }
      await reload();
    } catch (failure) {
      setError(protectedError(failure, "Unable to update contribution"));
    } finally {
      setBusy(false);
    }
  }

  async function updateCover() {
    if (!coverFile) return;
    setBusy(true);
    setError("");
    try {
      await fundraising.uploadCover(fundraiserId, coverFile, coverFile.type);
      setCoverFile(null);
      await reload();
    } catch (reason) {
      setError(protectedError(reason, "Unable to update the campaign cover"));
    } finally {
      setBusy(false);
    }
  }

  async function removeCover() {
    setBusy(true);
    setError("");
    try {
      await fundraising.removeCover(fundraiserId);
      await reload();
    } catch (reason) {
      setError(protectedError(reason, "Unable to remove campaign cover"));
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <section className="page requests-page fundraising-page">
        <div className="hooma-lane--content">
          <p role="status">Loading FundMe campaign…</p>
        </div>
      </section>
    );
  }
  if (!detail) {
    return (
      <section className="page requests-page fundraising-page">
        <div className="hooma-lane--nav">
          <HelpTabs tab="fundme" />
        </div>
        {error ? (
          <div className="hooma-lane--content">
            <p className="request-error" role="alert">
              {error}
            </p>
          </div>
        ) : null}
        <div className="hooma-lane--content">
          <Link to="/requests/fundme">Back to FundMe campaigns</Link>
        </div>
      </section>
    );
  }
  const { campaign, supporters, updates } = detail;
  const progress = Math.min(
    100,
    Math.round((campaign.raisedAmountMinor / campaign.goalAmountMinor) * 100),
  );
  const canContribute =
    campaign.status === "ACTIVE" &&
    (!campaign.deadline || new Date(campaign.deadline) > new Date());

  return (
    <section className="page requests-page fundraising-page fundraiser-detail-page">
      <PageBanner placementId="REQUESTS_TOP" className="page-banner--requests" />
      <div className="hooma-lane--nav">
        <HelpTabs tab="fundme" />
      </div>
      <div className="hooma-lane--content">
        <Link className="hooma-back-link" to="/requests/fundme">
          <HoomaBackIcon />
          FundMe campaigns
        </Link>
      </div>
      {error ? (
        <div className="hooma-lane--content">
          <p className="request-error" role="alert">
            {error}
          </p>
        </div>
      ) : null}
      <div className="hooma-lane--content">
        <article className="panel fundraiser-detail">
          {coverUrl ? (
            <img className="fundraiser-detail__cover" src={coverUrl} alt="Campaign cover" />
          ) : null}
          <div className="fundraiser-detail__meta">
            <span className="fundraiser-chip">
              {campaign.category.replaceAll("_", " ").toLowerCase()}
            </span>
            <span
              className={`fundraiser-status fundraiser-status--${campaign.status.toLowerCase()}`}
            >
              {campaign.status.toLowerCase()}
            </span>
            {campaign.audienceLabel ? (
              <span className="fundraiser-audience">{campaign.audienceLabel}</span>
            ) : null}
          </div>
          <h1>{campaign.title}</h1>
          <p className="fundraiser-detail__summary">{campaign.summary}</p>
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
          <div className="fundraiser-detail__totals">
            <strong>{money(campaign.raisedAmountMinor, campaign.currency)}</strong>
            <span>raised of {money(campaign.goalAmountMinor, campaign.currency)}</span>
            <span>{campaign.supporterCount} confirmed supporters</span>
          </div>
          <p className="fundraiser-detail__organizer">
            Organized by{" "}
            {campaign.publisherLabel ?? campaign.organizer?.displayName ?? "HOOMA member"}
            {campaign.deadline
              ? ` · Deadline ${new Date(campaign.deadline).toLocaleDateString()}`
              : ""}
          </p>
          <p className="fundraiser-detail__description">{campaign.description}</p>
          {campaign.cryptoDestination ? (
            <section className="fundraiser-crypto panel">
              <h2>Crypto destination</h2>
              <dl>
                <div>
                  <dt>Network</dt>
                  <dd>{campaign.cryptoDestination.network}</dd>
                </div>
                <div>
                  <dt>Token</dt>
                  <dd>{campaign.cryptoDestination.tokenCode}</dd>
                </div>
                <div>
                  <dt>Public address</dt>
                  <dd className="fundraiser-crypto__address">
                    {campaign.cryptoDestination.address}
                  </dd>
                </div>
                {campaign.cryptoDestination.memo ? (
                  <div>
                    <dt>Memo / tag</dt>
                    <dd>{campaign.cryptoDestination.memo}</dd>
                  </div>
                ) : null}
              </dl>
              <p className="muted">
                Verify the network and address with the organizer. Never send wallet secrets.
              </p>
            </section>
          ) : null}
        </article>
      </div>

      {canContribute && member ? (
        <div className="hooma-lane--content">
          <form
            className="panel request-form fundraising-contribution-form"
            onSubmit={(event) => void contribute(event)}
          >
            <h2>Coordinate a contribution</h2>
            <p className="muted">
              This records your contribution intent. The organizer confirms Cash received or Crypto
              verified before it counts toward progress. HOOMA does not process or hold funds.
            </p>
            <div className="fundraising-form__grid">
              <label className="request-field">
                Method
                <select
                  value={method}
                  onChange={(event) => setMethod(event.target.value as "CASH" | "CRYPTO")}
                >
                  <option value="CASH">Cash</option>
                  {campaign.cryptoDestination ? <option value="CRYPTO">Crypto</option> : null}
                </select>
              </label>
              <label className="request-field">
                Amount ({campaign.currency})
                <input
                  type="number"
                  min={1 / 10 ** currencyMinorUnitExponent[detail.campaign.currency]}
                  step={1 / 10 ** currencyMinorUnitExponent[detail.campaign.currency]}
                  inputMode="decimal"
                  required
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                />
              </label>
              <label className="request-field">
                Supporter display
                <select
                  value={visibility}
                  onChange={(event) => setVisibility(event.target.value as "PUBLIC" | "ANONYMOUS")}
                >
                  <option value="ANONYMOUS">Anonymous</option>
                  <option value="PUBLIC">Show my name</option>
                </select>
              </label>
              {method === "CRYPTO" ? (
                <label className="request-field">
                  Transaction reference (optional)
                  <input
                    maxLength={180}
                    value={cryptoReference}
                    onChange={(event) => setCryptoReference(event.target.value)}
                    placeholder="Public transaction hash"
                  />
                </label>
              ) : null}
            </div>
            <button
              className="help-action hooma-outline-control hooma-action hooma-outline-control--primary"
              disabled={busy}
              type="submit"
            >
              {busy ? "Saving…" : "Record contribution intent"}
            </button>
          </form>
        </div>
      ) : null}
      {!member && canContribute ? (
        <div className="hooma-lane--content">
          <p className="muted">Sign in to coordinate a contribution.</p>
        </div>
      ) : null}

      {myContributions.length ? (
        <div className="hooma-lane--content">
          <div className="panel fundraiser-my-contributions">
            <h2>Your contribution intents</h2>
            {myContributions.map((item) => (
              <p key={item.id}>
                <strong>{money(item.amountMinor, item.currency)}</strong> · {item.method} ·{" "}
                {item.status.toLowerCase()}
              </p>
            ))}
          </div>
        </div>
      ) : null}

      {campaign.viewerCanManage ? (
        <div className="hooma-lane--content">
          <section className="fundraiser-manager">
            <div className="panel">
              <h2>Campaign management</h2>
              <div className="fundraiser-manager__actions">
                {campaign.status === "ACTIVE" ? (
                  <button
                    className="help-action hooma-outline-control hooma-action"
                    disabled={busy}
                    onClick={() => void updateStatus("PAUSED")}
                  >
                    Pause campaign
                  </button>
                ) : null}
                {campaign.status === "PAUSED" ? (
                  <button
                    className="help-action hooma-outline-control hooma-action"
                    disabled={busy}
                    onClick={() => void updateStatus("ACTIVE")}
                  >
                    Resume campaign
                  </button>
                ) : null}
                {campaign.status === "ACTIVE" || campaign.status === "PAUSED" ? (
                  <button
                    className="help-action hooma-outline-control hooma-action"
                    disabled={busy}
                    onClick={() => void updateStatus("COMPLETED")}
                  >
                    Mark completed
                  </button>
                ) : null}
                {campaign.status === "ACTIVE" || campaign.status === "PAUSED" ? (
                  <button
                    className="help-action hooma-outline-control hooma-action hooma-outline-control--danger"
                    disabled={busy}
                    onClick={() => void updateStatus("CANCELLED")}
                  >
                    Cancel campaign
                  </button>
                ) : null}
              </div>
              <div className="fundraiser-cover-manager">
                <label className="request-field">
                  Replace campaign cover
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(event) => setCoverFile(event.target.files?.[0] ?? null)}
                  />
                </label>
                <button
                  className="help-action hooma-outline-control hooma-action"
                  disabled={busy || !coverFile}
                  onClick={() => void updateCover()}
                >
                  Upload cover
                </button>
                {campaign.cover ? (
                  <button
                    className="help-action hooma-outline-control hooma-action"
                    disabled={busy}
                    onClick={() => void removeCover()}
                  >
                    Remove cover
                  </button>
                ) : null}
              </div>
            </div>
            <div className="panel">
              <h2>Contribution review</h2>
              {!managedContributions.length ? (
                <p className="muted">No contribution intents yet.</p>
              ) : null}
              <div className="fundraiser-contribution-list">
                {managedContributions.map((item) => (
                  <ContributionReview
                    key={item.id}
                    contribution={item}
                    busy={busy}
                    onSubmit={changeContributionStatus}
                  />
                ))}
              </div>
            </div>
            <form
              className="panel request-form fundraiser-update-form"
              onSubmit={(event) => void publishUpdate(event)}
            >
              <h2>Publish campaign update</h2>
              <label className="request-field">
                Update title
                <input
                  minLength={3}
                  maxLength={120}
                  required
                  value={updateTitle}
                  onChange={(event) => setUpdateTitle(event.target.value)}
                />
              </label>
              <label className="request-field">
                Update
                <textarea
                  minLength={10}
                  maxLength={3000}
                  required
                  value={updateBody}
                  onChange={(event) => setUpdateBody(event.target.value)}
                />
              </label>
              <button
                className="help-action hooma-outline-control hooma-action hooma-outline-control--primary"
                type="submit"
                disabled={busy}
              >
                Publish update
              </button>
            </form>
          </section>
        </div>
      ) : null}

      {updates.length ? (
        <div className="hooma-lane--content">
          <section className="fundraiser-updates">
            <h2>Campaign updates</h2>
            {updates.map((update) => (
              <UpdateCard key={update.id} update={update} />
            ))}
          </section>
        </div>
      ) : null}
      {supporters.length ? (
        <div className="hooma-lane--content">
          <section className="fundraiser-supporters">
            <h2>Confirmed supporters</h2>
            <div className="fundraiser-supporter-list">
              {supporters.map((supporter, index) => (
                <article
                  className="panel fundraiser-supporter"
                  key={`${supporter.confirmedAt}-${index}`}
                >
                  <strong>{supporter.displayName}</strong>
                  <span>
                    {money(supporter.amountMinor, supporter.currency)} · {supporter.method}
                  </span>
                </article>
              ))}
            </div>
          </section>
        </div>
      ) : null}
    </section>
  );
}

function ContributionReview({
  contribution,
  busy,
  onSubmit,
}: {
  readonly contribution: FundraiserContribution;
  readonly busy: boolean;
  readonly onSubmit: (
    event: FormEvent<HTMLFormElement>,
    contribution: FundraiserContribution,
  ) => void;
}) {
  return (
    <article className="fundraiser-contribution-review">
      <div className="fundraiser-contribution-review__summary">
        <strong>{money(contribution.amountMinor, contribution.currency)}</strong>
        <span>
          {contribution.method} · {contribution.status.toLowerCase()}
        </span>
        {contribution.supporter ? (
          <span>Supporter: {contribution.supporter.displayName}</span>
        ) : (
          <span>Anonymous supporter</span>
        )}
      </div>
      {contribution.cryptoReference ? (
        <p>
          Crypto reference: <code>{contribution.cryptoReference}</code>
        </p>
      ) : null}
      {contribution.status !== "VOIDED" ? (
        <form
          className="fundraiser-contribution-review__actions"
          onSubmit={(event) => void onSubmit(event, contribution)}
        >
          <label className="request-field">
            Confirmation or void reason
            <input
              name="reason"
              minLength={3}
              maxLength={500}
              required
              placeholder="What did you verify?"
            />
          </label>
          {contribution.status === "PENDING" ? (
            <button
              className="help-action hooma-outline-control hooma-action hooma-outline-control--primary"
              name="action"
              value="confirm"
              disabled={busy}
            >
              Confirm received
            </button>
          ) : null}
          <button
            className="help-action hooma-outline-control hooma-action"
            name="action"
            value="void"
            disabled={busy}
          >
            Void contribution
          </button>
        </form>
      ) : null}
      {contribution.events?.length ? (
        <ol className="fundraiser-audit-list">
          {contribution.events.map((event) => (
            <li key={event.id}>
              <span>{event.eventType}</span> · {event.fromStatus ?? "new"} → {event.toStatus} ·{" "}
              {new Date(event.createdAt).toLocaleString()}
              {event.reason ? ` · ${event.reason}` : ""}
            </li>
          ))}
        </ol>
      ) : null}
    </article>
  );
}

function UpdateCard({ update }: { readonly update: FundraiserUpdate }) {
  return (
    <article className="panel fundraiser-update-card">
      <p className="fundraiser-update-card__meta">
        {update.author?.displayName ?? "Campaign organizer"} ·{" "}
        {new Date(update.createdAt).toLocaleDateString()}
      </p>
      <h3>{update.title}</h3>
      <p>{update.body}</p>
    </article>
  );
}
