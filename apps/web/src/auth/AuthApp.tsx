import { useProfileText } from "../profile/use-profile-text";
import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { DeviceLocationPermissionControl } from "@hooma/frontend/maps";
import { useHoomaFrontend } from "@hooma/frontend/shell";
import { useAccount } from "../account/AccountProvider";
import {
  HomeLocationFields,
  parseHomeLocation,
  useHomeLocationDraft,
} from "../profile/HomeLocationFields";
import { safeAuthReturnTo, telegramSetupHref } from "./auth-redirect";
import {
  completeAthleteSignup,
  AthleteSignupFields,
  useAthleteSignupSelection,
  validateAthleteSignupSelection,
} from "./AthleteSignupOnboarding";

function safeReturnTo(): string {
  return safeAuthReturnTo(new URLSearchParams(window.location.search).get("returnTo"));
}

function initialMode(): "login" | "register" | "recover" {
  return window.location.pathname === "/register" ? "register" : "login";
}

export function AuthApp() {
  const { t } = useProfileText();
  const { api } = useHoomaFrontend();
  const { me, loading, error: accountError, refresh, endSession } = useAccount();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [mode, setMode] = useState<"login" | "register" | "recover">(initialMode);
  const returnTo = useMemo(safeReturnTo, []);
  const signupDestination = useRef<string | null>(null);

  useEffect(() => {
    if (!loading && me && returnTo !== "/") {
      window.location.replace(signupDestination.current ?? returnTo);
    }
  }, [loading, me, returnTo]);

  async function completeAuthentication(nextPath?: string) {
    setError("");
    // With an explicit returnTo the signed-in effect above owns the redirect, so it happens once.
    if ((await refresh()) && returnTo === "/") window.location.replace(nextPath ?? "/");
  }

  async function completeRegistration(nextPath?: string, connectTelegram?: boolean) {
    signupDestination.current = connectTelegram
      ? telegramSetupHref(returnTo !== "/" ? returnTo : (nextPath ?? "/"))
      : null;
    await completeAuthentication(signupDestination.current ?? nextPath);
  }

  async function completeWithWarning(message: string) {
    setError(message);
    await refresh();
  }

  function selectMode(nextMode: "login" | "register" | "recover") {
    setMode(nextMode);
    setError("");
    setNotice("");
  }

  function completePasswordRecovery() {
    setMode("login");
    setError("");
    setNotice(t("passwordResetSignInWithYourNewPassword"));
  }

  async function signOut() {
    setError("");
    try {
      await api.identity.logout();
      endSession();
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("unableToSignOut"));
    }
  }

  if (loading) {
    return (
      <div className="hooma-lane--content">
        <section className="auth-card" aria-busy="true">
          <p className="status">{t("loadingAccount")}</p>
        </section>
      </div>
    );
  }

  const visibleError = error || accountError;

  if (me) {
    return (
      <div className="hooma-lane--content">
        <section className="auth-card">
          <p className="eyebrow">{t("signedIn")}</p>
          <h2>{me.presentation.displayName}</h2>
          <p>@{me.presentation.username}</p>
          <button
            className="hooma-outline-control hooma-action"
            type="button"
            onClick={() => void signOut()}
          >
            {t("signOut")}
          </button>
          {visibleError ? <p className="error">{visibleError}</p> : null}
        </section>
      </div>
    );
  }

  return (
    <div className="hooma-lane--content">
      <section className="auth-card">
        <div className="auth-tabs">
          <button
            className="hooma-outline-control hooma-action"
            type="button"
            aria-pressed={mode === "login"}
            onClick={() => selectMode("login")}
          >
            {t("signIn")}
          </button>
          <button
            className="hooma-outline-control hooma-action"
            type="button"
            aria-pressed={mode === "register"}
            onClick={() => selectMode("register")}
          >
            {t("createAccount")}
          </button>
        </div>
        {mode === "login" ? (
          <LoginForm
            onSuccess={completeAuthentication}
            onError={setError}
            onRecover={() => selectMode("recover")}
          />
        ) : mode === "register" ? (
          <RegisterForm
            offerTelegram
            onSuccess={completeRegistration}
            onCreatedWithWarning={completeWithWarning}
            onError={setError}
          />
        ) : (
          <PasswordRecoveryForm
            onRecovered={completePasswordRecovery}
            onCancel={() => selectMode("login")}
            onError={setError}
          />
        )}
        {notice ? <p className="status">{notice}</p> : null}
        {visibleError ? <p className="error">{visibleError}</p> : null}
      </section>
    </div>
  );
}

