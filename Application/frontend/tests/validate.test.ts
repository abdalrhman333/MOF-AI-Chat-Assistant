import { describe, expect, test } from "vitest";
import { ApiError } from "@/shared/lib/api";
import { isSessionLoss, messageFor } from "@/shared/lib/failure";
import { checkAll, email, required } from "@/shared/lib/validate";

describe("form rules", () => {
  test("required rejects blank and whitespace alike", () => {
    expect(required("")).toBe("vRequired");
    expect(required("   ")).toBe("vRequired");
    expect(required("x")).toBeNull();
  });

  test("email catches the mistakes people actually make", () => {
    for (const wrong of ["noura", "noura.enjaz.gov.sa", "noura@", "@gov.sa",
                         "noura@gov", "a b@gov.sa"]) {
      expect(email(wrong), wrong).toBe("vEmail");
    }
    expect(email("noura.alharbi@enjaz.gov.sa")).toBeNull();
    // Padding is the user's typing, not their intent.
    expect(email("  noura@enjaz.gov.sa  ")).toBeNull();
  });

  test("a blank value is required's business, not every rule's", () => {
    // Otherwise one empty field collects two complaints and the reader has
    // to work out which to act on.
    expect(email("")).toBeNull();
  });

  test("checkAll reports the first complaint per field, and nothing when clean", () => {
    expect(
      checkAll({
        address: { value: "nope", rules: [required, email] },
        name: { value: "", rules: [required] },
      }),
    ).toEqual({ address: "vEmail", name: "vRequired" });

    expect(
      checkAll({ address: { value: "a@b.co", rules: [required, email] } }),
    ).toEqual({});
  });
});

describe("what a failure means", () => {
  test("a 403 while signed in is a lost session", () => {
    expect(isSessionLoss(new ApiError("denied", 403), true)).toBe(true);
  });

  test("the same 403 during sign-in is a wrong password", () => {
    // Ending a session that never began would replace "check your
    // password" with "you were signed out", which is not what happened.
    expect(isSessionLoss(new ApiError("denied", 403), false)).toBe(false);
  });

  test("other failures are not session losses", () => {
    expect(isSessionLoss(new ApiError("too fast", 429), true)).toBe(false);
    expect(isSessionLoss(new ApiError("boom", 500), true)).toBe(false);
    // A network failure is a plain Error, not an ApiError.
    expect(isSessionLoss(new TypeError("offline"), true)).toBe(false);
  });

  test("messageFor passes the already-worded text through", () => {
    expect(messageFor(new ApiError("Please wait a moment.", 429)))
      .toBe("Please wait a moment.");
  });
});
