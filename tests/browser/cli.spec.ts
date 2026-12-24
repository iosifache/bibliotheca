import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { writeFile, readFile } from "node:fs/promises";
import { test, expect, token, row, share } from "./fixtures";

test("CLI publish and replace update the web library and the same guest link", async ({
  owner,
  guest,
  baseURL,
}, info) => {
  const cli = async (...args: string[]) => {
    const { stdout } = await promisify(execFile)(
      process.execPath,
      ["--import", "tsx", "src/server/index.ts", ...args],
      {
        env: {
          ...process.env,
          BIBLIOTHECA_URL: baseURL,
          BIBLIOTHECA_TOKEN: token,
        },
        timeout: 15000,
      },
    );
    return stdout;
  };
  const file = info.outputPath("field.md");
  const original = info.outputPath("original.md");
  await writeFile(file, "# Before");
  const { artifactId } = JSON.parse(
    await cli(
      "publish",
      file,
      "--title",
      "Field notes",
      "--slug",
      "field-notes",
    ),
  );
  expect(artifactId).toBeTruthy();
  await owner.getByRole("button", { name: "Refresh" }).click();
  await expect(row(owner).getByText("Private")).toBeVisible();
  const url = await share(owner);
  await guest.goto(url);
  const heading = guest.frameLocator("#preview").getByRole("heading");
  await expect(heading).toHaveText("Before");
  await writeFile(file, "# After");
  await cli("replace", artifactId, file);
  await guest.reload();
  await expect(heading).toHaveText("After");
  await cli("get", artifactId, "--revision", "1", "--output", original);
  expect(await readFile(original, "utf8")).toBe("# Before");
  expect(
    JSON.parse(await cli("list", "--search", "After")).artifacts[0].id,
  ).toBe(artifactId);
});
