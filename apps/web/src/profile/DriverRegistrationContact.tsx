import { RidePhoneVerify } from "@hooma/frontend/profile";
import { ProfileIcon } from "./ProfileArtwork";
import { DRIVER_DISPLAY_POLICY_TEXT } from "./driver-display-policy-text";

/** How accepted passengers reach the driver, and whether they see the Driver Card. */
export function DriverRegistrationContact({
  phone,
  onPhone,
  shared,
  share,
  onShare,
  disabled,
}: {
  readonly phone: string;
  readonly onPhone: (phone: string) => void;
  /** The current display policy is already accepted. */
  readonly shared: boolean;
  readonly share: boolean;
  readonly onShare: (share: boolean) => void;
  readonly disabled: boolean;
}) {
  return (
    <>
      <fieldset className="driver-registration__contact" disabled={disabled}>
        <legend className="visually-hidden">Contact</legend>
        <header className="profile-panel-heading">
          <ProfileIcon name="profile" />
          <div>
            <h3>Your phone number</h3>
            <p>Required. Only passengers you accept can see it.</p>
          </div>
        </header>
        <label>
          Phone number
          <input
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="+216 20 123 456"
            maxLength={32}
            required
            value={phone}
            onChange={(event) => onPhone(event.currentTarget.value)}
          />
        </label>
        {shared ? null : (
          <label className="driver-registration__share">
            <input
              type="checkbox"
              checked={share}
              onChange={(event) => onShare(event.currentTarget.checked)}
            />
            <span>
              <strong>Show my Driver Card to passengers I accept</strong>
              {DRIVER_DISPLAY_POLICY_TEXT}
            </span>
          </label>
        )}
      </fieldset>
      {/* Offered once, here; nothing appears until WhatsApp confirmation is set up. */}
      <RidePhoneVerify reason="driver" showNumber />
    </>
  );
}
