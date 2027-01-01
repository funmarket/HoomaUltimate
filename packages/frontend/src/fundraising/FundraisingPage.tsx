import { useHoomaTranslation } from "@hooma/ui/i18n";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import type {
  FundraiserCampaign,
  FundraiserCategory,
  FundraiserCreateInput,
} from "@hooma/contracts/fundraising";
import { currencyMinorUnitExponent } from "@hooma/contracts/money";
import type { MeResponse } from "@hooma/contracts";
import { useHoomaFrontend } from "../context.js";
import { PageBanner } from "../page-banner/PageBanner.js";
import { FundMeIcon, PlusIcon } from "../help/HelpIcons.js";
import { HelpTabs } from "../requests/HelpTabs.js";
import { createFundraisingApi } from "./api.js";
import { FundraiserCard } from "./FundraiserCard.js";

const categories: { value: FundraiserCategory; label: string }[] = [
  { value: "EQUIPMENT_GEAR", label: "Equipment & gear" },
  { value: "INFRASTRUCTURE", label: "Infrastructure" },
  { value: "EVENTS", label: "Events" },
  { value: "TRAVEL", label: "Travel" },
  { value: "OTHER", label: "Other" },
];

function minorAmount(value: string, currency: FundraiserCampaign["currency"]) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return 0;
  return Math.round(parsed * 10 ** currencyMinorUnitExponent[currency]);
}

function dateTime(value: string) {
  return value ? new Date(value).toISOString() : null;
}

