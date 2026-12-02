const themeStorageKey = "guildstrike-theme";
const root = document.documentElement;

try {
  if (window.localStorage.getItem(themeStorageKey) === "light") {
    root.dataset.theme = "light";
  }
} catch (error) {
  console.error("Could not read the saved Guildstrike theme preference.", error);
}

document.addEventListener("DOMContentLoaded", () => {
  const themeInput = document.getElementById("theme");

  if (!themeInput) {
    console.error("The Guildstrike theme toggle is missing from this page.");
    return;
  }

  themeInput.checked = root.dataset.theme === "light";
  themeInput.addEventListener("change", () => {
    const theme = themeInput.checked ? "light" : "dark";
    root.dataset.theme = theme;

    try {
      window.localStorage.setItem(themeStorageKey, theme);
    } catch (error) {
      console.error("Could not save the Guildstrike theme preference.", error);
    }
  });
});
