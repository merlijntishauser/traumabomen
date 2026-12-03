import { useReducer } from "react";
import { useTranslation } from "react-i18next";
import { useEncryption } from "../../../contexts/useEncryption";
import {
  ApiError,
  getClassifications,
  getEncryptionSalt,
  getEvents,
  getJournalEntries,
  getKeyPair,
  getKeyRing,
  getLifeEvents,
  getPatterns,
  getPersons,
  getRelationships,
  getTrees,
  getTurningPoints,
  syncTree,
  updateKeyRing,
  updateSalt,
  updateTree,
} from "../../../lib/api";
import {
  decryptFromApi,
  decryptKeyRing,
  deriveKey,
  encryptForApi,
  encryptKeyRing,
  generateSalt,
  hashPassphrase,
} from "../../../lib/crypto";
import { PassphraseInput } from "../../PassphraseInput";

async function reencryptTree(
  tree: { id: string; encrypted_data: string },
  oldKey: CryptoKey,
  newKey: CryptoKey,
) {
  const reencryptLinked = async (
    items: { id: string; person_ids: string[]; encrypted_data: string }[],
  ) =>
    Promise.all(
      items.map(async (item) => {
        const data = await decryptFromApi(item.encrypted_data, oldKey);
        const enc = await encryptForApi(data, newKey);
        return { id: item.id, person_ids: item.person_ids, encrypted_data: enc };
      }),
    );

  const reencryptSimple = async (items: { id: string; encrypted_data: string }[]) =>
    Promise.all(
      items.map(async (item) => {
        const data = await decryptFromApi(item.encrypted_data, oldKey);
        const enc = await encryptForApi(data, newKey);
        return { id: item.id, encrypted_data: enc };
      }),
    );

  const [
    treeData,
    persons,
    relationships,
    events,
    lifeEvents,
    classifications,
    patterns,
    turningPoints,
    journalEntries,
  ] = await Promise.all([
    decryptFromApi(tree.encrypted_data, oldKey),
    getPersons(tree.id),
    getRelationships(tree.id),
    getEvents(tree.id),
    getLifeEvents(tree.id),
    getClassifications(tree.id),
    getPatterns(tree.id),
    getTurningPoints(tree.id),
    getJournalEntries(tree.id),
  ]);

  return Promise.all([
    encryptForApi(treeData, newKey),
    reencryptSimple(persons),
    Promise.all(
      relationships.map(async (r) => {
        const data = await decryptFromApi(r.encrypted_data, oldKey);
        const enc = await encryptForApi(data, newKey);
        return {
          id: r.id,
          source_person_id: r.source_person_id,
          target_person_id: r.target_person_id,
          encrypted_data: enc,
        };
      }),
    ),
    reencryptLinked(events),
    reencryptLinked(lifeEvents),
    reencryptLinked(classifications),
    reencryptLinked(patterns),
    reencryptLinked(turningPoints),
    reencryptSimple(journalEntries),
  ]).then(
    ([
      newTreeEncrypted,
      personsUpdate,
      relationshipsUpdate,
      eventsUpdate,
      lifeEventsUpdate,
      classificationsUpdate,
      patternsUpdate,
      turningPointsUpdate,
      journalEntriesUpdate,
    ]) =>
      Promise.all([
        syncTree(tree.id, {
          persons_update: personsUpdate,
          relationships_update: relationshipsUpdate,
          events_update: eventsUpdate,
          life_events_update: lifeEventsUpdate,
          classifications_update: classificationsUpdate,
          patterns_update: patternsUpdate,
          turning_points_update: turningPointsUpdate,
          journal_entries_update: journalEntriesUpdate,
        }),
        updateTree(tree.id, { encrypted_data: newTreeEncrypted }),
      ]),
  );
}

/**
 * Re-encrypt the sharing private key under the new master key, or return
 * undefined when the user has no key pair yet. Any other failure throws, so
 * the passphrase change aborts before anything is written: changing the
 * master key without this would strand the private key under the old one.
 */
async function reencryptPrivateKey(
  oldKey: CryptoKey,
  newKey: CryptoKey,
): Promise<string | undefined> {
  let encryptedPrivateKey: string;
  try {
    ({ encrypted_private_key: encryptedPrivateKey } = await getKeyPair());
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return undefined;
    throw err;
  }
  const privateJwk = await decryptFromApi<string>(encryptedPrivateKey, oldKey);
  return encryptForApi(privateJwk, newKey);
}

interface PassphraseState {
  current: string;
  newPp: string;
  confirm: string;
  message: { type: "success" | "error"; text: string } | null;
  loading: boolean;
  progress: string;
}

type PassphraseAction =
  | { type: "SET_FIELD"; field: "current" | "newPp" | "confirm"; value: string }
  | { type: "SET_MESSAGE"; message: PassphraseState["message"] }
  | { type: "SET_LOADING"; loading: boolean }
  | { type: "SET_PROGRESS"; progress: string }
  | { type: "RESET" };

const passphraseInitialState: PassphraseState = {
  current: "",
  newPp: "",
  confirm: "",
  message: null,
  loading: false,
  progress: "",
};

function passphraseReducer(state: PassphraseState, action: PassphraseAction): PassphraseState {
  switch (action.type) {
    case "SET_FIELD":
      return { ...state, [action.field]: action.value };
    case "SET_MESSAGE":
      return { ...state, message: action.message };
    case "SET_LOADING":
      return { ...state, loading: action.loading };
    case "SET_PROGRESS":
      return { ...state, progress: action.progress };
    case "RESET":
      return { ...state, current: "", newPp: "", confirm: "", progress: "" };
  }
}