function LoginForm({ onSuccess, onError, onRecover }: LoginFormCallbacks) {
  const { t } = useProfileText();
  const { api } = useHoomaFrontend();
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        void api.identity
          .login({
            loginUsername: String(data.get("loginUsername")),
            password: String(data.get("password")),
          })
          .then(() => onSuccess())
          .catch((error: Error) => onError(error.message));
      }}
    >
      <label>
        {t("loginUsername")}
        <input name="loginUsername" autoComplete="username" required />
      </label>
      <label>
        {t("password")}
        <input name="password" type="password" autoComplete="current-password" required />
      </label>
      <button
        className="hooma-outline-control hooma-action hooma-outline-control--primary"
        type="submit"
      >
        {t("signIn")}
      </button>
      <button className="hooma-outline-control hooma-action" type="button" onClick={onRecover}>
        {t("forgotPassword")}
      </button>
    </form>
  );
}

function PasswordRecoveryForm({
  onRecovered,
  onCancel,
  onError,
}: {
  readonly onRecovered: () => void;
  readonly onCancel: () => void;
  readonly onError: (message: string) => void;
}) {
  const { t } = useProfileText();
  const { api } = useHoomaFrontend();
  const [loginUsername, setLoginUsername] = useState("");
  const [requested, setRequested] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function requestCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onError("");
    setMessage("");
    const data = new FormData(event.currentTarget);
    const username = String(data.get("loginUsername")).trim();
    setBusy(true);
    try {
      await api.identity.requestPasswordRecovery({ loginUsername: username });
      setLoginUsername(username);
      setRequested(true);
      setMessage(t("recoveryNotificationSent"));
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : t("unableToRequestPasswordRecovery"));
    } finally {
      setBusy(false);
    }
  }

  async function resetPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onError("");
    const data = new FormData(event.currentTarget);
    const newPassword = String(data.get("newPassword"));
    const confirmPassword = String(data.get("confirmPassword"));
    if (newPassword !== confirmPassword) {
      onError(t("theNewPasswordsDoNotMatch"));
      return;
    }
    setBusy(true);
    try {
      await api.identity.confirmPasswordRecovery({
        loginUsername,
        code: String(data.get("code")),
        newPassword,
      });
      onRecovered();
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : t("unableToResetPassword"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <p className="eyebrow">{t("accountRecovery")}</p>
      <h2>{t("resetWebPassword")}</h2>
      {!requested ? (
        <form onSubmit={(event) => void requestCode(event)}>
          <p>{t("recoveryNotificationHelp")}</p>
          <label>
            {t("loginUsername")}
            <input name="loginUsername" autoComplete="username" required />
          </label>
          <button
            className="hooma-outline-control hooma-action hooma-outline-control--primary"
            type="submit"
            disabled={busy}
          >
            {busy ? t("sending") : t("sendRecoveryCode")}
          </button>
        </form>
      ) : (
        <form onSubmit={(event) => void resetPassword(event)}>
          <p>{message}</p>
          <p>
            {t("webLogin")} {loginUsername}
          </p>
          <label>
            {t("recoveryCode")}
            <input
              name="code"
              autoComplete="one-time-code"
              minLength={10}
              maxLength={11}
              required
            />
          </label>
          <label>
            {t("newPassword")}
            <input
              name="newPassword"
              type="password"
              minLength={10}
              autoComplete="new-password"
              required
            />
          </label>
          <label>
            {t("confirmNewPassword")}
            <input
              name="confirmPassword"
              type="password"
              minLength={10}
              autoComplete="new-password"
              required
            />
          </label>
          <button
            className="hooma-outline-control hooma-action hooma-outline-control--primary"
            type="submit"
            disabled={busy}
          >
            {busy ? t("resetting") : t("resetPassword")}
          </button>
        </form>
      )}
      <button
        className="hooma-outline-control hooma-action"
        type="button"
        onClick={onCancel}
        disabled={busy}
      >
        {t("backToSignIn")}
      </button>
    </>
  );
}

