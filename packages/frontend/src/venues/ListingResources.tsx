import type { VenueListingInput, VenueResource } from "@hooma/contracts/venues";
import type { ListingChange } from "./ListingCapabilities";
import { newResource, newOption } from "./ListingOfferEditor";
import { defaultVenueSchedule } from "./ListingCalendarQuestions";
import { Plus, Lock, Trash2, MapPin } from "lucide-react";
import { useVenuesText } from "./use-venues-text";
import { useCallback, useEffect } from "react";
import { useVenueRead } from "./use-venue-read";
import { useVenuesApi } from "./api";
import { VenueAnswer } from "./VenueAnswer";
import { VenueFeedback } from "./VenueFrame";

export function ListingResources({
  draft,
  update,
  editingListingId,
  onSharedResources,
}: {
  readonly draft: VenueListingInput;
  readonly editingListingId?: string | undefined;
  readonly update: ListingChange;
  readonly onSharedResources: (ids: readonly string[]) => void;
}) {
  const { t } = useVenuesText();
  const api = useVenuesApi();
  const read = useCallback(
    async (signal: AbortSignal) =>
      draft.placeId
        ? api.placeResources(draft.placeId, draft.kind, signal, editingListingId)
        : { resources: [], canEdit: false },
    [api, draft.placeId, draft.kind, editingListingId],
  );
  const pool = useVenueRead(draft.placeId ? read : null);
  const resources = draft.resources;
  const shared = pool.value?.resources ?? [];
  // The Place owner may rename or resize a shared space; anyone else uses it as it is.
  const locked = pool.value?.canEdit ? [] : shared;
  useEffect(() => {
    onSharedResources(
      pool.value?.canEdit ? [] : (pool.value?.resources ?? []).map((resource) => resource.id),
    );
  }, [pool.value, onSharedResources]);
  function add(resource: VenueResource) {
    if (resources.length >= 24) return;
    update({
      resources: [...resources, resource],
      options: [...draft.options, newOption(draft.kind, resource, draft.options[0]?.catalogueUnit)],
      schedules: [...draft.schedules, ...defaultVenueSchedule(resource.id)],
    });
  }
  function choose(resource: VenueResource) {
    if (resources.some((item) => item.id === resource.id)) return;
    const empty = resources.find((item) => !item.name.trim());
    if (!empty) {
      add(resource);
      return;
    }
    update({
      resources: resources.map((item) => (item.id === empty.id ? resource : item)),
      options: draft.options.map((option) =>
        option.resourceId === empty.id
          ? {
              ...option,
              resourceId: resource.id,
              minQuantity: Math.min(option.minQuantity, resource.capacity),
              maxQuantity: Math.min(option.maxQuantity, resource.capacity),
            }
          : option,
      ),
      schedules: draft.schedules.map((row) =>
        row.resourceId === empty.id ? { ...row, resourceId: resource.id } : row,
      ),
    });
  }
  function remove(id: string) {
    if (resources.length <= 1) return;
    update({
      resources: resources.filter((item) => item.id !== id),
      options: draft.options.filter((item) => item.resourceId !== id),
      schedules: draft.schedules.filter((row) => row.resourceId !== id),
    });
  }
  function rename(id: string, name: string) {
    update({
      resources: resources.map((resource) =>
        resource.id === id ? { ...resource, name } : resource,
      ),
    });
  }
  return (
    <>
      <VenueFeedback
        loading={pool.loading}
        error={pool.error ? t("readError") : undefined}
        retry={pool.retry}
      />
      <div className="venues-answer-list">
        {shared.map((resource) => (
          <VenueAnswer
            key={resource.id}
            icon={<MapPin size={22} />}
            selected={resources.some((item) => item.id === resource.id)}
            description={t("capacity") + ": " + resource.capacity}
            onClick={() => choose(resource)}
          >
            {resource.name}
          </VenueAnswer>
        ))}
      </div>
      <div className="venue-prototype-fields">
        {resources.map((resource, index) => {
          const fixed = locked.some((item) => item.id === resource.id);
          return (
            <div className="venue-resource-answer" key={resource.id}>
              {fixed ? (
                <p>
                  <Lock size={17} /> {resource.name} · {t("capacity")}: {resource.capacity}
                </p>
              ) : (
                <label className="venue-prototype-field">
                  {t("resource")} {index + 1}
                  <input
                    required
                    maxLength={160}
                    value={resource.name}
                    readOnly={pool.loading || Boolean(pool.error)}
                    onChange={(e) => rename(resource.id, e.currentTarget.value)}
                  />
                </label>
              )}
              {resources.length > 1 ? (
                <button
                  type="button"
                  className="venue-guide__round"
                  aria-label={t("remove") + " " + (resource.name || index + 1)}
                  onClick={() => remove(resource.id)}
                >
                  <Trash2 size={19} />
                </button>
              ) : null}
            </div>
          );
        })}
      </div>
      <input
        className="venues-validity"
        tabIndex={-1}
        required
        aria-label={t("resourcesTitle")}
        value={pool.loading || pool.error ? "" : "ready"}
        onChange={() => undefined}
      />
      <button
        type="button"
        className="venue-prototype-outline"
        disabled={resources.length >= 24 || pool.loading || Boolean(pool.error)}
        onClick={() => add(newResource(draft.kind))}
      >
        <Plus size={19} />
        {t("addResource")}
      </button>
    </>
  );
}
