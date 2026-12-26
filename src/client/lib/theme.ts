const key = "bibliotheca.theme";
export type Theme = "system" | "light" | "dark";
const systemDark = window.matchMedia("(prefers-color-scheme: dark)");

function readTheme(): Theme {
  try {
    const stored = localStorage.getItem(key);
    if (stored === "light" || stored === "dark") return stored;
  } catch {
    // Some browsers block storage when opening an offline file.
  }
  return "system";
}

let preference = readTheme();
function applyTheme() {
  document.documentElement.dataset.theme =
    preference === "system"
      ? systemDark.matches
        ? "dark"
        : "light"
      : preference;
}
applyTheme();
systemDark.addEventListener("change", applyTheme);

export function currentTheme() {
  return preference;
}
export function chooseTheme(value: Theme) {
  preference = value;
  applyTheme();
  try {
    localStorage.setItem(key, value);
  } catch {
    // Keep the selection for the lifetime of this page.
  }
}
