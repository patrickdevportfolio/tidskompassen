// Increment the visible V-number for every shipped helper change. The embedded
// version in public/hypergene-helper.js must match; the URL builder enforces it.
export const HYPERGENE_HELPER_VERSION = "V5";

export function hypergeneBookmarkletUrl(script: string) {
  if (!script.includes(`const version = "${HYPERGENE_HELPER_VERSION}";`)) {
    throw new Error("Fel version av hjälpen hämtades. Ladda om sidan och försök igen.");
  }
  const wrapped = `void function () { try {\n${script}\n} catch (error) { alert("Hypergene ${HYPERGENE_HELPER_VERSION} kunde inte starta: " + (error && error.message ? error.message : String(error))); } }();`;
  return `javascript:${encodeURIComponent(wrapped)}`;
}
