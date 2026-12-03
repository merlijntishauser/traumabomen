import type { NodeProps } from "@xyflow/react";
import { Handle, Position } from "@xyflow/react";
import { useTranslation } from "react-i18next";
import type { DecryptedSiblingGroup } from "../../lib/treeEntities";
import "./SiblingGroupNode.css";

export interface SiblingGroupNodeData extends Record<string, unknown> {
  group: DecryptedSiblingGroup;
}

const MAX_NAMED_DISPLAY = 4;

export default function SiblingGroupNode({
  data,
  selected,
}: NodeProps & { data: SiblingGroupNodeData }) {
  const { t } = useTranslation();
  const { group } = data;
  // The whole sibling set: full-node siblings plus lightweight members.
  const siblingCount = group.person_ids.length + group.members.length;
  const namedMembers = group.members.filter((m) => m.name.trim() !== "");
  // Siblings with the same name and birth year get a running number, so keys stay unique.
  const seen = new Map<string, number>();
  const memberKeys = new Map<object, string>();
  for (const m of namedMembers) {
    const base = `${m.name}-${m.birth_year ?? ""}`;
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    memberKeys.set(m, `${base}-${n}`);
  }

  return (
    <div className={`sibling-group-node${selected ? " sibling-group-node--selected" : ""}`}>
      <Handle type="target" position={Position.Top} className="sibling-group-node__handle" />
      {namedMembers.length > 0 && namedMembers.length <= MAX_NAMED_DISPLAY ? (
        <div className="sibling-group-node__names">
          {namedMembers.map((m) => (
            <span key={memberKeys.get(m)} className="sibling-group-node__name">
              {m.name}
            </span>
          ))}
        </div>
      ) : (
        <span className="sibling-group-node__label">
          {t("siblingGroup.label", { count: siblingCount })}
        </span>
      )}
      <Handle type="source" position={Position.Bottom} className="sibling-group-node__handle" />
    </div>
  );
}
