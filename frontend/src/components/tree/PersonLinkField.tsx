import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { DecryptedPerson } from "../../hooks/useTreeData";

interface PersonLinkFieldProps {
  allPersons: Map<string, DecryptedPerson>;
  selectedIds: Set<string>;
  onChange: (newIds: Set<string>) => void;
}

export function PersonLinkField({ allPersons, selectedIds, onChange }: PersonLinkFieldProps) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);

  const selectedNames = [...selectedIds]
    .flatMap((id) => {
      const name = allPersons.get(id)?.name;
      return name ? [name] : [];
    })
    .join(", ");

  const sortedPersons = Array.from(allPersons.values()).toSorted((a, b) =>
    a.name.localeCompare(b.name),
  );

  function handleToggle(personId: string) {
    if (selectedIds.has(personId) && selectedIds.size <= 1) return;
    const next = new Set(selectedIds);
    if (next.has(personId)) {
      next.delete(personId);
    } else {
      next.add(personId);
    }
    onChange(next);
  }

  const showNames = selectedIds.size > 1;

  return (
    <div className="detail-panel__person-link">
      <div className="detail-panel__person-link-summary">
        {showNames && <span className="detail-panel__person-link-names">{selectedNames}</span>}
        <button
          type="button"
          className="btn detail-panel__btn--small"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {t("pattern.linkEntity")}
        </button>
      </div>
      {expanded && (
        <fieldset className="detail-panel__person-checkboxes">
          <legend className="sr-only">{t("pattern.linkEntity")}</legend>
          {sortedPersons.map((p) => (
            <label key={p.id} className="detail-panel__field--checkbox">
              <input
                type="checkbox"
                checked={selectedIds.has(p.id)}
                onChange={() => handleToggle(p.id)}
                aria-label={p.name}
              />
              <span>{p.name}</span>
            </label>
          ))}
        </fieldset>
      )}
    </div>
  );
}
