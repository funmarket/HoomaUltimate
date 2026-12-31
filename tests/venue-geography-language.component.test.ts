import assert from "node:assert/strict";
import test from "node:test";
import { openFlowDom } from "./helpers/flow-dom";

test("shared venue location controls load Arabic on a cold Play route", async () => {
  const { React, rtl } = await openFlowDom(() => ({}));
  const i18n = await import("@hooma/ui/i18n");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context");
  const { PlayManualVenueFields } =
    await import("../packages/frontend/src/events/PlayManualVenueFields");
  try {
    await i18n.setInterfaceProduct("play");
    await i18n.changeInterfaceLanguage("ar", { explicit: false });
    const view = rtl.render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "" } },
        React.createElement(PlayManualVenueFields, {
          value: { name: "", address: "", pin: null },
          onChange: () => undefined,
        }),
      ),
    );
    await rtl.waitFor(() => {
      assert.ok(view.getByLabelText("المدينة"));
      assert.ok(view.getByRole("combobox", { name: "البلد" }));
      assert.ok(view.getByLabelText("ابحث عن بلد"));
    });
  } finally {
    rtl.cleanup();
    await i18n.changeInterfaceLanguage("en", { explicit: false });
  }
});
