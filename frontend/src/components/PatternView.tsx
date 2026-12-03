import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { uuidToCompact } from "../lib/compactId";
import { getPatternColor } from "../lib/patternColors";
import { countGenerations, type EntityMaps, resolveLinkedEntity } from "../lib/patternEntities";
import { patternPromptText, pickPatternPromptIndex } from "../lib/reflectionPrompts";
import type {
  DecryptedClassification,
  DecryptedEvent,
  DecryptedLifeEvent,
  DecryptedPattern,
  DecryptedPerson,
  DecryptedTurningPoint,
} from "../lib/treeEntities";
import type { JournalLinkedRef, LinkedEntity } from "../types/domain";
import { ContourDecoration } from "./tree/ContourDecoration";
import "./PatternView.css";

interface PatternViewProps {
  treeId: string;
  patterns: Map<string, DecryptedPattern>;
  events: Map<string, DecryptedEvent>;
  lifeEvents: Map<string, DecryptedLifeEvent>;
  turningPoints: Map<string, DecryptedTurningPoint>;
  classifications: Map<string, DecryptedClassification>;
  persons: Map<string, DecryptedPerson>;
  showReflectionPrompts?: boolean;
  onOpenJournal?: (prompt: string, linkedRef?: JournalLinkedRef) => void;
  /** A tree shared with the user: patterns are read here, never created or edited. */
  readOnly?: boolean;
  /** False on the guest page: no link leads into the app, so there is no "show in tree" either. */
  linksToApp?: boolean;
}

interface EntityDisplay {
  id: string;
  type: "trauma" | "life" | "turning-point" | "classification";
  label: string;
  personName: string;
}

const ENTITY_TYPE_CSS: Record<LinkedEntity["entity_type"], EntityDisplay["type"]> = {
  trauma_event: "trauma",
  life_event: "life",
  turning_point: "turning-point",
  classification: "classification",
};

function getEntityDisplays(
  pattern: DecryptedPattern,
  maps: EntityMaps,
  t: (key: string) => string,
): EntityDisplay[] {
  return pattern.linked_entities.map((le) => {
    const resolved = resolveLinkedEntity(le, maps, t);
    return {
      id: le.entity_id,
      type: ENTITY_TYPE_CSS[le.entity_type],
      label: resolved.label,
      personName: resolved.personName,
    };
  });
}

const MAX_CARD_ENTITIES = 4;

