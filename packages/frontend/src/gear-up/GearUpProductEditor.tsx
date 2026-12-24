import { useState, type FormEvent } from "react";
import { ATHLETES_SPORTS, type AthletesSport } from "@hooma/contracts/athletes";
import { SUPPORTED_CASH_CURRENCIES } from "@hooma/contracts/money";
import {
  GEAR_UP_PRODUCT_CATEGORIES,
  GEAR_UP_PRODUCT_CATEGORY_LABELS,
  type GearUpProduct,
  type GearUpProductCategory,
  type GearUpProductCreateInput,
} from "@hooma/contracts/gear-up";
import type { createGearUpApi } from "./api";
import { GearUpProductPhotos } from "./GearUpProductPhotos";
import { GEAR_UP_SPORT_LABELS } from "./presentation";

type GearUpApi = ReturnType<typeof createGearUpApi>;
// Currency is optional: an unpriced product needs none and the contract supplies its own default.
type ProductInput = Omit<GearUpProductCreateInput, "currency"> & { currency?: string };

/** Add (product = null) or edit one product; photos unlock once the product exists. */
export function GearUpProductEditor(props: {
  readonly api: GearUpApi;
  readonly placeId: string;
  readonly product: GearUpProduct | null;
  readonly imageLimit: number;
  readonly onSaved: (product: GearUpProduct) => void;
  readonly onPhotosChanged: () => void;
  readonly onClose: () => void;
}) {
  const { api, placeId, imageLimit } = props;
  const [saved, setSaved] = useState<GearUpProduct | null>(props.product);
  const [title, setTitle] = useState(props.product?.title ?? "");
  const [brand, setBrand] = useState(props.product?.brand ?? "");
  const [description, setDescription] = useState(props.product?.description ?? "");
  const [sports, setSports] = useState<AthletesSport[]>([...(props.product?.sports ?? [])]);
  const [category, setCategory] = useState<GearUpProductCategory>(
    props.product?.category ?? GEAR_UP_PRODUCT_CATEGORIES[0],
  );
  const [price, setPrice] = useState(
    props.product?.price != null ? String(props.product.price) : "",
  );
  const [currency, setCurrency] = useState(props.product?.currency ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function toggleSport(sport: AthletesSport) {
    setSports((current) =>
      current.includes(sport) ? current.filter((entry) => entry !== sport) : [...current, sport],
    );
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!sports.length) {
      setError("Choose at least one sport.");
      return;
    }
    const parsedPrice = price.trim() === "" ? null : Number(price);
    if (parsedPrice !== null && (!Number.isFinite(parsedPrice) || parsedPrice < 0)) {
      setError("Enter a valid price or leave it empty.");
      return;
    }
    if (parsedPrice !== null && !currency) {
      setError("Choose the currency for the price.");
      return;
    }
    const input: ProductInput = {
      title: title.trim(),
      brand: brand.trim() || null,
      description: description.trim(),
      sports,
      category,
      price: parsedPrice,
      ...(currency ? { currency } : {}),
    };
    setBusy(true);
    setError("");
    try {
      const result = saved
        ? await api.updateProduct(placeId, saved.id, input)
        : await api.createProduct(placeId, input);
      setSaved(result);
      props.onSaved(result);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to save product");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="hooma-form gear-up-manage-editor" onSubmit={(event) => void submit(event)}>
      <h2>{saved ? "Edit product" : "Add product"}</h2>
      <label className="hooma-field">
        <span>Title *</span>
        <input value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={160} />
      </label>
      <label className="hooma-field">
        <span>Description *</span>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          required
          maxLength={2000}
          rows={4}
        />
      </label>
      <label className="hooma-field">
        <span>Category *</span>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value as GearUpProductCategory)}
        >
          {GEAR_UP_PRODUCT_CATEGORIES.map((value) => (
            <option key={value} value={value}>
              {GEAR_UP_PRODUCT_CATEGORY_LABELS[value]}
            </option>
          ))}
        </select>
      </label>
      <fieldset className="gear-up-filter-group">
        <legend>Sports *</legend>
        <div className="gear-up-filter-rail">
          {ATHLETES_SPORTS.map((sport) => (
            <button
              key={sport}
              type="button"
              className={sports.includes(sport) ? "gear-up-chip is-active" : "gear-up-chip"}
              aria-pressed={sports.includes(sport)}
              onClick={() => toggleSport(sport)}
            >
              {GEAR_UP_SPORT_LABELS[sport]}
            </button>
          ))}
        </div>
      </fieldset>
      <details
        className="gear-up-manage-editor__optional"
        open={Boolean(props.product?.brand || props.product?.price != null)}
      >
        <summary>Optional product details</summary>
        <label className="hooma-field">
          <span>Brand</span>
          <input value={brand} onChange={(e) => setBrand(e.target.value)} maxLength={120} />
        </label>
        <div className="gear-up-manage-editor__price">
          <label className="hooma-field">
            <span>Price</span>
            <input
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
            />
          </label>
          <label className="hooma-field">
            <span>Currency</span>
            <select value={currency} onChange={(e) => setCurrency(e.target.value)}>
              <option value="">{price.trim() ? "Select" : "—"}</option>
              {/* A currency stored before this list existed stays selectable and unchanged. */}
              {currency && !(SUPPORTED_CASH_CURRENCIES as readonly string[]).includes(currency) ? (
                <option value={currency}>{currency}</option>
              ) : null}
              {SUPPORTED_CASH_CURRENCIES.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </label>
        </div>
      </details>
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="gear-up-manage-editor__actions">
        <button type="submit" className="gear-up-chip is-active" disabled={busy}>
          {busy ? "Saving…" : saved ? "Save changes" : "Create product"}
        </button>
        <button type="button" className="gear-up-chip" onClick={props.onClose}>
          {saved ? "Done" : "Cancel"}
        </button>
      </div>
      {saved ? (
        <GearUpProductPhotos
          api={api}
          placeId={placeId}
          productId={saved.id}
          imageLimit={imageLimit}
          onChanged={props.onPhotosChanged}
        />
      ) : (
        <p className="muted">Create the product to add photos.</p>
      )}
    </form>
  );
}
