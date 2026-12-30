import assert from "node:assert/strict";
import test from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PickupMatchCard } from "../packages/ui/src/play/PickupMatchCard.js";
import {
  dayRange,
  localDayKey,
  whenLabel,
} from "../packages/frontend/src/events/open-match-days.js";

(globalThis as { React?: typeof React }).React = React;

const base = { title: "9 v 9", dateLabel: "Tue, Dec 29, 08:00 PM", href: "/events/e1" };

test("a day's range holds its first and last minute, in the viewer's zone", () => {
  for (const at of [new Date(2026, 11, 29, 0, 0), new Date(2026, 11, 29, 23, 59)]) {
    const key = localDayKey(at.toISOString());
    assert.equal(key, "2026-12-29");
    const { from, to } = dayRange(key);
    assert.ok(Date.parse(from) <= at.getTime() && at.getTime() < Date.parse(to));
  }
});

test("the date reads Today, Tomorrow, or the weekday and date", () => {
  const now = new Date(2026, 11, 28, 10, 0).getTime();
  const label = (day: number) =>
    whenLabel(new Date(2026, 11, day, 20, 0).toISOString(), "en", "Today", "Tomorrow", now);
  assert.equal(label(28).day, "Today · Mon, Dec 28");
  assert.equal(label(29).day, "Tomorrow · Tue, Dec 29");
  assert.equal(label(30).day, "Wed, Dec 30");
  assert.match(label(30).time, /08:00/);
});

test("the organiser is a photo button beside the card link, not inside it", () => {
  const html = renderToStaticMarkup(
    createElement(PickupMatchCard, {
      ...base,
      when: { day: "Tomorrow · Tue, Dec 29", time: "08:00 PM" },
      organiser: {
        label: "Organised by",
        name: "Sami Trabelsi",
        avatar: createElement("img", { alt: "", src: "/a.jpg" }),
        onOpen: () => undefined,
      },
    }),
  );
  assert.match(html, /<\/a><button[^>]*aria-label="Organised by Sami Trabelsi"/);
  assert.match(html, /Organised by<\/span>/);
  assert.equal(html.match(/Sami Trabelsi/g)?.length, 1, "the name is never written on the card");
  assert.doesNotMatch(html, /pitch-mark/);
  assert.match(html, /pickup-match-card-frame--aligned/);
  assert.match(html, /pickup-match-card-meta__date-lead/);
  assert.match(html, /Tomorrow · Tue, Dec 29<\/strong><\/span><time>08:00 PM<\/time>/);
  assert.doesNotMatch(html, /Tue, Dec 29, 08:00 PM/);
});

test("without the new details the card is as before", () => {
  const html = renderToStaticMarkup(createElement(PickupMatchCard, base));
  assert.match(html, /^<a class="pickup-match-card-pro" href="\/events\/e1">/);
  assert.match(html, /pitch-mark/);
  assert.match(html, /Tue, Dec 29, 08:00 PM<\/span>/);
  assert.doesNotMatch(html, /<button/);
});

const listed = { ...base, when: { day: "Fri, Jan 1", time: "06:00 PM" } };

test("a listed game shows its count on the card with a bar filled from the real numbers", () => {
  const html = renderToStaticMarkup(
    createElement(PickupMatchCard, { ...listed, goingCount: 15, capacity: 22 }),
  );
  assert.match(html, /class="pickup-match-card-attendance"/);
  assert.match(html, /pickup-match-card-attendance__fill" style="width:68\.18%"/);
  assert.doesNotMatch(html, /pickup-match-card-meta__going/);
});

test("the bar stays within the track and needs a known capacity", () => {
  const render = (goingCount: number, capacity: number | null) =>
    renderToStaticMarkup(createElement(PickupMatchCard, { ...listed, goingCount, capacity }));
  assert.match(render(25, 22), /style="width:100\.00%"/);
  assert.match(render(0, 22), /style="width:0\.00%"/);
  for (const capacity of [null, 0]) {
    const html = render(7, capacity);
    assert.match(html, /pickup-match-card-meta__count">7</);
    assert.doesNotMatch(html, /attendance__track/);
  }
});

test("a numbered size is marked so the badge keeps its small v", () => {
  const badge = (format: string) =>
    renderToStaticMarkup(createElement(PickupMatchCard, { ...listed, format }));
  assert.match(badge("5 v 5"), /pickup-match-card-format--numbers">5 v 5</);
  assert.doesNotMatch(badge("Organizer"), /format--numbers/);
});
