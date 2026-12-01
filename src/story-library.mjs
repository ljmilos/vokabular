// Saved AI stories are kept per authenticated user in this browser.
// Reopening/searching/deleting a saved story never sends an AI request.
export const STORY_STORAGE_PREFIX = "vocab_ai_stories_v1:";

function keyFor(userId) {
  if (!userId || typeof userId !== "string") throw new Error("Prijavi se da bi sačuvao priču.");
  return STORY_STORAGE_PREFIX + userId;
}

export function loadSavedStories(userId, storage = globalThis.localStorage) {
  if (!userId) return [];
  const value = storage.getItem(keyFor(userId));
  if (!value) return [];
  const parsed = JSON.parse(value);
  if (!Array.isArray(parsed)) throw new Error("Biblioteka priča ne može da se pročita.");
  return parsed.filter(story => story && typeof story.id === "string" &&
    typeof story.title === "string" && Array.isArray(story.paragraphs) &&
    typeof story.serbian === "string")
    .sort((a, b) => String(b.savedAt || "").localeCompare(String(a.savedAt || "")));
}

export function saveStoryLocally(userId, story, storage = globalThis.localStorage) {
  if (!story?.id || !story?.title || !Array.isArray(story.paragraphs) || !story.paragraphs.length ||
      typeof story.serbian !== "string") throw new Error("Priča nije kompletna za čuvanje.");
  const existing = loadSavedStories(userId, storage);
  if (existing.some(x => x.id === story.id)) return existing;
  const next = [{...story, savedAt: new Date().toISOString()}, ...existing];
  storage.setItem(keyFor(userId), JSON.stringify(next));
  return next;
}

export function deleteStoryLocally(userId, id, storage = globalThis.localStorage) {
  const next = loadSavedStories(userId, storage).filter(story => story.id !== id);
  storage.setItem(keyFor(userId), JSON.stringify(next));
  return next;
}

export function searchSavedStories(stories, query) {
  const needle = String(query || "").trim().toLocaleLowerCase("sr");
  if (!needle) return stories;
  return stories.filter(story => [
    story.title, story.titleSr, ...(story.paragraphs || []),
    story.serbian, ...(story.usedWords || []), ...(story.selectionWords || []), story.category
  ].some(value => String(value || "").toLocaleLowerCase("sr").includes(needle)));
}