export function PatternView({
  treeId,
  patterns,
  events,
  lifeEvents,
  turningPoints,
  classifications,
  persons,
  showReflectionPrompts,
  onOpenJournal,
  readOnly = false,
  linksToApp = true,
}: PatternViewProps) {
  const { t } = useTranslation();
  const [expandedId, setExpandedId] = useState<string | null>(null);
  // The card that was open when the detail closed, so focus can return to it.
  const returnFocusId = useRef<string | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (expandedId !== null || returnFocusId.current === null) return;
    const id = returnFocusId.current;
    returnFocusId.current = null;
    const cards = gridRef.current?.querySelectorAll<HTMLElement>("[data-pattern-id]") ?? [];
    for (const card of cards) {
      if (card.dataset.patternId === id) {
        card.focus();
        break;
      }
    }
  }, [expandedId]);

  const patternList = useMemo(() => Array.from(patterns.values()), [patterns]);
  const compactId = uuidToCompact(treeId);

  if (patternList.length === 0) {
    return (
      <div className="page-atmosphere bg-gradient">
        <ContourDecoration />
        <div className="pattern-view">
          <div className="pattern-view__empty">
            <p>{t("pattern.empty")}</p>
            {!readOnly && linksToApp && (
              <Link to={`/trees/${compactId}`} state={{ newPattern: true }}>
                {t("pattern.createFirst")}
              </Link>
            )}
          </div>
        </div>
      </div>
    );
  }

  const expandedPattern = expandedId ? patterns.get(expandedId) : null;

  return (
    <div className="page-atmosphere bg-gradient">
      <ContourDecoration />
      <div className="pattern-view">
        {!readOnly && linksToApp && (
          <div className="pattern-view__actions">
            <Link
              className="btn btn--primary"
              to={`/trees/${compactId}`}
              state={{ newPattern: true }}
            >
              {t("pattern.newPattern")}
            </Link>
          </div>
        )}
        <div className="pattern-view__grid" ref={gridRef}>
          {expandedPattern && (
            <PatternDetail
              pattern={expandedPattern}
              entityMaps={{ events, lifeEvents, turningPoints, classifications, persons }}
              treeId={treeId}
              onClose={() => {
                returnFocusId.current = expandedPattern.id;
                setExpandedId(null);
              }}
              showReflectionPrompts={showReflectionPrompts}
              onOpenJournal={onOpenJournal}
              readOnly={readOnly}
              linksToApp={linksToApp}
            />
          )}

          {patternList.map((pattern) => {
            if (pattern.id === expandedId) return null;
            const entityMaps: EntityMaps = {
              events,
              lifeEvents,
              turningPoints,
              classifications,
              persons,
            };
            const displays = getEntityDisplays(pattern, entityMaps, t);
            const generations = countGenerations(pattern.person_ids, persons);

            return (
              <button
                type="button"
                key={pattern.id}
                className="pattern-view__card"
                onClick={() => setExpandedId(pattern.id)}
                data-testid="pattern-card"
                data-pattern-id={pattern.id}
              >
                <span className="pattern-view__card-header">
                  <span
                    className="pattern-view__card-dot"
                    style={{ backgroundColor: getPatternColor(pattern.color) }}
                  />
                  <span className="pattern-view__card-name">{pattern.name}</span>
                  <span className="pattern-view__card-count">
                    <span aria-hidden="true">{pattern.linked_entities.length}</span>
                    <span className="sr-only">
                      {t("pattern.entityCount", { count: pattern.linked_entities.length })}
                    </span>
                  </span>
                </span>

                {pattern.description && (
                  <span className="pattern-view__card-desc">{pattern.description}</span>
                )}

                {displays.length > 0 && (
                  <span className="pattern-view__card-entities">
                    {displays.slice(0, MAX_CARD_ENTITIES).map((d) => (
                      <span key={d.id} className="pattern-view__card-entity">
                        <span
                          className={`pattern-view__card-entity-dot pattern-view__card-entity-dot--${d.type}`}
                        />
                        <span>
                          {d.label}
                          {d.personName ? ` (${d.personName})` : ""}
                        </span>
                      </span>
                    ))}
                    {displays.length > MAX_CARD_ENTITIES && (
                      <span className="pattern-view__card-more">
                        {t("pattern.moreEntities", { count: displays.length - MAX_CARD_ENTITIES })}
                      </span>
                    )}
                  </span>
                )}

                <span className="pattern-view__card-footer">
                  {t("pattern.spansGenerations", { count: generations })}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function PatternDetail({
  pattern,
  entityMaps,
  treeId,
  onClose,
  showReflectionPrompts,
  onOpenJournal,
  readOnly,
  linksToApp,
}: {
  pattern: DecryptedPattern;
  entityMaps: EntityMaps;
  treeId: string;
  onClose: () => void;
  showReflectionPrompts?: boolean;
  onOpenJournal?: (prompt: string, linkedRef?: JournalLinkedRef) => void;
  readOnly: boolean;
  linksToApp: boolean;
}) {
  const { t } = useTranslation();
  const detailRef = useRef<HTMLDivElement>(null);

  // The card that opened this detail unmounts, so move focus here.
  useEffect(() => {
    detailRef.current?.focus();
  }, []);

  // Stable prompt per pattern: re-roll the random selection during render when a
  // different pattern is shown, then translate live so it follows the language.
  const [promptPick, setPromptPick] = useState(() => ({
    id: pattern.id,
    index: pickPatternPromptIndex(),
  }));
  if (promptPick.id !== pattern.id) {
    setPromptPick({ id: pattern.id, index: pickPatternPromptIndex() });
  }
  const patternPrompt = patternPromptText(t, promptPick.index);
  const displays = getEntityDisplays(pattern, entityMaps, t);

  return (
    <section
      className="pattern-view__detail"
      ref={detailRef}
      tabIndex={-1}
      aria-label={pattern.name}
    >
      <div className="pattern-view__detail-header">
        <div
          className="pattern-view__card-dot"
          style={{ backgroundColor: getPatternColor(pattern.color) }}
        />
        <span className="pattern-view__detail-name">{pattern.name}</span>
        <button type="button" className="pattern-view__detail-close" onClick={onClose}>
          {t("common.close")}
        </button>
      </div>

      {pattern.description && (
        <div className="pattern-view__detail-desc">{pattern.description}</div>
      )}

      {showReflectionPrompts && onOpenJournal && (
        <button
          type="button"
          className="detail-panel__prompt"
          onClick={() =>
            onOpenJournal(patternPrompt, { entity_type: "pattern", entity_id: pattern.id })
          }
        >
          {patternPrompt}
        </button>
      )}

      <div className="pattern-view__detail-entities">
        {displays.map((d) => (
          <div key={d.id} className="pattern-view__detail-entity">
            <div
              className={`pattern-view__card-entity-dot pattern-view__card-entity-dot--${d.type}`}
            />
            <span>
              {d.label}
              {d.personName ? ` (${d.personName})` : ""}
            </span>
          </div>
        ))}
      </div>

      {linksToApp && (
        <div className="pattern-view__detail-actions">
          <Link
            to={`/trees/${uuidToCompact(treeId)}`}
            state={{ openPatternId: pattern.id }}
            className="btn btn--primary"
          >
            {t("pattern.showInTree")}
          </Link>
          {!readOnly && (
            <Link
              to={`/trees/${uuidToCompact(treeId)}`}
              state={{ openPatternId: pattern.id, editPattern: true }}
              className="btn"
            >
              {t("common.edit")}
            </Link>
          )}
        </div>
      )}
    </section>
  );
}
