import type { ReactNode } from "react";
import { CarIcon } from "@hooma/frontend/profile";
import { ProfileVehicleSummary } from "./ProfileVehicleSummary";

export function ProfileDrivePanel({
  children,
  editing = false,
}: {
  children?: ReactNode;
  editing?: boolean;
}) {
  return (
    <section className="profile-driver-entry" aria-label="Drive With HOOMA">
      <header className="profile-panel-heading">
        <CarIcon aria-hidden="true" />
        <div>
          <h2>Drive With HOOMA</h2>
          <p>
            {editing
              ? "Add your vehicle and choose what’s visible to the community."
              : "Your vehicle, your ride status, your community on the move."}
          </p>
        </div>
      </header>
      <div className="profile-drive-details">
        <ProfileVehicleSummary showStatus={!editing} />
        {children}
      </div>
    </section>
  );
}
