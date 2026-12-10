import { hukamnamaExcerpt } from "./excerpt";
import type { LiveHukamnama } from "./liveSource";
import type { StudioState } from "./types";

/** Manual URL imports remain fully editable; automatic sources may use a media-sized excerpt. */
export function loadedContent(record: LiveHukamnama) {
  if (record.manualUrl) {
    return {
      original: record.original,
      translation: record.translation,
      fullOriginal: undefined,
      fullTranslation: undefined,
    };
  }

  const excerpt = hukamnamaExcerpt(record.original, record.translation);
  return excerpt.error || excerpt.warning
    ? { original: record.original, translation: record.translation, fullOriginal: undefined, fullTranslation: undefined }
    : { original: excerpt.original, translation: excerpt.translation, fullOriginal: record.original, fullTranslation: record.translation };
}

export function captionContent<T extends Pick<StudioState, "original" | "translation" | "fullOriginal" | "fullTranslation">>(state: T) {
  return { ...state, original: state.fullOriginal ?? state.original, translation: state.fullTranslation ?? state.translation };
}
