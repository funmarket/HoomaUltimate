export interface RideDriverProfilePhoto {
  readonly mediaId: string;
  readonly objectKey: string;
  readonly contentType: "image/webp";
  readonly sizeBytes: number;
}

export interface RideDriverProfileRecord {
  readonly userId: string;
  readonly vehicleMake: string;
  readonly vehicleModel: string;
  readonly vehicleYear: number | null;
  readonly vehicleColor: string | null;
  readonly photo: RideDriverProfilePhoto | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface RideDriverProfileRepository {
  get(userId: string): Promise<RideDriverProfileRecord | null>;
  saveVehicle(input: {
    readonly userId: string;
    readonly vehicleMake: string;
    readonly vehicleModel: string;
    readonly vehicleYear: number | null;
    readonly vehicleColor: string | null;
  }): Promise<RideDriverProfileRecord>;
  preparePhotoUpload(userId: string, mediaId: string, objectKey: string): Promise<void>;
  adoptPhotoUpload(input: {
    readonly userId: string;
    readonly mediaId: string;
    readonly objectKey: string;
    readonly sizeBytes: number;
  }): Promise<RideDriverProfileRecord | null>;
  deletePhoto(userId: string): Promise<boolean>;
  deleteVehicle(userId: string): Promise<boolean>;
  hasQualifyingDriverActivity(userId: string): Promise<boolean>;
}

export interface RideDriverProfileAccessReader {
  forPublicUsername(username: string): Promise<{
    readonly userId: string;
    readonly showStatus: boolean;
    readonly showVehicle: boolean;
  } | null>;
}
