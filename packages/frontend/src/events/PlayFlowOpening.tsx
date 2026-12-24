import { useHoomaTranslation } from "@hooma/ui";
import { HoomaBackButton } from "@hooma/ui/shell";
import { Component, Suspense, type ReactNode } from "react";
import { useDismissibleLayer } from "../navigation/dismissible-layers";
import { useFlowScreen } from "./use-flow-screen";
import "./play-theme.css";
import "./play-steps.css";

type OpeningProps = {
  readonly onExit: () => void;
  /** Set when it covers another page, so the host Back closes it instead of leaving that page. */
  readonly overlay?: boolean;
};

/**
 * The step flow before its first question is ready: the same screen, still empty. It loads with the
 * app itself, so it must not import the flow.
 */
export function PlayFlowOpening({
  onExit,
  overlay = false,
  failed = false,
}: OpeningProps & { readonly failed?: boolean }) {
  const { t } = useHoomaTranslation("common");
  useDismissibleLayer(onExit, overlay);
  useFlowScreen(true);
  return (
    <div className="play-form play-steps">
      <div className="play-steps__top">
        <HoomaBackButton label={t("goBack")} onClick={onExit} />
        <span className="play-steps__track" aria-hidden="true" />
      </div>
      {failed ? (
        <div className="play-steps__body" role="alert">
          {t("language.screenUnavailable")}
        </div>
      ) : (
        <div
          className="play-steps__body"
          role="status"
          aria-label={t("language.screenLoading")}
          aria-busy="true"
        />
      )}
      <div className="play-steps__foot">
        {failed ? (
          <button
            type="button"
            className="play-steps__action"
            onClick={() => window.location.reload()}
          >
            {t("language.reloadScreen")}
          </button>
        ) : (
          <span className="play-steps__action play-steps__action--waiting" aria-hidden="true" />
        )}
      </div>
    </div>
  );
}

class LoadFailure extends Component<
  { readonly fallback: ReactNode; readonly children: ReactNode },
  { readonly failed: boolean }
> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/** Shows the opening screen until a lazily loaded step flow is here, and a way out if it never comes. */
export function PlayFlowBoundary({
  open = true,
  children,
  ...opening
}: OpeningProps & {
  /** False once the person left while it was still loading. */
  readonly open?: boolean;
  readonly children: ReactNode;
}) {
  return (
    <LoadFailure fallback={open ? <PlayFlowOpening {...opening} failed /> : null}>
      <Suspense fallback={open ? <PlayFlowOpening {...opening} /> : null}>{children}</Suspense>
    </LoadFailure>
  );
}
