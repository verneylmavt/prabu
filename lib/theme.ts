export type Theme = "light" | "dark";

export const themeKey = "prabu-theme";
export const themeBootstrap = `try {
  document.documentElement.dataset.theme = localStorage.getItem(${JSON.stringify(themeKey)}) === "dark" ? "dark" : "light";
} catch {}`;
