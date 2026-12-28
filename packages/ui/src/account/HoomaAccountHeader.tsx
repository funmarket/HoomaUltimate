import { useEffect, useState, type ReactNode } from "react";
import { UserAvatar } from "../media/UserAvatar.js";
import { BrandMark } from "../brand/BrandMark.js";
import { useAnchoredPopover } from "../overlay/anchored-popover.js";
import {
  AccountMenuChevronIcon,
  AccountMenuLanguageIcon,
  AccountMenuUserIcon,
} from "./account-menu-icons.js";
import { useHoomaTranslation } from "../i18n/instance.js";
import { INTERFACE_LANGUAGE_DETAILS, type InterfaceLanguage } from "../i18n/languages.js";

export interface HoomaAccountUser {
  readonly displayName: string;
  readonly username: string;
  readonly photoUrl: string | null;
}

export interface HoomaAccountMenuItem {
  readonly id: string;
  readonly title: string;
  readonly subtitle?: string;
  readonly icon: ReactNode;
  readonly badge?: number | null;
  readonly badgeLabel?: string;
  readonly onSelect: () => void;
}

export interface HoomaAccountMenuSection {
  readonly id: string;
  readonly label?: string;
  readonly items: readonly HoomaAccountMenuItem[];
}

export interface HoomaAccountIdentityAction {
  readonly label: string;
  readonly onSelect: () => void;
}

/** The Language row: second in the menu, directly under HOOMA Passport. */
export interface HoomaAccountLanguageControl {
  readonly current: InterfaceLanguage;
  readonly onChoose: (language: InterfaceLanguage) => void;
  /** A plain status line under the choices, such as a failed account save. */
  readonly notice?: string;
}

export interface HoomaAccountHeaderProps {
  readonly user: HoomaAccountUser | null;
  readonly loading: boolean;
  readonly sections: readonly HoomaAccountMenuSection[];
  readonly identityAction: HoomaAccountIdentityAction;
  readonly onHome: () => void;
  readonly onGuestProfile: () => void;
  readonly onMenuOpen?: () => void;
  readonly onSignOut?: () => void;
  readonly notificationControl?: ReactNode;
  readonly language?: HoomaAccountLanguageControl;
}

function MenuRow({
  item,
  onSelect,
}: {
  readonly item: HoomaAccountMenuItem;
  readonly onSelect: () => void;
}) {
  const badge = item.badge ?? null;

  return (
    <button
      type="button"
      className="hooma-account-menu__row"
      onClick={onSelect}
      aria-label={
        badge !== null && item.badgeLabel ? `${item.title}, ${item.badgeLabel}` : undefined
      }
    >
      <span className="hooma-account-menu__row-icon">{item.icon}</span>
      <span className="hooma-account-menu__row-copy">
        <strong>{item.title}</strong>
        {item.subtitle ? <span>{item.subtitle}</span> : null}
      </span>
      <span className="hooma-account-menu__row-trailing">
        {badge !== null ? (
          <span className="hooma-account-menu__badge" aria-hidden="true">
            {badge}
          </span>
        ) : null}
        <span className="hooma-account-menu__chevron">
          <AccountMenuChevronIcon />
        </span>
      </span>
    </button>
  );
}

