import { readFile } from "node:fs/promises";
import { test, expect, publish, share } from "./fixtures";

for (const type of ["pdf", "png", "jpeg"]) {
  test(
    type + " guest download preserves the original bytes",
    async ({ owner, guest }) => {
      const mimeType = type === "pdf" ? "application/pdf" : "image/" + type;
      const buffer =
        type === "pdf"
          ? await owner.pdf()
          : await owner.screenshot({ type: type === "png" ? "png" : "jpeg" });
      await publish(owner, { name: "report." + type, mimeType, buffer });
      await guest.goto(await share(owner));
      if (type === "pdf") {
        await expect(
          guest.getByText("This artifact is available as a download."),
        ).toBeVisible();
        await expect(guest.locator("#preview")).toBeHidden();
      } else {
        const img = guest.frameLocator("#preview").locator("img");
        await expect
          .poll(() => img.evaluate((e) => (e as HTMLImageElement).naturalWidth))
          .toBeGreaterThan(0);
      }
      const saved = guest.waitForEvent("download");
      await guest.getByRole("link", { name: "Download" }).click();
      const file = await saved;
      expect(file.suggestedFilename()).toMatch(new RegExp("\\." + type + "$"));
      expect((await readFile(await file.path())).equals(buffer)).toBe(true);
    },
  );
}
