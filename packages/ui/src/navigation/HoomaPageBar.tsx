import type { ReactNode } from "react";
import { BrandMark } from "../brand/BrandMark.js";
import { useHoomaTranslation } from "../i18n/instance.js";

/** The bar of a page opened from another one: Back, HOOMA in the middle, one control at the end. */
export function HoomaPageBar({
  onBack,
  onHome,
  children,
}: {
  readonly onBack: () => void;
  readonly onHome: () => void;
  readonly children?: ReactNode;
}) {
  const { t } = useHoomaTranslation("common");
  return (
    <header className="hooma-topbar hooma-page-bar">
      <button
        type="button"
        className="hooma-page-bar__back"
        aria-label={t("goBack")}
        onClick={onBack}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M20 12H4M11 5l-7 7 7 7" />
        </svg>
      </button>
      <button
        type="button"
        className="hooma-page-bar__brand"
        aria-label={t("account.home")}
        onClick={onHome}
      >
        <BrandMark />
      </button>
      <div className="hooma-page-bar__end">{children}</div>
    </header>
  );
}