export function FundraisingPage() {
  const { api, transport, protectedError } = useHoomaFrontend();
  const { t } = useHoomaTranslation();
  const fundraising = useMemo(() => createFundraisingApi(transport), [transport]);
  const navigate = useNavigate();
  const [member, setMember] = useState<MeResponse | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [campaigns, setCampaigns] = useState<FundraiserCampaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [filterCategory, setFilterCategory] = useState<FundraiserCategory | "">("");
  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<FundraiserCategory>("EQUIPMENT_GEAR");
  const [goal, setGoal] = useState("");
  const [currency, setCurrency] = useState<FundraiserCampaign["currency"]>("TND");
  const [deadline, setDeadline] = useState("");
  const [publisherChoice, setPublisherChoice] = useState("personal");
  const [audienceChoice, setAudienceChoice] = useState("PUBLIC");
  const [network, setNetwork] = useState("");
  const [tokenCode, setTokenCode] = useState("");
  const [address, setAddress] = useState("");
  const [memo, setMemo] = useState("");
  const [coverFile, setCoverFile] = useState<File | null>(null);

  useEffect(() => {
    let active = true;
    void api.identity
      .meOptional()
      .then((me) => {
        if (active) setMember(me ?? null);
      })
      .catch(() => {
        if (active) setMember(null);
      })
      .finally(() => {
        if (active) setAuthReady(true);
      });
    return () => {
      active = false;
    };
  }, [api.identity]);

  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 250);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    if (!authReady) return;
    let active = true;
    setLoading(true);
    setError("");
    const filters = {
      ...(query ? { q: query } : {}),
      ...(filterCategory ? { category: filterCategory } : {}),
    };
    void (member ? fundraising.memberList(filters) : fundraising.publicList(filters))
      .then((page) => {
        if (active) setCampaigns(page.items);
      })
      .catch((reason) => {
        if (active) setError(protectedError(reason, "Unable to load FundMe campaigns"));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [authReady, filterCategory, fundraising, member, protectedError, query]);

  async function createCampaign(event: FormEvent) {
    event.preventDefault();
    if (!member) {
      setError("Sign in to start a FundMe campaign.");
      return;
    }
    const goalAmountMinor = minorAmount(goal, currency);
    if (!goalAmountMinor) {
      setError("Enter a valid campaign goal.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const [publisherType, publisherId] = publisherChoice.split(":");
      const publisher: FundraiserCreateInput["publisher"] =
        publisherType === "community" && publisherId
          ? { publisherCommunityId: publisherId }
          : publisherType === "team" && publisherId
            ? { publisherTeamId: publisherId }
            : publisherType === "athletes" && publisherId
              ? { publisherAthletesCommunityId: publisherId }
              : {};
      const [audienceType, audienceId] = audienceChoice.split(":");
      const audience: FundraiserCreateInput["audience"] =
        audienceType === "HOOMA_COMMUNITY" && audienceId
          ? { scope: "HOOMA_COMMUNITY", communityId: audienceId }
          : audienceType === "ATHLETES_COMMUNITY" && audienceId
            ? { scope: "ATHLETES_COMMUNITY", athletesCommunityId: audienceId }
            : { scope: "PUBLIC" };
      const cryptoDestination = address.trim()
        ? {
            network: network.trim(),
            tokenCode: tokenCode.trim(),
            address: address.trim(),
            memo: memo.trim() || null,
          }
        : null;
      const created = await fundraising.create({
        publisher,
        audience,
        category,
        title,
        summary,
        description,
        goalAmountMinor,
        currency,
        deadline: deadline ? dateTime(deadline) : null,
        cryptoDestination,
      });
      if (coverFile) {
        try {
          await fundraising.uploadCover(created.id, coverFile, coverFile.type);
        } catch (reason) {
          setError(
            protectedError(
              reason,
              "Campaign was created, but the cover image could not be uploaded",
            ),
          );
          navigate(`/requests/fundme/${encodeURIComponent(created.id)}`);
          return;
        }
      }
      navigate(`/requests/fundme/${encodeURIComponent(created.id)}`);
    } catch (reason) {
      setError(protectedError(reason, "Unable to create FundMe campaign"));
    } finally {
      setBusy(false);
    }
  }

  const eligibleTeams =
    member?.teams.filter((team) => team.responsibilities.includes("COACH")) ?? [];
  const eligibleCommunities =
    member?.communities.filter((item) => item.role === "FOUNDER" || item.role === "COACH") ?? [];
  const eligibleAthletes =
    member?.athletesCommunities.filter(
      (item) => item.role === "FOUNDER" || item.role === "MODERATOR",
    ) ?? [];

  return (
    <section className="page requests-page fundraising-page">
      <PageBanner placementId="REQUESTS_TOP" className="page-banner--requests" />
      <div className="hooma-lane--nav">
        <HelpTabs tab="fundme" />
      </div>
      <div className="hooma-lane--content fundraising-page__intro">
        <div className="fundraising-page__heading">
          <FundMeIcon />
          <div>
            <span className="eyebrow">FUNDME · COMMUNITY CAMPAIGNS</span>
            <h1>Bring a project within reach.</h1>
            <p className="muted">
              Find campaigns and coordinate support directly with their organizers.
            </p>
          </div>
        </div>
        {member ? (
          <button
            className="help-action hooma-outline-control hooma-action hooma-outline-control--primary"
            onClick={() => setShowForm((open) => !open)}
          >
            <PlusIcon />
            <span>{showForm ? "Close form" : "Start a campaign"}</span>
          </button>
        ) : null}
      </div>
      {error ? (
        <div className="hooma-lane--content">
          <p className="request-error" role="alert">
            {error}
          </p>
        </div>
      ) : null}
      {showForm && member ? (
        <div className="hooma-lane--content">
          <form
            className="panel request-form fundraising-form"
            onSubmit={(event) => void createCampaign(event)}
          >
            <h2>Start a FundMe campaign</h2>
            <p className="muted fundraising-form__note">
              FundMe coordinates manual Cash and Crypto contributions. HOOMA does not process or
              hold funds; organizers confirm contributions before they count toward the goal.
            </p>
            <div className="fundraising-form__grid">
              <label className="request-field request-field--full">
                Campaign title
                <input
                  minLength={3}
                  maxLength={120}
                  required
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                />
              </label>
              <label className="request-field request-field--full">
                Short summary
                <input
                  minLength={10}
                  maxLength={240}
                  required
                  value={summary}
                  onChange={(event) => setSummary(event.target.value)}
                />
              </label>
              <label className="request-field">
                Category
                <select
                  value={category}
                  onChange={(event) => setCategory(event.target.value as FundraiserCategory)}
                >
                  {categories.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="request-field">
                Goal amount
                <input
                  type="number"
                  min={1 / 10 ** currencyMinorUnitExponent[currency]}
                  step={1 / 10 ** currencyMinorUnitExponent[currency]}
                  required
                  inputMode="decimal"
                  value={goal}
                  onChange={(event) => setGoal(event.target.value)}
                />
              </label>
              <label className="request-field">
                Goal currency
                <select
                  value={currency}
                  onChange={(event) =>
                    setCurrency(event.target.value as FundraiserCampaign["currency"])
                  }
                >
                  <option value="TND">TND</option>
                  <option value="EUR">EUR</option>
                  <option value="USD">USD</option>
                </select>
              </label>
              <label className="request-field">
                Deadline (optional)
                <input
                  type="datetime-local"
                  value={deadline}
                  onChange={(event) => setDeadline(event.target.value)}
                />
              </label>
              <label className="request-field">
                Publish as
                <select
                  value={publisherChoice}
                  onChange={(event) => setPublisherChoice(event.target.value)}
                >
                  <option value="personal">Myself</option>
                  {eligibleCommunities.map((item) => (
                    <option key={item.id} value={`community:${item.id}`}>
                      {t("groupSharing.hooma")} · {item.name}
                    </option>
                  ))}
                  {eligibleTeams.map((item) => (
                    <option key={item.id} value={`team:${item.id}`}>
                      {t("groupSharing.team")} · {item.name}
                    </option>
                  ))}
                  {eligibleAthletes.map((item) => (
                    <option key={item.id} value={`athletes:${item.id}`}>
                      {t("groupSharing.squad")} · {item.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="request-field">
                Who can see this?
                <select
                  value={audienceChoice}
                  onChange={(event) => setAudienceChoice(event.target.value)}
                >
                  <option value="PUBLIC">Everyone</option>
                  {member.communities.map((item) => (
                    <option key={item.id} value={`HOOMA_COMMUNITY:${item.id}`}>
                      {t("groupSharing.hooma")} · {item.name}
                    </option>
                  ))}
                  {member.athletesCommunities.map((item) => (
                    <option key={item.id} value={`ATHLETES_COMMUNITY:${item.id}`}>
                      {t("groupSharing.squad")} · {item.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="request-field request-field--full">
                Campaign description
                <textarea
                  minLength={20}
                  maxLength={5000}
                  required
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                />
              </label>
              <fieldset className="fundraising-form__crypto request-field request-field--full">
                <legend>Crypto receiving destination (optional)</legend>
                <p className="muted">
                  Use a public network, token and address. Never enter keys, seed phrases or wallet
                  passwords.
                </p>
                <div className="fundraising-form__grid">
                  <label className="request-field">
                    Network
                    <input
                      maxLength={60}
                      value={network}
                      onChange={(event) => setNetwork(event.target.value)}
                      placeholder="For example, Polygon"
                    />
                  </label>
                  <label className="request-field">
                    Token code
                    <input
                      maxLength={20}
                      value={tokenCode}
                      onChange={(event) => setTokenCode(event.target.value)}
                      placeholder="For example, USDC"
                    />
                  </label>
                  <label className="request-field request-field--full">
                    Public wallet address
                    <input
                      maxLength={180}
                      value={address}
                      onChange={(event) => setAddress(event.target.value)}
                    />
                  </label>
                  <label className="request-field request-field--full">
                    Memo or tag (if required)
                    <input
                      maxLength={120}
                      value={memo}
                      onChange={(event) => setMemo(event.target.value)}
                    />
                  </label>
                </div>
              </fieldset>
              <label className="request-field request-field--full">
                Campaign cover image (optional)
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(event) => setCoverFile(event.target.files?.[0] ?? null)}
                />
              </label>
            </div>
            <button
              className="help-action hooma-outline-control hooma-action hooma-outline-control--primary"
              type="submit"
              disabled={busy}
            >
              {busy ? "Creating campaign…" : "Create campaign"}
            </button>
          </form>
        </div>
      ) : null}
      <div className="hooma-lane--content fundraising-discovery">
        <div className="fundraising-filters">
          <label className="request-field">
            Search campaigns
            <input
              className="request-field__control"
              type="search"
              placeholder="Search FundMe campaigns"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
          <label className="request-field">
            Category
            <select
              className="request-field__control"
              value={filterCategory}
              onChange={(event) => setFilterCategory(event.target.value as FundraiserCategory | "")}
            >
              <option value="">All categories</option>
              {categories.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        {loading ? <p role="status">Loading campaigns…</p> : null}
        {!loading && !campaigns.length ? (
          <section className="panel fundraising-empty">
            <FundMeIcon />
            <h2>No campaigns found.</h2>
            <p className="muted">
              Check back later or start a campaign for a project your community cares about.
            </p>
          </section>
        ) : null}
        {campaigns.length ? (
          <div className="fundraiser-list">
            {campaigns.map((campaign) => (
              <FundraiserCard
                key={campaign.id}
                campaign={campaign}
                transport={transport}
                member={Boolean(member)}
              />
            ))}
          </div>
        ) : null}
      </div>
    </section>
  );
}
