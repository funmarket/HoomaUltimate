import { useEffect, useLayoutEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  HoomaAccountHeader,
  HoomaBottomNav,
  PRIMARY_NAV_ITEMS,
  setInterfaceProduct,
  HoomaBackButton,
  useHoomaTranslation,
} from "@hooma/ui/shell";
import {
  PageBannerBackSlot,
  clearInteractionNoticeState,
  readInteractionNotice,
  resolveCanonicalUserPhotoUrl,
  useAccountInterfaceLanguage,
  useHoomaFrontend,
  useInterfaceLanguageControl,
} from "@hooma/frontend/shell";
import { matchPath, useLocation, useNavigate } from "react-router-dom";
import { useAccount } from "../../account/AccountProvider";
import { DRIVER_REGISTRATION_PATH } from "../../profile/driver-registration-path";
import { UserNotificationControl } from "../../notifications/UserNotificationControl";
import type { TelegramRuntime } from "../../telegram/runtime";
import { useTelegramBackButton } from "../../telegram/useTelegramBackButton";
import { interfaceProductForRoute } from "./interface-product-for-route";
import { buildAccountMenuSections } from "./account-menu-model";
import { showShellBack } from "./back-navigation";
import { useOpenPagesAtTop } from "./open-pages-at-top";
import { shellPresentationForPath } from "./page-presentation";
import {
  navigateWithPageBannerPrefetch,
  pageBannerPlacementForPath,
} from "./page-banner-navigation";

