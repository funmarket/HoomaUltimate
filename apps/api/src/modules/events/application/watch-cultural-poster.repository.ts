export interface WatchCulturalPosterDescriptor {
  readonly eventId: string;
  readonly mediaId: string;
  readonly objectKey: string;
  readonly contentType: "image/webp";
  readonly sizeBytes: number;
}

export interface WatchCulturalPosterRepository {
  prepare(input: WatchCulturalPosterDescriptor): Promise<void>;
  adopt(input: WatchCulturalPosterDescriptor): Promise<void>;
  current(eventId: string, mediaId: string): Promise<WatchCulturalPosterDescriptor | null>;
  remove(eventId: string): Promise<boolean>;
}
