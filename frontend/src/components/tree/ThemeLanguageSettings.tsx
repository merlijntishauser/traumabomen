import { useTranslation } from "react-i18next";
import { useAvailableThemes } from "../../hooks/useAvailableThemes";
import { TEXT_SIZES, useTextSize } from "../../hooks/useTextSize";
import { useTheme } from "../../hooks/useTheme";

export function ThemeLanguageSettings() {
  const { t, i18n } = useTranslation();
  const availableThemes = useAvailableThemes();
  const { theme, setTheme } = useTheme(availableThemes);
  const { textSize, setTextSize } = useTextSize();

  return (
    <>
      <fieldset className="settings-panel__group">
        <legend className="settings-panel__label">{t("settings.theme")}</legend>
        <div className="settings-panel__radios">
          {availableThemes.map((t_theme) => (
            <label key={t_theme} className="settings-panel__radio">
              <input
                type="radio"
                name="theme"
                value={t_theme}
                checked={theme === t_theme}
                onChange={() => setTheme(t_theme)}
              />
              <span>{t(`settings.theme.${t_theme}`)}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="settings-panel__group">
        <legend className="settings-panel__label">{t("settings.textSize")}</legend>
        <div className="settings-panel__radios">
          {TEXT_SIZES.map((size) => (
            <label key={size} className="settings-panel__radio">
              <input
                type="radio"
                name="textSize"
                value={size}
                checked={textSize === size}
                onChange={() => setTextSize(size)}
              />
              <span>{t(`settings.textSize.${size}`)}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="settings-panel__group">
        <legend className="settings-panel__label">{t("settings.language")}</legend>
        <div className="settings-panel__radios">
          <label className="settings-panel__radio">
            <input
              type="radio"
              name="language"
              value="en"
              checked={i18n.language === "en"}
              onChange={() => i18n.changeLanguage("en")}
            />
            <span>English</span>
          </label>
          <label className="settings-panel__radio">
            <input
              type="radio"
              name="language"
              value="nl"
              checked={i18n.language === "nl"}
              onChange={() => i18n.changeLanguage("nl")}
            />
            <span lang="nl">Nederlands</span>
          </label>
        </div>
      </fieldset>
    </>
  );
}