export function HoomaShell({
  children,
  runtime,
}: {
  readonly children: ReactNode;
  readonly runtime: TelegramRuntime;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const { api, transport } = useHoomaFrontend();
  const {
    me,
    managedTeams,
    hasPlatformControlAccess,
    loading,
    error,
    refresh,
    offlineOwnerId,
    endSession,
    loadAccountAuthority,
  } = useAccount();
  const [interactionNotice, setInteractionNotice] = useState("");
  const [signOutError, setSignOutError] = useState("");
  const [chromeHidden, setChromeHidden] = useState(false);
  const { t } = useHoomaTranslation("common");
  const pathname = location.pathname.replace(/\/$/, "") || "/";
  const languageProduct = interfaceProductForRoute(pathname, location.search);
  useLayoutEffect(() => {
    void setInterfaceProduct(languageProduct).catch(() => undefined);
  }, [languageProduct, pathname]);
  useAccountInterfaceLanguage(me);
  const languageControl = useInterfaceLanguageControl(me?.id ?? null);
  const [bannerFrame, setBannerFrame] = useState<HTMLDivElement | null>(null);
  const hasShellBack = showShellBack(pathname);
  const goBack = useTelegramBackButton(runtime);
  useOpenPagesAtTop();

  useEffect(() => runtime.connect(), [runtime]);

  useLayoutEffect(() => {
    const scrollPosition = () => {
      const scroller = document.scrollingElement;
      const maxY = scroller ? Math.max(0, scroller.scrollHeight - scroller.clientHeight) : Infinity;
      return Math.max(0, Math.min(window.scrollY, maxY));
    };
    let hidden = false;
    let scrollEdge = scrollPosition();
    setChromeHidden(false);

    const onScroll = () => {
      const nextY = scrollPosition();
      if (nextY <= 12) {
        scrollEdge = nextY;
        hidden = false;
        setChromeHidden(false);
        return;
      }

      // Accumulate small movements from the last directional extreme.
      scrollEdge = hidden ? Math.max(scrollEdge, nextY) : Math.min(scrollEdge, nextY);
      if (Math.abs(nextY - scrollEdge) <= 5) return;

      scrollEdge = nextY;
      hidden = !hidden;
      setChromeHidden(hidden);
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [location.pathname]);

  const routeNoticeMessage = readInteractionNotice(location.state)?.message ?? "";
  useEffect(() => {
    if (!routeNoticeMessage) return;
    setInteractionNotice(routeNoticeMessage);
    navigate(`${location.pathname}${location.search}${location.hash}`, {
      replace: true,
      state: clearInteractionNoticeState(location.state),
    });
  }, [
    location.hash,
    location.pathname,
    location.search,
    location.state,
    navigate,
    routeNoticeMessage,
  ]);

  useEffect(() => {
    if (!interactionNotice) return;
    const timer = window.setTimeout(() => setInteractionNotice(""), 5000);
    return () => window.clearTimeout(timer);
  }, [interactionNotice]);

  async function signOut() {
    setSignOutError("");
    try {
      await api.identity.logout();
    } catch {
      // A failed response does not prove the server kept the session (the request may have
      // committed before the response was lost). Reset local account state only on a
      // confirmed logout, and let the person retry.
      setSignOutError(t("account.signOutFailed"));
      return;
    }
    endSession();
    await refresh();
    navigate("/");
  }

  const user = me
    ? {
        displayName: me.presentation.displayName,
        username: me.presentation.username,
        photoUrl: resolveCanonicalUserPhotoUrl(me.presentation.photoUrl, transport.baseUrl),
      }
    : null;
  const hasTelegramIdentity = Boolean(runtime.initData);
  const navPathname = location.pathname === "/telegram" ? "/" : location.pathname;
  useLayoutEffect(() => {
    const placementId = pageBannerPlacementForPath(navPathname, PRIMARY_NAV_ITEMS);
    if (placementId) void api.pageBanners.prefetch(placementId).catch(() => undefined);
  }, [api, navPathname]);
  const driverRegistration = Boolean(matchPath(DRIVER_REGISTRATION_PATH, location.pathname));
  const shellPresentation = shellPresentationForPath(location.pathname);
  const accountNotice = offlineOwnerId
    ? "No signal. You can still train in Arena. Everything else needs a signal."
    : error;
  const shellError = location.pathname.startsWith("/rides") ? null : accountNotice || null;
  const accountSections = buildAccountMenuSections({
    hasManagedTeams: managedTeams.length > 0,
    hasPlatformControlAccess,
    onCoachControlRoom: () => navigate("/teams/control"),
    onSettings: () => navigate("/settings"),
    ...(me ? { onWhistleBoard: () => navigate("/whistle") } : {}),
    onPlatformControlRoom: () => navigate("/admin"),
  });

  return (
    <main
      className={`foundation-shell foundation-shell--${shellPresentation}`}
      data-chrome-hidden={chromeHidden || undefined}
    >
      {!driverRegistration ? (
        <HoomaAccountHeader
          user={user}
          loading={loading}
          sections={accountSections}
          identityAction={{ label: "HOOMA Passport", onSelect: () => navigate("/profile") }}
          language={languageControl}
          notificationControl={
            <UserNotificationControl
              key={me?.id ?? "anonymous"}
              enabled={Boolean(me)}
              telegramRuntime={hasTelegramIdentity}
              onNavigate={navigate}
            />
          }
          onHome={() =>
            navigateWithPageBannerPrefetch(
              "/",
              PRIMARY_NAV_ITEMS,
              (placementId) => api.pageBanners.prefetch(placementId),
              navigate,
            )
          }
          onGuestProfile={() =>
            navigate(
              hasTelegramIdentity
                ? "/profile"
                : `/login?returnTo=${encodeURIComponent(location.pathname + location.search)}`,
            )
          }
          onMenuOpen={() => void loadAccountAuthority()}
          {...(!hasTelegramIdentity ? { onSignOut: () => void signOut() } : {})}
        />
      ) : null}
      {interactionNotice ? (
        <div className="hooma-lane--content">
          <p className="status success" role="status" aria-live="polite">
            ✓ {interactionNotice}
          </p>
        </div>
      ) : null}
      {shellError ? (
        <div className="hooma-lane--content">
          <p className="status">{shellError}</p>
        </div>
      ) : null}
      {signOutError ? (
        <div className="hooma-lane--content">
          <p className="status" role="alert">
            {signOutError}
          </p>
        </div>
      ) : null}
      {hasShellBack ? (
        bannerFrame ? (
          createPortal(
            <div className="hooma-shell-back--banner">
              <HoomaBackButton label={t("goBack")} onClick={goBack} />
            </div>,
            bannerFrame,
          )
        ) : (
          <div className="hooma-lane--content hooma-shell-back">
            <HoomaBackButton label={t("goBack")} onClick={goBack} />
          </div>
        )
      ) : null}
      <section className="shell-content">
        <PageBannerBackSlot.Provider value={hasShellBack ? setBannerFrame : null}>
          {children}
        </PageBannerBackSlot.Provider>
      </section>
      {!driverRegistration ? (
        <HoomaBottomNav
          hidden={chromeHidden}
          pathname={navPathname}
          onNavigate={(href) =>
            navigateWithPageBannerPrefetch(
              href,
              PRIMARY_NAV_ITEMS,
              (placementId) => api.pageBanners.prefetch(placementId),
              navigate,
            )
          }
        />
      ) : null}
    </main>
  );
}
