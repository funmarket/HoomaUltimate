export interface AvatarDescriptor {
  readonly userId: string;
  readonly mediaId: string;
  readonly objectKey: string;
  readonly contentType: "image/webp";
  readonly sizeBytes: number;
}

export interface AvatarRepository {
  prepare(input: AvatarDescriptor): Promise<void>;
  adopt(input: AvatarDescriptor): Promise<void>;
  current(userId: string, mediaId: string): Promise<AvatarDescriptor | null>;
}