function LanguageRow({
  control,
  defaultExpanded = false,
  onChosen,
}: {
  readonly control: HoomaAccountLanguageControl;
  readonly defaultExpanded?: boolean;
  readonly onChosen: () => void;
}) {
  const { t } = useHoomaTranslation("common");
  const [expanded, setExpanded] = useState(defaultExpanded);
  const current =
    INTERFACE_LANGUAGE_DETAILS.find((language) => language.id === control.current) ??
    INTERFACE_LANGUAGE_DETAILS[0]!;

  return (
    <div className="hooma-account-menu__rows hooma-account-menu__language">
      <button
        type="button"
        className="hooma-account-menu__row"
        aria-expanded={expanded}
        aria-controls="hooma-account-menu-languages"
        onClick={() => setExpanded((value) => !value)}
      >
        <span className="hooma-account-menu__row-icon">
          <AccountMenuLanguageIcon />
        </span>
        <span className="hooma-account-menu__row-copy">
          <strong>{t("language.title")}</strong>
          <span lang={current.id}>{current.nativeName}</span>
        </span>
        <span className="hooma-account-menu__row-trailing">
          <span className="hooma-account-menu__chevron" data-expanded={expanded || undefined}>
            <AccountMenuChevronIcon />
          </span>
        </span>
      </button>
      {expanded ? (
        <div id="hooma-account-menu-languages" className="hooma-account-menu__languages">
          <div role="radiogroup" aria-label={t("language.choose")}>
            {INTERFACE_LANGUAGE_DETAILS.map((language) => {
              const selected = language.id === control.current;
              return (
                <button
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  className="hooma-account-menu__language-option"
                  key={language.id}
                  lang={language.id}
                  data-language={language.id}
                  onClick={() => {
                    if (!selected) control.onChoose(language.id);
                    if (!defaultExpanded) setExpanded(false);
                    onChosen();
                  }}
                >
                  <span>{language.nativeName}</span>
                  {selected ? (
                    <span className="hooma-account-menu__language-check" aria-hidden="true">
                      ✓
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
          <p className="hooma-account-menu__language-note">{t("language.coverage")}</p>
        </div>
      ) : null}
      {control.notice ? (
        <p className="hooma-account-menu__language-note" role="status">
          {control.notice}
        </p>
      ) : null}
    </div>
  );
}

export function HoomaAccountHeader({
  user,
  loading,
  sections,
  identityAction,
  onHome,
  onGuestProfile,
  onMenuOpen,
  onSignOut,
  notificationControl,
  language,
}: HoomaAccountHeaderProps) {
  const { t } = useHoomaTranslation("common");
  const [open, setOpen] = useState(false);
  const { anchorRef, popoverRef: menuRef } = useAnchoredPopover({
    open,
    revision: user,
    onClose: () => setOpen(false),
  });

  useEffect(() => {
    if (loading) setOpen(false);
  }, [loading]);

  function navigate(action: () => void) {
    setOpen(false);
    action();
  }

  const accountLabel = loading
    ? t("account.loading")
    : user
      ? t("account.open")
      : t("account.menuLabel");

  return (
    <header className="hooma-topbar">
      <button
        type="button"
        className="hooma-wordmark"
        onClick={onHome}
        aria-label={t("account.home")}
      >
        <BrandMark className="hooma-wordmark__image" />
      </button>
      <div className="hooma-topbar__actions">
        {notificationControl}
        <div className="hooma-account-anchor" ref={anchorRef}>
          <button
            type="button"
            className="hooma-profile-trigger"
            aria-label={accountLabel}
            aria-busy={loading || undefined}
            aria-expanded={!loading ? open : undefined}
            disabled={loading}
            onClick={() => {
              const next = !open;
              setOpen(next);
              if (next && user) onMenuOpen?.();
            }}
          >
            {loading ? (
              <span className="hooma-profile-trigger__loading" aria-hidden="true" />
            ) : user ? (
              <UserAvatar src={user.photoUrl} displayName={user.displayName} />
            ) : (
              <AccountMenuUserIcon />
            )}
          </button>
        </div>
      </div>

      {!loading ? (
        <section
          ref={menuRef}
          className="hooma-account-menu"
          aria-label={t("account.menuLabel")}
          popover="auto"
        >
          {user ? (
            <>
              <button
                type="button"
                className="hooma-account-menu__identity"
                onClick={() => navigate(identityAction.onSelect)}
              >
                <UserAvatar
                  src={user.photoUrl}
                  displayName={user.displayName}
                  fallbackClassName="hooma-account-menu__avatar-fallback"
                />
                <span className="hooma-account-menu__identity-copy">
                  <strong>{user.displayName}</strong>
                  <small>@{user.username}</small>
                </span>
                <span className="hooma-account-menu__identity-action">
                  {identityAction.label}
                  <AccountMenuChevronIcon />
                </span>
              </button>

              {language ? <LanguageRow control={language} onChosen={() => setOpen(false)} /> : null}

              {sections.map((section) =>
                section.items.length ? (
                  <div className="hooma-account-menu__section" key={section.id}>
                    {section.label ? (
                      <h3 className="hooma-account-menu__section-label">{section.label}</h3>
                    ) : null}
                    <div className="hooma-account-menu__rows">
                      {section.items.map((item) => (
                        <MenuRow
                          key={item.id}
                          item={item}
                          onSelect={() => navigate(item.onSelect)}
                        />
                      ))}
                    </div>
                  </div>
                ) : null,
              )}

              {onSignOut ? (
                <button
                  type="button"
                  className="hooma-account-menu__signout"
                  onClick={() => navigate(onSignOut)}
                >
                  {t("account.signOut")}
                </button>
              ) : null}
            </>
          ) : (
            <>
              {language ? (
                <LanguageRow control={language} defaultExpanded onChosen={() => setOpen(false)} />
              ) : null}
              <div className="hooma-account-menu__section">
                <div className="hooma-account-menu__rows">
                  <button
                    type="button"
                    className="hooma-account-menu__row"
                    onClick={() => navigate(onGuestProfile)}
                  >
                    <span className="hooma-account-menu__row-icon">
                      <AccountMenuUserIcon />
                    </span>
                    <span className="hooma-account-menu__row-copy">
                      <strong>{t("account.guest")}</strong>
                    </span>
                    <span className="hooma-account-menu__row-trailing">
                      <span className="hooma-account-menu__chevron">
                        <AccountMenuChevronIcon />
                      </span>
                    </span>
                  </button>
                </div>
              </div>
            </>
          )}
        </section>
      ) : null}
    </header>
  );
}
