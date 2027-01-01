import assert from "node:assert/strict";
import test from "node:test";
import { PlaceMediaService } from "../apps/api/src/modules/places/application/place-media.service.js";

function dependencies({
  admin = false,
  owner = true,
  fan = false,
  count = 0,
}: {
  admin?: boolean;
  owner?: boolean;
  fan?: boolean;
  count?: number;
} = {}) {
  const images: Array<{
    id: string;
    imageUrl: string;
    objectKey: string | null;
    sortOrder: number;
  }> = Array.from({ length: count }, (_, index) => ({
    id: `existing-${index}`,
    imageUrl: `https://images.example.com/${index}.webp`,
    objectKey: null,
    sortOrder: index,
  }));
  const calls = { puts: [] as string[] };
  const places = {
    getApproved: async () => ({ id: "place-1" }),
    hasVerifiedOwnership: async () => owner,
    ownerMediaImageLimit: async () => (owner ? 3 : null),
    canContributePendingPitchMedia: async () => fan,
    getImage: async (_placeId: string, imageId: string) =>
      images.find((image) => image.id === imageId) ?? null,
    addImage: async (_placeId: string, imageId: string, imageUrl: string, maxImages: number) => {
      if (images.length >= maxImages) throw new Error("PLACE_IMAGE_LIMIT_REACHED");
      const image = { id: imageId, imageUrl, objectKey: null, sortOrder: images.length };
      images.push(image);
      return image;
    },
    prepareImageUpload: async () => undefined,
    addPreparedImage: async (
      placeId: string,
      imageId: string,
      objectKey: string,
      maxImages: number,
    ) => {
      const image = await places.addImage(
        placeId,
        imageId,
        `/api/public/v1/places/${placeId}/images/${imageId}/content`,
        maxImages,
      );
      image.objectKey = objectKey;
      return image;
    },
    replaceImage: async (_placeId: string, oldId: string, newId: string, url: string) => {
      const index = images.findIndex((image) => image.id === oldId);
      if (index < 0) throw new Error("PLACE_IMAGE_STALE");
      const image = {
        id: newId,
        imageUrl: url,
        objectKey: null,
        sortOrder: images[index]!.sortOrder,
      };
      images[index] = image;
      return image;
    },
    deleteImage: async () => null,
    reorderImages: async () => images,
  };
  const storage = {
    put: async (key: string) => {
      calls.puts.push(key);
      return { key, contentType: "image/webp", sizeBytes: 3 };
    },
    get: async () => {
      throw new Error("unused");
    },
    remove: async () => undefined,
    createReadUrl: async (key: string) => `https://signed.example.com/${key}`,
  };
  const service = new PlaceMediaService(
    places as never,
    { isPlatformAdmin: async () => admin } as never,
    { resolve: async (value: string) => value } as never,
    storage as never,
    {
      process: async () => ({
        profile: "PHOTO_STANDARD" as const,
        source: { contentType: "image/jpeg" as const, widthPx: 1, heightPx: 1 },
        selectedVariants: ["master" as const],
        variants: [
          {
            variant: "master" as const,
            body: new Uint8Array([1, 2, 3]),
            contentType: "image/webp" as const,
            sizeBytes: 3,
            widthPx: 1,
            heightPx: 1,
          },
        ],
      }),
    },
    "development",
  );
  return { service, images, calls };
}

test("verified owner accepts photos 1-3 and rejects the fourth", async () => {
  const { service, images } = dependencies({ owner: true, count: 2 });
  await service.addExternal("owner-1", "place-1", {
    url: "https://images.example.com/three.webp",
  });
  assert.equal(images.length, 3);
  await assert.rejects(
    () =>
      service.addExternal("owner-1", "place-1", {
        url: "https://images.example.com/four.webp",
      }),
    (error: unknown) => (error as { code?: string }).code === "PLACE_IMAGE_LIMIT_REACHED",
  );
});

test("App Admin may extend the same canonical gallery to six but not seven", async () => {
  const { service, images } = dependencies({ admin: true, owner: false, count: 5 });
  await service.addExternal("admin-1", "place-1", {
    url: "https://images.example.com/six.webp",
  });
  assert.equal(images.length, 6);
  await assert.rejects(
    () =>
      service.addExternal("admin-1", "place-1", {
        url: "https://images.example.com/seven.webp",
      }),
    (error: unknown) => (error as { code?: string }).code === "PLACE_IMAGE_LIMIT_REACHED",
  );
});

