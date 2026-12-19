import type { HoomaGPreset } from "@hooma/contracts/whistle";

export interface WhistleTransientStore {
  putBody(whistleId: string, body: string, expiresAt: Date, hoomaG?: HoomaGPreset): Promise<void>;
  getBodies(whistleIds: readonly string[]): Promise<ReadonlyMap<string, string>>;
  getMessages?(
    ids: readonly string[],
  ): Promise<ReadonlyMap<string, { body: string; hoomaG?: HoomaGPreset }>>;
  extendBodies(whistleIds: readonly string[], expiresAt: Date): Promise<readonly string[]>;
  deleteBody(whistleId: string): Promise<void>;
}
