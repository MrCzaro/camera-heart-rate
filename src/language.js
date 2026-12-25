// English first, Polish on request. The choice lives in the address (?lang=pl), so nothing is stored on the device.
// This runs before the page is drawn, so a Polish visitor never sees a flash of English.
{
  const titles = { en: "Camera heart rate", pl: "Tętno z kamery" };

  const speak = language => {
    document.documentElement.lang = language;
    document.title = titles[language];
  };

  speak(new URLSearchParams(location.search).get("lang") === "pl" ? "pl" : "en");

  addEventListener("click", event => {
    if (!event.target.closest("#language")) return;
    speak(document.documentElement.lang === "en" ? "pl" : "en");
    history.replaceState(null, "", document.documentElement.lang === "pl" ? "?lang=pl" : location.pathname);
  });
}
