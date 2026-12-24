import assert from "node:assert/strict";
import { test } from "node:test";
import { passwordError, resetEmailError, sessionEnded } from "../src/lib/password.ts";

test("a refused reset email says so without the provider's words", () => {
  assert.match(resetEmailError({ status: 429, message: "RAW" }), /Wait a while/);
  assert.match(resetEmailError({ status: 400, code: "over_email_send_rate_limit" }), /Wait a while/);
  for (const error of [{ status: 500, message: "RAW" }, { status: 0, message: "RAW" }, { status: 400, code: "email_address_not_authorized", message: "RAW" }])
    assert.match(resetEmailError(error), /^Couldn't send the email\./);
});

test("each password problem has its own answer", () => {
  assert.match(passwordError({ status: 400, code: "invalid_credentials" }), /isn't your current password/);
  assert.match(passwordError({ status: 422, code: "same_password" }), /already your password/);
  assert.match(passwordError({ status: 422, name: "AuthWeakPasswordError" }), /too easy to guess/);
  assert.match(passwordError({ status: 429 }), /Wait a while/);
  assert.match(passwordError({ status: 400, name: "AuthSessionMissingError" }), /signed out/);
  assert.match(passwordError(new TypeError("RAW")), /Check your connection/);
  assert.equal(sessionEnded({ status: 0, name: "AuthRetryableFetchError" }), false);
});
