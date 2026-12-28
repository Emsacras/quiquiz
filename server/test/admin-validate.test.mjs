import assert from "node:assert/strict";
import test from "node:test";
import { moderationErrorMessage } from "../../public/js/moderation-errors.js";

test("moderation error codes map to readable French", () => {
  assert.match(moderationErrorMessage("download"), /télécharger/i);
  assert.match(moderationErrorMessage("url"), /URL/i);
  assert.equal(moderationErrorMessage("xyz", 400), "Échec de la modération (xyz).");
  assert.match(moderationErrorMessage("", 401), /administrateur/i);
});