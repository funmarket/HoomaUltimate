import {
  HomeLocationFields,
  parseHomeLocation,
  useHomeLocationDraft,
} from "../profile/HomeLocationFields";
import { safeAuthReturnTo, telegramSetupHref } from "./auth-redirect";
import { useProfileText } from "../profile/use-profile-text";
import { useEffect, useMemo, useState } from "react";
import { DeviceLocationPermissionControl } from "@hooma/frontend/maps";
import { useHoomaFrontend } from "@hooma/frontend/shell";
import {
  completeAthleteSignup,
  AthleteSignupFields,
  useAthleteSignupSelection,
  validateAthleteSignupSelection,
} from "./AthleteSignupOnboarding";

function safeReturnTo(): string {
  return safeAuthReturnTo(new URLSearchParams(window.location.search).get("returnTo"));
}

export function TelegramAccountActivationPage() {
  const { t } = useProfileText();
  const { api, transport, createAccountFromDeliveryIdentity } = useHoomaFrontend();
  const returnTo = useMemo(safeReturnTo, []);
  const athleteSignup = useAthleteSignupSelection();
  const homeLocation = useHomeLocationDraft();
  const [checking, setChecking] = useState(true);
  const [creating, setCreating] = useState(false);
  const [accountCreated, setAccountCreated] = useState(false);
  const [error, setError] = useState<string | true>("");

  useEffect(() => {
    let active = true;
    void api.identity
      .meOptional()
      .then((me) => {
        if (!active) return;
        if (me) window.location.replace(returnTo);
      })
      .catch((reason) => {
        if (active) {
          setError(reason instanceof Error ? reason.message : true);
        }
      })
      .finally(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, [api, returnTo]);

  async function createAccount() {
    const validationError = validateAthleteSignupSelection(athleteSignup.selection, t);
    if (validationError) {
      setError(validationError);
      return;
    }

    const location = parseHomeLocation(homeLocation.value);
    if (!location.success) {
      setError(t("homeLocationInvalid"));
      return;
    }
    setCreating(true);
    setError("");
    let created = false;
    try {
      await createAccountFromDeliveryIdentity(location.data);
      created = true;
      setAccountCreated(true);
      await api.identity.me();
      await completeAthleteSignup(athleteSignup.selection, transport);
      window.location.replace(
        returnTo !== "/" ? returnTo : athleteSignup.selection.enabled ? "/arena" : "/",
      );
    } catch (reason) {
      const message =
        reason instanceof Error ? reason.message : t("unableToCreateYourHoomaAccount");
      setError(created ? t("accountReadyAthleteSetupIncomplete", { message }) : message);
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="hooma-lane--content">
      <section className="auth-card">
        <p className="eyebrow">{t("hoomaAccount")}</p>
        <h2>{t("createYourHoomaProfile")}</h2>
        <p>{t("guestBrowsingHelp")}</p>
        {!accountCreated ? <AthleteSignupFields onboarding={athleteSignup} /> : null}
        {!checking && !accountCreated ? (
          <>
            <HomeLocationFields draft={homeLocation} disabled={creating} />
            <DeviceLocationPermissionControl />
            <a className="hooma-outline-control hooma-action" href={telegramSetupHref(returnTo)}>
              {t("setupLinkExistingAccount")}
            </a>
          </>
        ) : null}
        {checking ? <p className="status">{t("checkingYourHoomaAccount")}</p> : null}
        {!checking && !accountCreated ? (
          <button type="button" disabled={creating} onClick={() => void createAccount()}>
            {creating ? t("creating") : t("createHoomaAccount")}
          </button>
        ) : null}
        {accountCreated ? (
          <a href="/arena">{t("continueToArena")}</a>
        ) : (
          <a href={returnTo}>{t("keepBrowsing")}</a>
        )}
        {error ? (
          <p className="error">{error === true ? t("unableToCheckYourHoomaAccount") : error}</p>
        ) : null}
      </section>
    </div>
  );
}
