import assert from "node:assert/strict";
import { test } from "node:test";

import { isValidTwilioSignature, twilioSignature } from "./twilio-signature.ts";

// Exemple de la documentation Twilio (« Validating requests are coming from Twilio »).
const TOKEN = "12345";
const URL = "https://mycompany.com/myapp.php?foo=1&bar=2";
const PARAMS = {
  CallSid: "CA1234567890ABCDE",
  Caller: "+12349013030",
  Digits: "1234",
  From: "+12349013030",
  To: "+18005551212",
};
const SIGNATURE = "0/KCTR6DLpKmkAf8muzZqo1nDgQ=";

test("signature conforme à l'exemple de la documentation Twilio", () => {
  assert.equal(twilioSignature(TOKEN, URL, PARAMS), SIGNATURE);
});

test("une requête valide est acceptée, quel que soit l'ordre des paramètres", () => {
  const shuffled = Object.fromEntries(Object.entries(PARAMS).reverse());
  assert.equal(isValidTwilioSignature(TOKEN, SIGNATURE, URL, shuffled), true);
});

test("requêtes refusées : signature absente, fausse, paramètre modifié, autre jeton, autre URL", () => {
  assert.equal(isValidTwilioSignature(TOKEN, null, URL, PARAMS), false);
  assert.equal(isValidTwilioSignature(TOKEN, "AAAA", URL, PARAMS), false);
  assert.equal(isValidTwilioSignature(TOKEN, SIGNATURE, URL, { ...PARAMS, From: "+33612345678" }), false);
  assert.equal(isValidTwilioSignature("autre", SIGNATURE, URL, PARAMS), false);
  assert.equal(isValidTwilioSignature(TOKEN, SIGNATURE, `${URL}&x=1`, PARAMS), false);
});
