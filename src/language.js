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
    const address = new URL(location);
    if (document.documentElement.lang === "pl") address.searchParams.set("lang", "pl");
    else address.searchParams.delete("lang");
    history.replaceState(null, "", address);
  });
}
