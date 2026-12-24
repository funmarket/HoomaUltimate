import { HoomaBackIcon } from "@hooma/ui/shell";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  GEAR_UP_PRODUCT_CATEGORY_LABELS,
  type GearUpProduct,
  type ManagedGearUpShop,
} from "@hooma/contracts/gear-up";
import { useHoomaFrontend } from "../context";
import { HoomaApiError } from "../http";
import { createGearUpApi } from "./api";
import { GearUpProductEditor } from "./GearUpProductEditor";
import { GEAR_UP_SPORT_LABELS, priceLabel } from "./presentation";

// `generation` is the page context the editor was opened in; later callbacks from it are checked.
type Editing = { readonly product: GearUpProduct | null; readonly generation: number } | null;

/** Owner product management; the server's `canManage` check is the only authority. */
export function GearUpProductManagePage({ placeId }: { readonly placeId: string }) {
  const { transport, protectedError, authenticationHref } = useHoomaFrontend();
  const api = useMemo(() => createGearUpApi(transport), [transport]);
  const [shop, setShop] = useState<ManagedGearUpShop | null>(null);
  const [products, setProducts] = useState<GearUpProduct[]>([]);
  const [covers, setCovers] = useState<Record<string, string>>({});
  const [imageLimit, setImageLimit] = useState(1);
  const [editing, setEditing] = useState<Editing>(null);
  const [loading, setLoading] = useState(true);
  const [denied, setDenied] = useState(false);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState("");
  // Bumped whenever the shop or the authorization context changes; older responses are dropped.
  const generation = useRef(0);

  const loadProducts = useCallback(async () => {
    const current = generation.current;
    const list = await api.listManagedProducts(placeId);
    if (current !== generation.current) return;
    setProducts(list);
    const delivered = await Promise.all(
      list.map(async (product) => {
        if (!product.coverImageId) return [product.id, ""] as const;
        try {
          const image = await api.managedImageDelivery(placeId, product.id, product.coverImageId);
          return [product.id, image.contentUrl] as const;
        } catch {
          return [product.id, ""] as const;
        }
      }),
    );
    if (current !== generation.current) return;
    setCovers(Object.fromEntries(delivered.filter((entry) => entry[1])));
  }, [api, placeId]);

  // After a photo change the list is refreshed; a failure must be visible, and covers that may be
  // outdated are not shown as if current.
  const refreshAfterPhotoChange = useCallback(
    (origin: number) => {
      if (origin !== generation.current) return;
      void loadProducts().catch(() => {
        if (origin !== generation.current) return;
        setCovers({});
        setError(
          "Photos were saved, but the product list could not be refreshed. Reload to see it.",
        );
      });
    },
    [loadProducts],
  );

  useEffect(() => {
    generation.current += 1;
    const current = generation.current;
    const active = () => current === generation.current;
    setShop(null);
    setProducts([]);
    setCovers({});
    setEditing(null);
    setBusyId("");
    setLoading(true);
    setError("");
    setDenied(false);
    void Promise.all([api.getManagedShop(placeId), api.settings()])
      .then(async ([managed, settings]) => {
        if (!active()) return;
        setShop(managed);
        setImageLimit(settings.productImageLimit);
        await loadProducts();
      })
      .catch((reason) => {
        if (!active()) return;
        if (reason instanceof HoomaApiError && [401, 403, 404].includes(reason.status)) {
          setDenied(true);
        } else {
          setError(protectedError(reason, "Unable to load your products"));
        }
      })
      .finally(() => {
        if (active()) setLoading(false);
      });
    return () => {
      generation.current += 1;
    };
  }, [api, loadProducts, placeId, protectedError]);

  async function act(product: GearUpProduct, action: () => Promise<GearUpProduct>) {
    const current = generation.current;
    setBusyId(product.id);
    setError("");
    try {
      const updated = await action();
      if (current !== generation.current) return;
      setProducts((current) => current.map((item) => (item.id === updated.id ? updated : item)));
    } catch (reason) {
      if (current === generation.current)
        setError(protectedError(reason, "Unable to update product"));
    } finally {
      if (current === generation.current) setBusyId("");
    }
  }

  const backHref = `/athletes/gear-up/shops/${encodeURIComponent(placeId)}`;

  if (loading)
    return (
      <div className="hooma-lane--content">
        <p className="status">Loading your products…</p>
      </div>
    );

  if (denied || !shop) {
    const signIn = authenticationHref(`${backHref}/manage`);
    return (
      <div className="hooma-lane--content">
        <section className="gear-up-empty-state">
          <h2>You can’t manage this shop</h2>
          <p>Only the owner of this Gear Up shop can manage its products.</p>
          <div className="gear-up-empty-state__actions">
            <a href={backHref}>Back to shop</a>
            {signIn ? <a href={signIn}>Sign in</a> : null}
          </div>
        </section>
        {error ? <p className="error">{error}</p> : null}
      </div>
    );
  }

  return (
    <section className="gear-up-manage">
      <div className="hooma-lane--content">
        <a className="hooma-back-link" href={backHref}>
          <HoomaBackIcon />
          {shop.place.name}
        </a>
        <header className="gear-up-manage__header">
          <div>
            <h1>Manage products</h1>
            <p className="muted">
              {products.length} {products.length === 1 ? "product" : "products"}
            </p>
          </div>
          {!editing ? (
            <button
              type="button"
              className="gear-up-chip is-active"
              onClick={() => setEditing({ product: null, generation: generation.current })}
            >
              Add product
            </button>
          ) : null}
        </header>
        {error ? (
          <p className="error" role="alert">
            {error}
          </p>
        ) : null}

        {editing ? (
          <GearUpProductEditor
            key={editing.product?.id ?? "new"}
            api={api}
            placeId={placeId}
            product={editing.product}
            imageLimit={imageLimit}
            onSaved={(saved) => {
              if (editing.generation !== generation.current) return;
              setProducts((current) =>
                current.some((item) => item.id === saved.id)
                  ? current.map((item) => (item.id === saved.id ? saved : item))
                  : [saved, ...current],
              );
            }}
            onPhotosChanged={() => refreshAfterPhotoChange(editing.generation)}
            onClose={() => setEditing(null)}
          />
        ) : products.length ? (
          <ul className="gear-up-manage__list">
            {products.map((product) => {
              const archived = Boolean(product.archivedAt);
              const busy = busyId === product.id;
              return (
                <li
                  key={product.id}
                  className={archived ? "gear-up-manage__row is-archived" : "gear-up-manage__row"}
                >
                  <div className="gear-up-manage__thumb">
                    {covers[product.id] ? (
                      <img src={covers[product.id]} alt="" />
                    ) : (
                      <span>HOOMA</span>
                    )}
                  </div>
                  <div className="gear-up-manage__body">
                    <strong>{product.title}</strong>
                    <small>
                      {[
                        product.brand,
                        GEAR_UP_PRODUCT_CATEGORY_LABELS[product.category],
                        product.sports.map((sport) => GEAR_UP_SPORT_LABELS[sport]).join(", "),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </small>
                    <span className="gear-up-manage__meta">
                      {priceLabel(product)}
                      {archived ? <em> · Archived</em> : null}
                      {product.featuredAt && !archived ? <em> · Featured</em> : null}
                    </span>
                  </div>
                  <div className="gear-up-manage__actions">
                    <button
                      type="button"
                      className="gear-up-text-action"
                      disabled={busy}
                      onClick={() => setEditing({ product, generation: generation.current })}
                    >
                      Edit
                    </button>
                    {!archived ? (
                      <button
                        type="button"
                        className="gear-up-text-action"
                        disabled={busy}
                        onClick={() =>
                          void act(product, () =>
                            product.featuredAt
                              ? api.unfeatureProduct(placeId, product.id)
                              : api.featureProduct(placeId, product.id),
                          )
                        }
                      >
                        {product.featuredAt ? "Unfeature" : "Feature"}
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="gear-up-text-action"
                      disabled={busy}
                      onClick={() =>
                        void act(product, () =>
                          archived
                            ? api.restoreProduct(placeId, product.id)
                            : api.archiveProduct(placeId, product.id),
                        )
                      }
                    >
                      {archived ? "Restore" : "Archive"}
                    </button>
                    {!archived ? (
                      <a
                        className="gear-up-text-action"
                        href={`/athletes/gear-up/products/${product.id}`}
                      >
                        View
                      </a>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <section className="gear-up-empty-state">
            <h2>No products yet</h2>
            <p>Add your first product so customers can find it in Gear Up.</p>
          </section>
        )}
      </div>
    </section>
  );
}
