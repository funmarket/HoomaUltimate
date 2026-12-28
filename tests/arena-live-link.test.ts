import assert from "node:assert/strict";
import test from "node:test";
import { parseStreamLink, streamLinkAddress } from "../packages/contracts/src/arena-live.ts";

const youtube = { provider: "YOUTUBE", ref: "dQw4w9WgXcQ" };

test("a YouTube video or live link is read down to its video id", () => {
  for (const link of [
    "https://youtu.be/dQw4w9WgXcQ?si=share",
    "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1",
    "https://m.youtube.com/live/dQw4w9WgXcQ",
    "  https://youtube.com/shorts/dQw4w9WgXcQ  ",
  ]) {
    assert.deepEqual(parseStreamLink(link), youtube, link);
  }
});

test("a Twitch channel link is read down to the channel name", () => {
  assert.deepEqual(parseStreamLink("https://www.twitch.tv/Some_Name"), {
    provider: "TWITCH",
    ref: "some_name",
  });
});

test("a Kick channel link is read down to the channel name, and can be named again", () => {
  const link = { provider: "KICK" as const, ref: "some-name_1" };
  assert.deepEqual(parseStreamLink("https://kick.com/Some-Name_1"), link);
  assert.deepEqual(parseStreamLink(streamLinkAddress(link)), link);
});

test("anything that is not one video or one channel is refused", () => {
  for (const link of [
    "https://www.youtube.com/@someone",
    "https://www.youtube.com/watch?v=short",
    "http://youtu.be/dQw4w9WgXcQ",
    "https://youtube.com.example.org/watch?v=dQw4w9WgXcQ",
    "https://name:secret@youtu.be/dQw4w9WgXcQ",
    "https://youtu.be:8443/dQw4w9WgXcQ",
    "https://www.twitch.tv/videos/123456",
    "https://www.twitch.tv/directory",
    "https://vimeo.com/123",
    "https://kick.com/browse",
    "https://kick.com/someone/videos/1",
    "https://kick.com.example.org/someone",
    "http://kick.com/someone",
    "javascript:alert(1)",
    "not a link",
    "",
  ]) {
    assert.equal(parseStreamLink(link), null, link);
  }
});
