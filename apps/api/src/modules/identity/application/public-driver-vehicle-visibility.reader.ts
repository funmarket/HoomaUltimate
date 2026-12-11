export interface PublicDriverVehicleVisibilityReader {
  forUsername(username: string): Promise<{
    readonly userId: string;
    readonly showStatus: boolean;
    readonly showVehicle: boolean;
  } | null>;
}
