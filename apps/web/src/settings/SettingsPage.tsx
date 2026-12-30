import { useEffect, useState, type FormEvent } from "react";
import type { LoginMethodsResponse, TelegramLinkCodeResponse } from "@hooma/contracts/auth-linking";
import {
  attachWebCredential,
  claimTelegramLink,
  createTelegramLinkCode,
  readLoginMethods,
  useHoomaFrontend,
} from "@hooma/frontend/shell";
import { AppearanceSettings } from "@hooma/ui/settings";
import { useHoomaTranslation } from "@hooma/ui/shell";
import { prepareInterfaceOverlay } from "@hooma/ui/i18n";
import { useAccount } from "../account/AccountProvider";
import { safeAuthReturnTo, telegramSetupHref } from "../auth/auth-redirect";
import { useProfileText } from "../profile/use-profile-text";
import { webAppearanceChoices, getWebAppearanceMode, saveWebAppearanceMode } from "./theme";

export function SettingsPage() {
  const { t } = useHoomaTranslation("common");
  const { t: profileText, language } = useProfileText();
  const query = new URLSearchParams(window.location.search);
  const setupReturnTo =
    query.get("connectTelegram") === "1" ? safeAuthReturnTo(query.get("returnTo")) : null;
  useEffect(() => {
    if (setupReturnTo !== null)
      void prepareInterfaceOverlay("profile", language).catch(() => undefined);
  }, [setupReturnTo, language]);
  const [mode, setMode] = useState<string>(() => getWebAppearanceMode());
  const { me, loading: accountLoading, refresh } = useAccount();
  const { transport } = useHoomaFrontend();
  const [methods, setMethods] = useState<LoginMethodsResponse | null>(null);
  const [issuedCode, setIssuedCode] = useState<{
    ownerId: string;
    value: TelegramLinkCodeResponse;
  } | null>(null);
  const linkCode = issuedCode?.ownerId === me?.id ? issuedCode?.value : null;
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const telegramRuntime = Boolean(
    (
      window as Window & {
        Telegram?: { WebApp?: { initData?: string } };
      }
    ).Telegram?.WebApp?.initData,
  );

  useEffect(() => {
    if (!me) {
      setMethods(null);
      return;
    }
    let active = true;
    let read = 0;
    function loadMethods() {
      const current = ++read;
      void readLoginMethods(transport)
        .then((next) => {
          if (active && current === read) setMethods(next);
        })
        .catch((reason: Error) => {
          if (active && current === read) setError(reason.message);
        });
    }
    function resumeSetup() {
      if (document.visibilityState === "visible") loadMethods();
    }
    loadMethods();
    if (setupReturnTo !== null) document.addEventListener("visibilitychange", resumeSetup);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", resumeSetup);
    };
  }, [me, transport, setupReturnTo]);

  function updateMode(nextMode: string) {
    setMode(nextMode);
    saveWebAppearanceMode(nextMode);
  }

  async function addWebLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    const form = event.currentTarget;
    const data = new FormData(form);
    try {
      const next = await attachWebCredential(transport, {
        loginUsername: String(data.get("loginUsername")),
        password: String(data.get("password")),
        email: String(data.get("email")) || null,
      });
      setMethods(next);
      setMessage(t("settings.security.webAdded"));
      form.reset();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("settings.security.addWebError"));
    } finally {
      setBusy(false);
    }
  }

  async function generateTelegramCode() {
    if (!me) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      setIssuedCode({ ownerId: me.id, value: await createTelegramLinkCode(transport) });
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : t("settings.security.createLinkCodeError"),
      );
    } finally {
      setBusy(false);
    }
  }

  async function connectTelegramAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    const data = new FormData(event.currentTarget);
    try {
      await claimTelegramLink(transport, {
        loginUsername: String(data.get("loginUsername")),
        code: String(data.get("code")),
      });
      if (!(await refresh())) {
        throw new Error(t("settings.security.telegramLinkedRefreshError"));
      }
      setMessage(t("settings.security.telegramConnected"));
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : t("settings.security.connectTelegramError"),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="hooma-lane--content">
      <div className="settings-stack">
        {setupReturnTo === null ? (
          <AppearanceSettings mode={mode} choices={webAppearanceChoices()} onChange={updateMode} />
        ) : null}

        <section className="auth-card" id="telegram-link" aria-labelledby="login-methods-title">
          <p className="eyebrow">{t("settings.security.eyebrow")}</p>
          <h2 id="login-methods-title">{t("settings.security.heading")}</h2>
          <p>{t("settings.security.intro")}</p>

          {accountLoading ? <p className="status">{t("settings.security.loading")}</p> : null}

          {!accountLoading && me && methods ? (
            <>
              <p>
                {methods.web
                  ? t("settings.security.webConnected", { username: methods.web.loginUsername })
                  : t("settings.security.webNotAdded")}
              </p>
              <p>
                {t("settings.security.telegramStatus", {
                  status: methods.telegram
                    ? methods.telegram.username || t("settings.security.connected")
                    : t("settings.security.notConnected"),
                })}
              </p>

              {!methods.web ? (
                <form onSubmit={(event) => void addWebLogin(event)}>
                  <h3>{t("settings.security.addWebHeading")}</h3>
                  <label>
                    {t("settings.security.loginUsername")}
                    <input name="loginUsername" autoComplete="username" required />
                  </label>
                  <label>
                    {t("settings.security.password")}
                    <input
                      name="password"
                      type="password"
                      minLength={10}
                      autoComplete="new-password"
                      required
                    />
                  </label>
                  <label>
                    {t("settings.security.emailOptional")}
                    <input name="email" type="email" autoComplete="email" />
                  </label>
                  <button type="submit" disabled={busy}>
                    {busy ? t("settings.security.adding") : t("settings.security.addWebAction")}
                  </button>
                </form>
              ) : null}

              {!methods.telegram && me.transports.includes("web") ? (
                <div>
                  <h3>{t("settings.security.connectTelegramHeading")}</h3>
                  <p>{t("settings.security.connectTelegramIntro")}</p>
                  <button type="button" disabled={busy} onClick={() => void generateTelegramCode()}>
                    {busy ? t("settings.security.creating") : t("settings.security.createLinkCode")}
                  </button>
                  {linkCode ? (
                    <div className="status">
                      <p>
                        {t("settings.security.linkCodeLogin", { username: linkCode.loginUsername })}
                      </p>
                      <p>{t("settings.security.linkCodeValue", { code: linkCode.code })}</p>
                      <p>
                        {t("settings.security.linkCodeExpires", {
                          time: new Date(linkCode.expiresAt).toLocaleTimeString(),
                        })}
                      </p>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </>
          ) : null}

          {!accountLoading && !me && telegramRuntime ? (
            <form onSubmit={(event) => void connectTelegramAccount(event)}>
              <h3>{t("settings.security.claimHeading")}</h3>
              <p>{t("settings.security.claimIntro")}</p>
              <label>
                {t("settings.security.webLoginUsername")}
                <input name="loginUsername" autoComplete="username" required />
              </label>
              <label>
                {t("settings.security.linkCode")}
                <input
                  name="code"
                  autoComplete="one-time-code"
                  minLength={16}
                  maxLength={16}
                  required
                />
              </label>
              <button type="submit" disabled={busy}>
                {busy
                  ? t("settings.security.connecting")
                  : t("settings.security.connectTelegramAction")}
              </button>
            </form>
          ) : null}

          {!accountLoading && !me && !telegramRuntime ? (
            <p>
              <a
                href={`/login?returnTo=${encodeURIComponent(setupReturnTo === null ? "/settings" : telegramSetupHref(setupReturnTo))}`}
              >
                {t("settings.security.signIn")}
              </a>{" "}
              {t("settings.security.signInPrompt")}
            </p>
          ) : null}

          {setupReturnTo !== null ? (
            <a className="hooma-outline-control hooma-action" href={setupReturnTo}>
              {methods?.telegram ? profileText("setupContinue") : profileText("setupSkipTelegram")}
            </a>
          ) : null}
          {message ? <p className="status">{message}</p> : null}
          {error ? <p className="error">{error}</p> : null}
        </section>
      </div>
    </div>
  );
}
