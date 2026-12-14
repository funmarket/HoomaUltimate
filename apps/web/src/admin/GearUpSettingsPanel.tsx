import { useEffect, useState, type FormEvent } from "react";
import type { createPlatformAdminApi } from "@hooma/frontend/admin";

/** The Gear Up product-photo limit; the server owns the value and validates every change. */
export function GearUpSettingsPanel({
  adminApi,
}: {
  readonly adminApi: ReturnType<typeof createPlatformAdminApi>;
}) {
  const [limit, setLimit] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void adminApi
      .gearUpSettings()
      .then((settings) => {
        if (active) setLimit(settings.productImageLimit);
      })
      .catch(() => {
        if (active) setError("Gear Up settings are unavailable.");
      });
    return () => {
      active = false;
    };
  }, [adminApi]);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (limit === null || saving) return;
    setSaving(true);
    setMessage("");
    setError("");
    try {
      const saved = await adminApi.updateGearUpSettings({ productImageLimit: limit });
      setLimit(saved.productImageLimit);
      setMessage("Setting saved.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to save the setting");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="admin-panel" aria-label="Gear Up settings">
      <div className="section-heading admin-toolbar">
        <div>
          <p className="eyebrow">GEAR UP</p>
          <h2>Product photo limit</h2>
        </div>
      </div>
      <form className="admin-gear-up-settings" onSubmit={(event) => void save(event)}>
        <label>
          <span>Photos per product (1–10)</span>
          <input
            type="number"
            min={1}
            max={10}
            step={1}
            value={limit ?? ""}
            disabled={limit === null || saving}
            onChange={(event) => setLimit(Number(event.target.value))}
          />
        </label>
        <button className="admin-primary-action" type="submit" disabled={limit === null || saving}>
          {saving ? "Saving…" : "Save"}
        </button>
      </form>
      {message ? <p className="muted">{message}</p> : null}
      {error ? <p className="error">{error}</p> : null}
    </section>
  );
}