test("managed upload and external URL both create canonical gallery entries", async () => {
  const { service, images, calls } = dependencies();
  await service.addExternal("owner-1", "place-1", {
    url: "https://cdn.example.com/pitch.webp",
  });
  await service.addUpload("owner-1", "place-1", {
    contentType: "image/jpeg",
    body: new Uint8Array([9, 8, 7]),
  });
  assert.equal(images.length, 2);
  assert.equal(images[0]?.imageUrl, "https://cdn.example.com/pitch.webp");
  assert.match(
    images[1]?.imageUrl ?? "",
    /^\/api\/public\/v1\/places\/place-1\/images\/.+\/content$/,
  );
  assert.equal(calls.puts.length, 1);
  assert.match(
    calls.puts[0] ?? "",
    /^development\/media\/v1\/place-photo\/place-1\/.+\/master\.webp$/,
  );
});

test("owner and App Admin can replace at quota without changing count or cover", async () => {
  for (const [count, admin] of [
    [3, false],
    [6, true],
  ] as const) {
    const { service, images } = dependencies({ count, admin, owner: !admin });
    const old = images[0]!;
    const replacement = await service.replaceExternal("actor", "place-1", old.id, {
      url: "https://cdn.example.com/replacement.webp",
    });
    assert.equal(images.length, count);
    assert.notEqual(replacement.id, old.id);
    assert.equal(images[0]?.id, replacement.id);
    assert.equal(replacement.sortOrder, 0);
    await assert.rejects(
      () =>
        service.replaceExternal("actor", "place-1", old.id, {
          url: "https://cdn.example.com/stale.webp",
        }),
      (error: unknown) => (error as { code?: string }).code === "PLACE_IMAGE_STALE",
    );
  }
});

test("replacement supports managed and external sources in historical galleries", async () => {
  const { service, images, calls } = dependencies({ count: 7 });
  const original = images[1]!;
  const managed = await service.replaceUpload("owner", "place-1", original.id, {
    contentType: "image/png",
    body: new Uint8Array([1, 2, 3]),
  });
  assert.equal(images.length, 7);
  assert.equal(managed.sortOrder, 1);
  assert.match(managed.imageUrl, /\/api\/public\/v1\/places\/place-1\/images\//);
  assert.equal(calls.puts.length, 1);
  const external = await service.replaceExternal("owner", "place-1", managed.id, {
    url: "https://images.example.com/new.webp",
  });
  assert.equal(external.sortOrder, 1);
  assert.equal(images.length, 7);
});

test("unauthorized replacement cannot upload", async () => {
  const { service, images, calls } = dependencies({ owner: false, count: 3 });
  await assert.rejects(
    () =>
      service.replaceUpload("outsider", "place-1", images[0]!.id, {
        contentType: "image/png",
        body: new Uint8Array([1]),
      }),
    (error: unknown) => (error as { code?: string }).code === "PLACE_IMAGE_MANAGE_FORBIDDEN",
  );
  assert.equal(calls.puts.length, 0);
});

test("pending Fan Pitch contributor can add uploads and order but cannot replace or delete", async () => {
  const { service, images } = dependencies({ owner: false, fan: true, count: 3 });
  const photo = await service.addUpload("fan", "place-1", {
    contentType: "image/jpeg",
    body: new Uint8Array([1, 2, 3]),
  });
  assert.equal(images.length, 4);
  await service.reorder("fan", "place-1", { imageIds: images.map((image) => image.id) });
  await assert.rejects(
    () =>
      service.addUpload("fan", "place-1", {
        contentType: "image/jpeg",
        body: new Uint8Array([1, 2, 3]),
      }),
    /4-photo limit/,
  );
  await assert.rejects(() => service.delete("fan", "place-1", photo.id), /access required/);
  await assert.rejects(
    () =>
      service.replaceUpload("fan", "place-1", photo.id, {
        contentType: "image/jpeg",
        body: new Uint8Array([1, 2, 3]),
      }),
    /access required/,
  );
  const outsider = dependencies({ owner: false });
  await assert.rejects(
    () =>
      outsider.service.addUpload("outsider", "place-1", {
        contentType: "image/jpeg",
        body: new Uint8Array([1, 2, 3]),
      }),
    /access required/,
  );
});
