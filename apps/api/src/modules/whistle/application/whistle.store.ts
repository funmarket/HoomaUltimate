export interface WhistleTransientStore {
  putBody(whistleId: string, body: string, expiresAt: Date): Promise<void>;
  getBodies(whistleIds: readonly string[]): Promise<ReadonlyMap<string, string>>;
  extendBodies(whistleIds: readonly string[], expiresAt: Date): Promise<readonly string[]>;
  deleteBody(whistleId: string): Promise<void>;
}
