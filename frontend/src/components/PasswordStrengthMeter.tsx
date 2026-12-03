import { Trans, useTranslation } from "react-i18next";
import { getPasswordStrength } from "../lib/passwordStrength";
import "./PasswordStrengthMeter.css";

interface Props {
  password: string;
}

export function PasswordStrengthMeter({ password }: Props) {
  const { t } = useTranslation();

  // The live region stays mounted while empty so the first level is announced too.
  if (!password) return <div aria-live="polite" />;

  const { level } = getPasswordStrength(password);

  return (
    <div className={`password-meter password-meter--${level}`} aria-live="polite">
      <div className="password-meter__bar" aria-hidden="true">
        <div className="password-meter__segment" />
        <div className="password-meter__segment" />
        <div className="password-meter__segment" />
      </div>
      <span className="password-meter__label">{t(`password.${level}`)}</span>
      {level !== "strong" && (
        <span className="password-meter__hint">
          {t("password.hint")}
          <br />
          <Trans
            i18nKey="password.managerHint"
            components={[
              <a key="pw" href="https://1password.com" target="_blank" rel="noopener noreferrer">
                placeholder
              </a>,
            ]}
          />
        </span>
      )}
    </div>
  );
}
