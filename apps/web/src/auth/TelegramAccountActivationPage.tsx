import { useProfileText } from "../profile/use-profile-text";
import { useEffect, useMemo, useState } from "react";
import { DeviceLocationPermissionControl } from "@hooma/frontend/maps";
import { useHoomaFrontend } from "@hooma/frontend/shell";
import {
  completeGamerSignupOnboarding,
  GamerSignupFields,
  useGamerSignupSelection,
  validateGamerSignupSelection,
} from "./GamerSignupOnboarding";

function safeReturnTo(): string {
  const value = new URLSearchParams(window.location.search).get("returnTo");
  if (!value || !value.startsWith("/") || value.startsWith("//")) return "/";
  return value;
}

export function TelegramAccountActivationPage() {
  const { t } = useProfileText();
  const { api, transport, createAccountFromDeliveryIdentity } = useHoomaFrontend();
  const returnTo = useMemo(safeReturnTo, []);
  const gamerOnboarding = useGamerSignupSelection();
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
    const validationError = validateGamerSignupSelection(gamerOnboarding.selection, t);
    if (validationError) {
      setError(validationError);
      return;
    }

    setCreating(true);
    setError("");
    let created = false;
    try {
      await createAccountFromDeliveryIdentity();
      created = true;
      setAccountCreated(true);
      await api.identity.me();
      await completeGamerSignupOnboarding(gamerOnboarding.selection, transport);
      window.location.replace(
        returnTo !== "/" ? returnTo : gamerOnboarding.selection.enabled ? "/gamers" : "/",
      );
    } catch (reason) {
      const message =
        reason instanceof Error ? reason.message : t("unableToCreateYourHoomaAccount");
      setError(created ? t("accountReadyGamerSetupIncomplete", { message }) : message);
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
        {!accountCreated ? <GamerSignupFields onboarding={gamerOnboarding} /> : null}
        {!checking && !accountCreated ? <DeviceLocationPermissionControl /> : null}
        {checking ? <p className="status">{t("checkingYourHoomaAccount")}</p> : null}
        {!checking && !accountCreated ? (
          <button
            type="button"
            disabled={
              creating ||
              (gamerOnboarding.selection.enabled && gamerOnboarding.selection.gamesLoading)
            }
            onClick={() => void createAccount()}
          >
            {creating ? t("creating") : t("createHoomaAccount")}
          </button>
        ) : null}
        {accountCreated ? (
          <a href="/gamers">{t("continueToGamers")}</a>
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
