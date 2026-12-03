import { useTranslation } from "react-i18next";
import type { OverviewStats } from "../../types/api";

function Value({ value }: { value: number | undefined }) {
  const { t } = useTranslation();
  if (value !== undefined) return <>{value}</>;
  return (
    <>
      <span aria-hidden="true">…</span>
      <span className="sr-only">{t("common.loading")}</span>
    </>
  );
}

export function OverviewSection({ data }: { data: OverviewStats | undefined }) {
  const { t } = useTranslation();

  return (
    <section>
      <div className="admin-section__title">{t("admin.overview")}</div>
      <div className="admin-overview">
        <div className="admin-card">
          <div className="admin-card__label">{t("admin.totalUsers")}</div>
          <div className="admin-card__value">
            <Value value={data?.total_users} />
          </div>
          <div className="admin-card__sub">
            {data ? `${data.verified_users} ${t("admin.verified")}` : null}
          </div>
        </div>
        <div className="admin-card">
          <div className="admin-card__label">{t("admin.signupsWeek")}</div>
          <div className="admin-card__value">
            <Value value={data?.signups.week} />
          </div>
          <div className="admin-card__sub">
            {data ? `${data.signups.day} ${t("admin.today")}` : null}
          </div>
        </div>
        <div className="admin-card">
          <div className="admin-card__label">{t("admin.signupsMonth")}</div>
          <div className="admin-card__value">
            <Value value={data?.signups.month} />
          </div>
        </div>
        <div className="admin-card">
          <div className="admin-card__label">{t("admin.activeUsers")}</div>
          <div className="admin-card__value">
            <Value value={data?.active_users.week} />
          </div>
          <div className="admin-card__sub">
            {data
              ? t("admin.activeUsersSub", {
                  day: data.active_users.day,
                  month: data.active_users.month,
                })
              : null}
          </div>
        </div>
      </div>
    </section>
  );
}
