import { describe, expect, it } from "vitest";
import { ApiError } from "./api";
import { importErrorKey, registrationErrorFor, treeLoadErrorKey } from "./userFacingErrors";

function validationError(field: string) {
  // FastAPI puts a list of issues in `detail`; ApiError types it as a string.
  const detail = [{ loc: ["body", field], msg: "value is not a valid email address" }];
  return new ApiError(422, detail as unknown as string);
}

describe("registrationErrorFor", () => {
  it("sends a taken email back to the account step", () => {
    expect(registrationErrorFor(new ApiError(409, "conflict"))).toEqual({
      key: "auth.emailTaken",
      step: "account",
    });
  });

  it("sends a server-rejected email back to the account step", () => {
    expect(registrationErrorFor(validationError("email"))).toEqual({
      key: "auth.emailRejected",
      step: "account",
    });
  });

  it("does not blame the email for validation errors on other fields", () => {
    expect(registrationErrorFor(validationError("password"))).toEqual({
      key: "auth.registerError",
    });
  });

  it("does not blame the email for a 422 whose detail is not a list of issues", () => {
    expect(registrationErrorFor(new ApiError(422, "Unprocessable"))).toEqual({
      key: "auth.registerError",
    });
  });

  it("maps invite errors", () => {
    expect(registrationErrorFor(new ApiError(400, "invalid_or_expired_invite"))).toEqual({
      key: "waitlist.invalidInvite",
    });
    expect(registrationErrorFor(new ApiError(400, "invite_email_mismatch"))).toEqual({
      key: "waitlist.emailMismatch",
      step: "account",
    });
  });

  it("falls back to the generic message for network and unknown errors", () => {
    expect(registrationErrorFor(new TypeError("Failed to fetch"))).toEqual({
      key: "auth.registerError",
    });
    expect(registrationErrorFor(new ApiError(500, "Internal Server Error"))).toEqual({
      key: "auth.registerError",
    });
  });
});

describe("importErrorKey", () => {
  it("recognises a file that is not a backup", () => {
    expect(importErrorKey(new SyntaxError("Unexpected token"))).toBe("tree.importErrorNotBackup");
    expect(importErrorKey(new Error("Invalid backup file"))).toBe("tree.importErrorNotBackup");
  });

  it("recognises a backup made under a different key", () => {
    expect(importErrorKey(new DOMException("decrypt failed", "OperationError"))).toBe(
      "tree.importErrorOtherKey",
    );
  });

  it("falls back to the generic message", () => {
    expect(importErrorKey(new Error("network down"))).toBe("tree.importError");
    expect(importErrorKey("weird")).toBe("tree.importError");
  });
});

describe("treeLoadErrorKey", () => {
  it("calls a rate limit a busy server", () => {
    expect(treeLoadErrorKey(new ApiError(429, "Too many requests"))).toBe("tree.loadBusy");
  });

  it("says a shared tree that is gone is no longer shared", () => {
    expect(treeLoadErrorKey(new ApiError(404, "Tree not found"), { readOnly: true })).toBe(
      "share.noLongerShared",
    );
  });

  it("keeps the usual message for a missing own tree", () => {
    expect(treeLoadErrorKey(new ApiError(404, "Tree not found"))).toBe("tree.decryptionError");
    expect(treeLoadErrorKey(new ApiError(404, "Tree not found"), { readOnly: false })).toBe(
      "tree.decryptionError",
    );
  });

  it("keeps the busy message for a shared tree under a rate limit", () => {
    expect(treeLoadErrorKey(new ApiError(429, "Too many"), { readOnly: true })).toBe(
      "tree.loadBusy",
    );
  });

  it("keeps the decryption message for other failures", () => {
    expect(treeLoadErrorKey(new ApiError(500, "Boom"))).toBe("tree.decryptionError");
    expect(treeLoadErrorKey(new Error("bad key"))).toBe("tree.decryptionError");
  });
});
