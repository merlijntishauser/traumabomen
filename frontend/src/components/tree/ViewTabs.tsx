import type { LucideIcon } from "lucide-react";
import { BookOpen, GanttChart, Lightbulb, Network, Waypoints } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { uuidToCompact } from "../../lib/compactId";

export type ActiveView = "canvas" | "timeline" | "patterns" | "journal" | "insights";

interface ViewTabsProps {
  treeId: string;
  activeView: ActiveView;
  /** A tree shared with the user: its journal stays the owner's, so there is no journal tab. */
  readOnly?: boolean;
}

const TAB_ICONS: Record<ActiveView, LucideIcon> = {
  canvas: Network,
  timeline: GanttChart,
  patterns: Waypoints,
  journal: BookOpen,
  insights: Lightbulb,
};

export function ViewTabs({ treeId, activeView, readOnly = false }: ViewTabsProps) {
  const { t } = useTranslation();
  const compactId = uuidToCompact(treeId);

  const allTabs: { view: ActiveView; label: string; to: string }[] = [
    { view: "canvas", label: t("tree.canvas"), to: `/trees/${compactId}` },
    { view: "timeline", label: t("tree.timeline"), to: `/trees/${compactId}/timeline` },
    { view: "patterns", label: t("pattern.patterns"), to: `/trees/${compactId}/patterns` },
    { view: "journal", label: t("journal.tab"), to: `/trees/${compactId}/journal` },
    { view: "insights", label: t("insights.tab"), to: `/trees/${compactId}/insights` },
  ];
  const tabs = readOnly ? allTabs.filter((tab) => tab.view !== "journal") : allTabs;

  return (
    <nav className="tree-toolbar__tabs" aria-label={t("tree.viewsNav")}>
      {tabs.map((tab) => {
        const Icon = TAB_ICONS[tab.view];
        return tab.view === activeView ? (
          <span
            key={tab.view}
            className="tree-toolbar__tab tree-toolbar__tab--active"
            aria-current="page"
          >
            <Icon size={14} />
            <span className="tree-toolbar__tab-label">{tab.label}</span>
          </span>
        ) : (
          <Link key={tab.view} to={tab.to} className="tree-toolbar__tab" aria-label={tab.label}>
            <Icon size={14} />
            <span className="tree-toolbar__tab-label">{tab.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
