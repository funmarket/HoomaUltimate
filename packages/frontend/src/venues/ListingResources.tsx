import type { VenueListingInput, VenueResource } from "@hooma/contracts/venues";
import type { ListingChange } from "./ListingCapabilities";
import { newResource, newSchedule, NumberField } from "./ListingOfferEditor";
import { useVenuesText } from "./use-venues-text";
import { useCallback } from "react";
import { useVenueRead } from "./use-venue-read";
import { useVenuesApi } from "./api";
export function ListingResources({
  draft,
  update,
  editingListingId,
}: {
  readonly draft: VenueListingInput;
  readonly editingListingId?: string | undefined;
  readonly update: ListingChange;
}) {
  const { t } = useVenuesText();
  const resources = draft.resources;
  const api = useVenuesApi();
  const read = useCallback(
    async (signal: AbortSignal) =>
      draft.placeId
        ? (await api.placeResources(draft.placeId, draft.kind, signal, editingListingId)).resources
        : [],
    [api, draft.placeId, draft.kind, editingListingId],
  );
  const pool = useVenueRead(draft.placeId ? read : null);
  function reuse(index: number, resource: VenueResource) {
    const before = resources[index]?.id;
    update({
      resources: resources.map((item, i) => (i === index ? resource : item)),
      options: draft.options.map((item) =>
        item.resourceId === before
          ? {
              ...item,
              resourceId: resource.id,
              minQuantity: Math.min(item.minQuantity, resource.capacity),
              maxQuantity: Math.min(item.maxQuantity, resource.capacity),
            }
          : item,
      ),
      schedules: draft.schedules.map((item) =>
        item.resourceId === before ? { ...item, resourceId: resource.id } : item,
      ),
    });
  }
  function change(index: number, patch: Partial<VenueResource>) {
    update({
      resources: resources.map((resource, position) =>
        index === position ? { ...resource, ...patch } : resource,
      ),
    });
  }
  function remove(id: string) {
    update({
      resources: resources.filter((item) => item.id !== id),
      options: draft.options.filter((item) => item.resourceId !== id),
      schedules: draft.schedules.filter((item) => item.resourceId !== id),
    });
  }
  return (
    <div className="venues-editor">
      {resources.map((resource, index) => (
        <fieldset key={resource.id}>
          <legend>
            {t("resource")} {index + 1}
          </legend>
          {pool.error ? (
            <button type="button" className="hooma-outline-control" onClick={pool.retry}>
              {t("retry")}
            </button>
          ) : null}
          {pool.value?.length ? (
            <label className="venues-field">
              {t("reuseResource")}
              <select
                value={pool.value.some((item) => item.id === resource.id) ? resource.id : ""}
                onChange={(event) => {
                  const choice = pool.value?.find((item) => item.id === event.currentTarget.value);
                  reuse(index, choice ?? newResource(draft.kind));
                }}
              >
                <option value="">{t("addResource")}</option>
                {pool.value
                  .filter(
                    (item) =>
                      item.id === resource.id || !resources.some((row) => row.id === item.id),
                  )
                  .map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
              </select>
            </label>
          ) : null}
          <label className="venues-field">
            {t("name")}
            <input
              value={resource.name}
              readOnly={pool.value?.some((item) => item.id === resource.id)}
              required
              maxLength={160}
              onChange={(event) => change(index, { name: event.currentTarget.value })}
            />
          </label>
          {pool.value?.some((item) => item.id === resource.id) ? (
            <p>
              {t("capacity")} · {resource.capacity}
            </p>
          ) : (
            <NumberField
              label={t("capacity")}
              value={resource.capacity}
              min={1}
              max={500}
              onChange={(capacity) => change(index, { capacity })}
            />
          )}
          <label className="venues-check">
            <input
              type="checkbox"
              checked={resource.exclusive}
              disabled={pool.value?.some((item) => item.id === resource.id)}
              onChange={(event) => change(index, { exclusive: event.currentTarget.checked })}
            />
            {t("exclusive")}
          </label>
          {resources.length > 1 ? (
            <button
              type="button"
              className="hooma-outline-control"
              onClick={() => remove(resource.id)}
            >
              {t("remove")}
            </button>
          ) : null}
        </fieldset>
      ))}
      <button
        type="button"
        className="hooma-outline-control hooma-action"
        disabled={resources.length >= 24}
        onClick={() => {
          const resource = newResource(draft.kind);
          update({
            resources: [...resources, resource],
            schedules: [...draft.schedules, newSchedule(resource.id)],
          });
        }}
      >
        {t("addResource")}
      </button>
    </div>
  );
}
