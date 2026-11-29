export type WatchMatchLogoSlot = "teamOne" | "teamTwo";

export interface WatchMatchLogoDescriptor {
  readonly eventId: string;
  readonly slot: WatchMatchLogoSlot;
  readonly mediaId: string;
  readonly objectKey: string;
  readonly contentType: "image/webp";
  readonly sizeBytes: number;
}

export interface WatchMatchLogoRepository {
  prepare(input: WatchMatchLogoDescriptor): Promise<void>;
  adopt(input: WatchMatchLogoDescriptor): Promise<void>;
  current(
    eventId: string,
    slot: WatchMatchLogoSlot,
    mediaId: string,
  ): Promise<WatchMatchLogoDescriptor | null>;
  remove(eventId: string, slot: WatchMatchLogoSlot): Promise<boolean>;
}
