import { Handle, type NodeProps, Position } from "@xyflow/react";
import { memo, useId } from "react";
import { useTranslation } from "react-i18next";
import type { PersonNodeData } from "../../hooks/useTreeLayout";
import { formatAge } from "../../lib/age";
import { getClassificationColor } from "../../lib/classificationColors";
import { getLifeEventColor } from "../../lib/lifeEventColors";
import { getTraumaColor } from "../../lib/traumaColors";
import { getTurningPointColor } from "../../lib/turningPointColors";
import "./PersonNode.css";

const MAX_VISIBLE_BADGES = 8;
const BADGE_INITIAL_CLASS = " person-node__badge--with-initial";

function badgeInitial(label: string): string {
  return label.charAt(0).toUpperCase();
}

function tooltipId(uid: string, id: string): string {
  return `${uid}-${id}-details`;
}

/**
 * A badge is an image named by its tooltip text, so screen reader users get the
 * details. Badges are not tab stops: a tree has many, and the person page lists
 * every entry for keyboard users.
 */
function badgeProps(uid: string, id: string) {
  return { role: "img", "aria-labelledby": tooltipId(uid, id) } as const;
}

function PersonNodeComponent({ data, selected }: NodeProps & { data: PersonNodeData }) {
  const { t } = useTranslation();
  const uid = useId();
  const {
    person,
    events,
    lifeEvents = [],
    classifications = [],
    turningPoints = [],
    isFriendOnly,
    focusColor,
  } = data;
  const showTraumaInitials = events.length > 1;
  const showLifeInitials = lifeEvents.length > 1;
  const showClassInitials = classifications.length > 1;
  const showTpInitials = turningPoints.length > 1;

  const age = formatAge(
    person.birth_year,
    person.death_year,
    person.birth_month,
    person.birth_day,
    person.death_month,
    person.death_day,
  );
  const agePrefix = person.death_year ? "\u2020\u2009" : "";
  const ageStr = age != null ? ` (${agePrefix}${age})` : "";

  let yearRange: string | null = null;
  if (person.birth_year != null && person.death_year) {
    yearRange = `${person.birth_year} - ${person.death_year}${ageStr}`;
  } else if (person.birth_year != null) {
    yearRange = `${person.birth_year} -${ageStr}`;
  } else if (person.death_year) {
    yearRange = `- ${person.death_year}`;
  }

  const classNames = [
    "person-node",
    selected && "person-node--selected",
    isFriendOnly && "person-node--friend-only",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={classNames} style={focusColor ? { borderTopColor: focusColor } : undefined}>
      {/* Interactive handles */}
      <Handle type="target" position={Position.Top} id="top" />
      <Handle type="source" position={Position.Bottom} id="bottom" />
      <Handle type="target" position={Position.Left} id="left" />
      <Handle type="source" position={Position.Right} id="right" />
      {/* Auxiliary handles for reverse edge attachment */}
      <Handle
        type="source"
        position={Position.Top}
        id="top-source"
        className="person-node__handle--aux"
      />
      <Handle
        type="target"
        position={Position.Bottom}
        id="bottom-target"
        className="person-node__handle--aux"
      />
      <Handle
        type="source"
        position={Position.Left}
        id="left-source"
        className="person-node__handle--aux"
      />
      <Handle
        type="target"
        position={Position.Right}
        id="right-target"
        className="person-node__handle--aux"
      />

      <div className="person-node__name">{person.name}</div>
      {(yearRange || person.is_adopted) && (
        <div className="person-node__years">
          {yearRange}
          {person.is_adopted && (
            <span className="person-node__adopted">
              {yearRange ? " " : ""}({t("person.isAdopted").toLowerCase()})
            </span>
          )}
        </div>
      )}
      {(events.length > 0 ||
        lifeEvents.length > 0 ||
        classifications.length > 0 ||
        turningPoints.length > 0) && (
        <div className="person-node__badges">
          {events.slice(0, MAX_VISIBLE_BADGES).map((event) => (
            <span
              key={event.id}
              className="person-node__badge-wrap"
              data-badge-type="trauma_event"
              data-badge-id={event.id}
              {...badgeProps(uid, event.id)}
            >
              <span
                className={`person-node__badge${showTraumaInitials ? BADGE_INITIAL_CLASS : ""}`}
                style={{ backgroundColor: getTraumaColor(event.category) }}
              >
                {showTraumaInitials && badgeInitial(t(`trauma.category.${event.category}`))}
              </span>
              <span className="person-node__tooltip" id={tooltipId(uid, event.id)}>
                <span className="person-node__tooltip-title">
                  <span
                    className="person-node__tooltip-dot"
                    style={{ backgroundColor: getTraumaColor(event.category) }}
                  />
                  {event.title}
                </span>
                {(event.approximate_date || event.severity > 0) && (
                  <span className="person-node__tooltip-meta">
                    {event.approximate_date && <span>{event.approximate_date}</span>}
                    {event.severity > 0 && (
                      <span>
                        {t("trauma.severity")}: {event.severity}/10
                      </span>
                    )}
                  </span>
                )}
              </span>
            </span>
          ))}
          {lifeEvents.slice(0, Math.max(0, MAX_VISIBLE_BADGES - events.length)).map((event) => (
            <span
              key={event.id}
              className="person-node__badge-wrap"
              data-badge-type="life_event"
              data-badge-id={event.id}
              {...badgeProps(uid, event.id)}
            >
              <span
                className={`person-node__badge person-node__badge--life${showLifeInitials ? BADGE_INITIAL_CLASS : ""}`}
                style={{ backgroundColor: getLifeEventColor(event.category) }}
              >
                {showLifeInitials && badgeInitial(t(`lifeEvent.category.${event.category}`))}
              </span>
              <span className="person-node__tooltip" id={tooltipId(uid, event.id)}>
                <span className="person-node__tooltip-title">
                  <span
                    className="person-node__tooltip-dot person-node__tooltip-dot--life"
                    style={{ backgroundColor: getLifeEventColor(event.category) }}
                  />
                  {event.title}
                </span>
                {(event.approximate_date || (event.impact ?? 0) > 0) && (
                  <span className="person-node__tooltip-meta">
                    {event.approximate_date && <span>{event.approximate_date}</span>}
                    {(event.impact ?? 0) > 0 && (
                      <span>
                        {t("lifeEvent.impact")}: {event.impact}/10
                      </span>
                    )}
                  </span>
                )}
              </span>
            </span>
          ))}
          {classifications
            .slice(0, Math.max(0, MAX_VISIBLE_BADGES - events.length - lifeEvents.length))
            .map((cls) => (
              <span
                key={cls.id}
                className="person-node__badge-wrap"
                data-badge-type="classification"
                data-badge-id={cls.id}
                {...badgeProps(uid, cls.id)}
              >
                <span
                  className={`person-node__badge person-node__badge--classification${showClassInitials ? BADGE_INITIAL_CLASS : ""}`}
                  style={{ backgroundColor: getClassificationColor(cls.status) }}
                >
                  {showClassInitials && badgeInitial(t(`classification.status.${cls.status}`))}
                </span>
                <span className="person-node__tooltip" id={tooltipId(uid, cls.id)}>
                  <span className="person-node__tooltip-title">
                    <span
                      className="person-node__tooltip-dot person-node__tooltip-dot--classification"
                      style={{ backgroundColor: getClassificationColor(cls.status) }}
                    />
                    {t(`dsm.${cls.dsm_category}`)}
                    {cls.dsm_subcategory && ` - ${t(`dsm.sub.${cls.dsm_subcategory}`)}`}
                  </span>
                  <span className="person-node__tooltip-meta">
                    <span>{t(`classification.status.${cls.status}`)}</span>
                    {cls.diagnosis_year && <span>{cls.diagnosis_year}</span>}
                  </span>
                </span>
              </span>
            ))}
          {turningPoints
            .slice(
              0,
              Math.max(
                0,
                MAX_VISIBLE_BADGES - events.length - lifeEvents.length - classifications.length,
              ),
            )
            .map((tp) => (
              <span
                key={tp.id}
                className="person-node__badge-wrap"
                data-badge-type="turning_point"
                data-badge-id={tp.id}
                {...badgeProps(uid, tp.id)}
              >
                <span
                  className={`person-node__badge person-node__badge--turning-point${showTpInitials ? BADGE_INITIAL_CLASS : ""}`}
                  style={{ backgroundColor: getTurningPointColor(tp.category) }}
                >
                  {showTpInitials && badgeInitial(t(`turningPoint.category.${tp.category}`))}
                </span>
                <span className="person-node__tooltip" id={tooltipId(uid, tp.id)}>
                  <span className="person-node__tooltip-title">
                    <span
                      className="person-node__tooltip-dot person-node__tooltip-dot--turning-point"
                      style={{ backgroundColor: getTurningPointColor(tp.category) }}
                    />
                    {tp.title}
                  </span>
                  <span className="person-node__tooltip-meta">
                    <span>{t(`turningPoint.category.${tp.category}`)}</span>
                    {tp.approximate_date && <span>{tp.approximate_date}</span>}
                    {(tp.significance ?? 0) > 0 && (
                      <span>
                        {t("turningPoint.significance")}: {tp.significance}/10
                      </span>
                    )}
                  </span>
                </span>
              </span>
            ))}
          {events.length + lifeEvents.length + classifications.length + turningPoints.length >
            MAX_VISIBLE_BADGES && (
            <span className="person-node__badge-overflow">
              +
              {events.length +
                lifeEvents.length +
                classifications.length +
                turningPoints.length -
                MAX_VISIBLE_BADGES}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

export const PersonNode = memo(PersonNodeComponent);
