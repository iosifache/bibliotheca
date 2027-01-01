export function commitUrl(repository: string, commit: string) {
  const gitlab = new URL(repository).hostname.split(".").includes("gitlab");
  return repository + (gitlab ? "/-/commit/" : "/commit/") + commit;
}
