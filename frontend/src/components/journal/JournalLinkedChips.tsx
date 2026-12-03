import { useTranslation } from "react-i18next";
import type {
  DecryptedClassification,
  DecryptedEvent,
  DecryptedLifeEvent,
  DecryptedPattern,
  DecryptedPerson,
  DecryptedTurningPoint,
} from "../../hooks/useTreeData";
import { getChipColor, resolveChipLabel } from "../../lib/journalChips";
import type { JournalLinkedRef } from "../../types/domain";

export interface JournalEntityMaps {
  persons: Map<string, DecryptedPerson>;
  events: Map<string, DecryptedEvent>;
  lifeEvents: Map<string, DecryptedLifeEvent>;
  turningPoints: Map<string, DecryptedTurningPoint>;
  classifications: Map<string, DecryptedClassification>;
  patterns: Map<string, DecryptedPattern>;
}

interface JournalLinkedChipsProps {
  refs: JournalLinkedRef[];
  entities: JournalEntityMaps;
  /** Show at most this many, then "+n". */
  limit?: number;
  /** Plain spans instead of a list, for placing the chips inside a button. */
  inline?: boolean;
}

/** The people, events and patterns an entry is about, as quiet coloured chips. */
export function JournalLinkedChips({ refs, entities, limit, inline }: JournalLinkedChipsProps) {
  const { t } = useTranslation();
  if (refs.length === 0) return null;
  const shown = limit ? refs.slice(0, limit) : refs;
  const { persons, events, lifeEvents, turningPoints, classifications, patterns } = entities;
  const List = inline ? "span" : "ul";
  const Item = inline ? "span" : "li";
  return (
    <List className="journal-chips" aria-label={inline ? undefined : t("journal.linkedEntities")}>
      {shown.map((ref) => {
        const color = getChipColor(ref, patterns);
        return (
          <Item
            key={`${ref.entity_type}-${ref.entity_id}`}
            className="journal-chips__chip"
            style={{
              backgroundColor: `${color}1f`,
              borderColor: `${color}40`,
              color,
            }}
          >
            {resolveChipLabel(
              ref,
              t,
              persons,
              events,
              lifeEvents,
              turningPoints,
              classifications,
              patterns,
            )}
          </Item>
        );
      })}
      {limit && refs.length > limit && (
        <Item className="journal-chips__more">+{refs.length - limit}</Item>
      )}
    </List>
  );
}