/** The create-account card a referee invitation shows, with the invited handle filled in. */
export function InviteAccountCard({ handle, onDone }: { handle: string; onDone: () => void }) {
  const { t } = useProfileText();
  const [error, setError] = useState("");

  return (
    <div className="auth-card">
      <RegisterForm
        handle={handle}
        onSuccess={onDone}
        onCreatedWithWarning={onDone}
        onError={setError}
      />
      <a href="/login?returnTo=%2Freferee-invite">{t("signIn")}</a>
      {error ? <p className="error">{error}</p> : null}
    </div>
  );
}

function RegisterForm({
  onSuccess,
  onCreatedWithWarning,
  onError,
  handle,
  offerTelegram = false,
}: RegisterFormCallbacks & { handle?: string }) {
  const { t } = useProfileText();
  const { api, transport } = useHoomaFrontend();
  const athleteSignup = useAthleteSignupSelection();
  const homeLocation = useHomeLocationDraft();
  const [connectTelegram, setConnectTelegram] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onError("");
    const validationError = validateAthleteSignupSelection(athleteSignup.selection, t);
    if (validationError) {
      onError(validationError);
      return;
    }

    const location = parseHomeLocation(homeLocation.value);
    if (!location.success) {
      onError(t("homeLocationInvalid"));
      return;
    }
    const data = new FormData(event.currentTarget);
    setSubmitting(true);
    let accountCreated = false;
    try {
      await api.identity.register({
        loginUsername: String(data.get("loginUsername")),
        password: String(data.get("password")),
        displayUsername: String(data.get("displayUsername")),
        displayName: String(data.get("displayName")) || null,
        email: String(data.get("email")) || null,
        ...(location.data ? { homeLocation: location.data } : {}),
      });
      accountCreated = true;
      await completeAthleteSignup(athleteSignup.selection, transport);
      await onSuccess(athleteSignup.selection.enabled ? "/arena" : undefined, connectTelegram);
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : t("unableToCreateAccount");
      if (accountCreated) {
        await onCreatedWithWarning(t("accountReadyAthleteSetupIncomplete", { message }));
      } else {
        onError(message);
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={submit}>
      <label>
        {t("loginUsername")}
        <input name="loginUsername" autoComplete="username" defaultValue={handle} required />
      </label>
      <label>
        {t("password")}
        <input
          name="password"
          type="password"
          minLength={10}
          autoComplete="new-password"
          required
        />
      </label>
      <label>
        {t("displayUsername")}
        <input name="displayUsername" defaultValue={handle} readOnly={Boolean(handle)} required />
      </label>
      <label>
        {t("displayName")}
        <input name="displayName" />
      </label>
      <label>
        {t("emailOptional")}
        <input name="email" type="email" autoComplete="email" />
      </label>
      <HomeLocationFields draft={homeLocation} disabled={submitting} />
      {offerTelegram ? (
        <div className="auth-telegram-actions" role="group" aria-label={t("setupTelegramHeading")}>
          <button
            type="button"
            className="hooma-outline-control hooma-action"
            aria-pressed={connectTelegram}
            disabled={submitting}
            onClick={() => setConnectTelegram(true)}
          >
            {t("setupConnectTelegram")}
          </button>
          <button
            type="button"
            className="hooma-outline-control hooma-action"
            aria-pressed={!connectTelegram}
            disabled={submitting}
            onClick={() => setConnectTelegram(false)}
          >
            {t("setupSkipTelegram")}
          </button>
        </div>
      ) : null}
      <AthleteSignupFields onboarding={athleteSignup} />
      <DeviceLocationPermissionControl />
      <button
        className="hooma-outline-control hooma-action hooma-outline-control--primary"
        type="submit"
        disabled={submitting}
      >
        {submitting ? t("creatingAccount") : t("createAccount")}
      </button>
    </form>
  );
}

type FormCallbacks = {
  onSuccess: (nextPath?: string) => void | Promise<void>;
  onError: (message: string) => void;
};

type LoginFormCallbacks = FormCallbacks & {
  onRecover: () => void;
};

type RegisterFormCallbacks = Omit<FormCallbacks, "onSuccess"> & {
  offerTelegram?: boolean;
  onSuccess: (nextPath?: string, connectTelegram?: boolean) => void | Promise<void>;
  onCreatedWithWarning: (message: string) => void | Promise<void>;
};
