import { describe, expect, it } from "vitest";
import i18next from "i18next";
import en from "../../public/locales/en/translation.json";
import es from "../../public/locales/es/translation.json";

describe("notifications.bell plural", () => {
  it("names the unread count in the accessible label", async () => {
    const i18n = i18next.createInstance();
    await i18n.init({
      lng: "es",
      resources: { es: { translation: es }, en: { translation: en } },
    });
    expect(i18n.t("notifications.bell", { count: 1 })).toBe("Avisos, 1 sin leer");
    expect(i18n.t("notifications.bell", { count: 3 })).toBe("Avisos, 3 sin leer");
    expect(i18n.t("notifications.bell", { count: 1, lng: "en" })).toMatch(/Reminders/i);
  });
});