export function ChangePassphraseSection() {
  const { t } = useTranslation();
  const { isMigrated, setMasterKey, setPassphraseHash } = useEncryption();
  const [state, dispatch] = useReducer(passphraseReducer, passphraseInitialState);

  async function handleChangePassphraseMigrated() {
    // Simplified flow: only re-encrypt the key ring (tree keys stay the same)
    dispatch({ type: "SET_PROGRESS", progress: t("account.reencrypting") });
    const newSalt = generateSalt();
    const [{ encryption_salt: currentSalt }, { encrypted_key_ring }, newKey, newHash] =
      await Promise.all([
        getEncryptionSalt(),
        getKeyRing(),
        deriveKey(state.newPp, newSalt),
        hashPassphrase(state.newPp),
      ]);
    const oldKey = await deriveKey(state.current, currentSalt);

    // Verify old passphrase by attempting to decrypt key ring
    const keyRingData = await decryptKeyRing(encrypted_key_ring, oldKey);

    // Re-encrypt key ring (and the sharing private key, if any) with new key
    const [newEncryptedRing, newEncryptedPrivateKey] = await Promise.all([
      encryptKeyRing(keyRingData, newKey),
      reencryptPrivateKey(oldKey, newKey),
    ]);

    // Persist salt first: if key-ring update fails, old key-ring + old salt
    // still works. Reverse order would leave new key-ring with old salt,
    // making key derivation impossible. The private key travels in the same
    // request as the key ring so the two can never be under different keys.
    await updateSalt({ encryption_salt: newSalt });
    await updateKeyRing(newEncryptedRing, newEncryptedPrivateKey);

    // Update context
    setMasterKey(newKey);
    setPassphraseHash(newHash);
  }

  async function handleChangePassphraseLegacy() {
    // Legacy flow: re-encrypt every entity (pre-migration users)
    dispatch({ type: "SET_PROGRESS", progress: t("account.reencrypting") });
    const newSalt = generateSalt();
    const [{ encryption_salt: currentSalt }, trees, newKey, newHash] = await Promise.all([
      getEncryptionSalt(),
      getTrees(),
      deriveKey(state.newPp, newSalt),
      hashPassphrase(state.newPp),
    ]);
    const oldKey = await deriveKey(state.current, currentSalt);
    await Promise.all(trees.map((tree) => reencryptTree(tree, oldKey, newKey)));

    await updateSalt({ encryption_salt: newSalt });
    setMasterKey(newKey);
    setPassphraseHash(newHash);
  }

  async function handleChangePassphrase() {
    dispatch({ type: "SET_MESSAGE", message: null });
    if (state.newPp !== state.confirm) {
      dispatch({
        type: "SET_MESSAGE",
        message: { type: "error", text: t("account.passphraseMismatch") },
      });
      return;
    }

    dispatch({ type: "SET_LOADING", loading: true });
    try {
      if (isMigrated) {
        await handleChangePassphraseMigrated();
      } else {
        await handleChangePassphraseLegacy();
      }

      dispatch({
        type: "SET_MESSAGE",
        message: { type: "success", text: t("account.passphraseChanged") },
      });
      dispatch({ type: "RESET" });
    } catch {
      dispatch({
        type: "SET_MESSAGE",
        message: { type: "error", text: t("account.passphraseError") },
      });
      dispatch({ type: "SET_PROGRESS", progress: "" });
    } finally {
      dispatch({ type: "SET_LOADING", loading: false });
    }
  }

  return (
    <div className="settings-panel__section">
      <h3 className="settings-panel__section-title">{t("account.changePassphrase")}</h3>
      <div className="settings-panel__warning">{t("account.passphraseWarning")}</div>
      <div aria-live="polite">
        {state.message && (
          <div className={`settings-panel__message settings-panel__message--${state.message.type}`}>
            {state.message.text}
          </div>
        )}
        {state.progress && <div className="settings-panel__progress">{state.progress}</div>}
      </div>
      <PassphraseInput
        className="settings-panel__input"
        autoComplete="off"
        spellCheck={false}
        autoCapitalize="off"
        placeholder={t("account.currentPassphrase")}
        aria-label={t("account.currentPassphrase")}
        value={state.current}
        onChange={(e) => dispatch({ type: "SET_FIELD", field: "current", value: e.target.value })}
      />
      <PassphraseInput
        className="settings-panel__input"
        autoComplete="off"
        spellCheck={false}
        autoCapitalize="off"
        placeholder={t("account.newPassphrase")}
        aria-label={t("account.newPassphrase")}
        value={state.newPp}
        onChange={(e) => dispatch({ type: "SET_FIELD", field: "newPp", value: e.target.value })}
      />
      <PassphraseInput
        className="settings-panel__input"
        autoComplete="off"
        spellCheck={false}
        autoCapitalize="off"
        placeholder={t("account.confirmNewPassphrase")}
        aria-label={t("account.confirmNewPassphrase")}
        value={state.confirm}
        onChange={(e) => dispatch({ type: "SET_FIELD", field: "confirm", value: e.target.value })}
      />
      <button
        type="button"
        className="settings-panel__btn"
        disabled={!state.current || !state.newPp || !state.confirm || state.loading}
        onClick={handleChangePassphrase}
      >
        {state.loading ? t("common.saving") : t("common.save")}
      </button>
    </div>
  );
}
