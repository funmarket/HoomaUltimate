import { useState, type FormEvent, type ReactNode } from "react";
import { CheckCircle, ChevronRight } from "lucide-react";
import type { PlaceManagementState } from "@hooma/contracts/places";
import { VenueStep, VenueGuide } from "../venues/VenueGuide";
import { useVenuesText } from "../venues/use-venues-text";
import { useVenuePlaceQuestions, type VenuePlaceSubmission } from "./use-venue-place-questions";
export type { VenuePlaceSubmission } from "./use-venue-place-questions";

export function VenuePlaceCreateForm({
  onExit,
  error,
  pending,
  maxImages,
  onSubmit,
  initialPlace,
  galleryEditor,
}: {
  readonly onExit: () => void;
  readonly error: string;
  readonly pending: boolean;
  readonly maxImages: number;
  readonly onSubmit: (value: VenuePlaceSubmission) => Promise<void>;
  readonly initialPlace?: PlaceManagementState;
  readonly galleryEditor?: ReactNode;
}) {
  const { t } = useVenuesText();
  const [step, setStep] = useState("location");
  const [edit, setEdit] = useState<string>();
  const [localError, setLocalError] = useState("");
  const section = t("sectionPlace");
  const place = useVenuePlaceQuestions(step, maxImages, initialPlace, galleryEditor);
  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || step !== "review") return;
    const result = place.submission();
    if ("error" in result) {
      setEdit(result.step);
      setLocalError(result.error);
      return;
    }
    setLocalError("");
    await onSubmit(result.value);
  }
  return (
    <div className="hooma-lane--content">
      <form className="venues-flow venue-place-create" onSubmit={(event) => void publish(event)}>
        <VenueGuide
          presentation={{
            title: t(initialPlace ? "edit" : "add"),
            closeLabel: t("closeFlow"),
            sections: [section],
          }}
          publish={{ label: t(initialPlace ? "savePlace" : "placeSubmit"), pending }}
          requestedStep={edit}
          onStepChange={(id) => {
            setStep(id);
            setEdit(undefined);
          }}
          onExit={onExit}
          alert={error || localError}
        >
          {place.questions}
          <VenueStep
            id="review"
            title={t("placeReview")}
            section={section}
            contextIcon={<CheckCircle size={18} />}
          >
            <section className="venues-review__rows">
              {place.rows.map(([id, label, value], index) => (
                <button
                  type="button"
                  key={index}
                  className="venues-review__row"
                  onClick={() => setEdit(id)}
                >
                  <span>
                    <small>{label}</small>
                    <strong dir="auto">{value}</strong>
                  </span>
                  <ChevronRight size={18} />
                </button>
              ))}
            </section>
            {!initialPlace ? (
              <>
                <p className="venue-prototype-note">{t("placeReviewNote")}</p>
                <label className="venues-check">
                  <input type="checkbox" required />
                  {t("placeOwnerConfirm")}
                </label>
              </>
            ) : null}
          </VenueStep>
        </VenueGuide>
      </form>
    </div>
  );
}
