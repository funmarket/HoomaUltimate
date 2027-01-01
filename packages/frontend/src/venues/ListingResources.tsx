import type { VenueListingInput, VenueResource } from "@hooma/contracts/venues";
import type { ListingChange } from "./ListingCapabilities";
import { newResource, newSchedule } from "./ListingOfferEditor";
import { Plus, Lock, Trash2 } from "lucide-react";
import { PlaySwitch } from "../events/PlaySwitch";
import { VenueQuantityControl } from "./VenueQuantityControl";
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
    <div className="venues-resources">
      {pool.error ? (
        <button type="button" className="hooma-touch-action" onClick={pool.retry}>
          {t("retry")}
        </button>
      ) : null}
      {resources.map((resource, index) => {
        const shared = Boolean(pool.value?.some((item) => item.id === resource.id));
        const locked = shared || pool.loading || Boolean(pool.error);
        const reusable = (pool.value ?? []).filter(
          (item) => item.id === resource.id || !resources.some((row) => row.id === item.id),
        );
        return (
          <section
            className="venues-resource"
            key={resource.id}
            aria-label={t("resource") + " " + (index + 1)}
          >
            <header className="venues-resource__header">
              <div>
                <small>
                  {t("resource")} {index + 1}
                </small>
                <h2 dir="auto">{resource.name || t("addResource")}</h2>
              </div>
              {shared ? <Lock size={20} aria-hidden="true" /> : null}
              {resources.length > 1 ? (
                <button
                  type="button"
                  className="hooma-touch-action hooma-touch-action--danger"
                  aria-label={t("remove") + " " + (resource.name || index + 1)}
                  onClick={() => remove(resource.id)}
                >
                  <Trash2 size={18} aria-hidden="true" />
                </button>
              ) : null}
            </header>
            {reusable.length ? (
              <label className="hooma-touch-field">
                {t("reuseResource")}
                <select
                  value={shared ? resource.id : ""}
                  onChange={(event) => {
                    const choice = reusable.find((item) => item.id === event.currentTarget.value);
                    reuse(index, choice ?? newResource(draft.kind));
                  }}
                >
                  <option value="">{t("addResource")}</option>
                  {reusable.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <label className="hooma-touch-field">
              {t("name")}
              <input
                value={resource.name}
                readOnly={locked}
                required
                maxLength={160}
                onChange={(event) => change(index, { name: event.currentTarget.value })}
              />
            </label>
            {locked ? (
              <div className="venues-resource__fact">
                <span>{t("capacity")}</span>
                <strong>{resource.capacity}</strong>
              </div>
            ) : (
              <VenueQuantityControl
                label={t("capacity")}
                value={resource.capacity}
                min={1}
                max={500}
                onChange={(capacity) => change(index, { capacity })}
              />
            )}
            <PlaySwitch
              name={"exclusive-" + resource.id}
              label={t("exclusive")}
              checked={resource.exclusive}
              disabled={locked}
              onChange={(exclusive) => change(index, { exclusive })}
            />
          </section>
        );
      })}
      <button
        type="button"
        className="hooma-touch-action venues-resource__add"
        disabled={resources.length >= 24}
        onClick={() => {
          const resource = newResource(draft.kind);
          update({
            resources: [...resources, resource],
            schedules: [...draft.schedules, newSchedule(resource.id)],
          });
        }}
      >
        <Plus size={20} aria-hidden="true" />
        {t("addResource")}
      </button>
    </div>
  );
}
