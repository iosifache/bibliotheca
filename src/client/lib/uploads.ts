export function fileDefaults(file: File) {
  const title = file.name.replace(/\.[^.]+$/, "").slice(0, 200);
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 100)
    .replace(/^-|-$/g, "");
  return { file, title, slug };
}
export type Draft = ReturnType<typeof fileDefaults>;
