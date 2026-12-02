import type { AppState, ArtistOrder, Job } from "../types";

export const artistOrderOptions: {
  value: ArtistOrder;
  label: string;
  description: string;
}[] = [
  {
    value: "random",
    label: "랜덤",
    description: "추첨된 작가 태그 순서를 매번 무작위로 섞습니다.",
  },
  {
    value: "weight_asc",
    label: "가중치 오름차순",
    description:
      "추첨된 작가 태그를 가중치가 낮은 순서대로 정렬합니다. 같은 가중치는 무작위로 배치됩니다.",
  },
  {
    value: "weight_desc",
    label: "가중치 내림차순",
    description:
      "추첨된 작가 태그를 가중치가 높은 순서대로 정렬합니다. 같은 가중치는 무작위로 배치됩니다.",
  },
];

export const imageSizes: Record<string, [number, number]> = {
  portrait: [832, 1216],
  landscape: [1216, 832],
  square: [1024, 1024],
};

export const jobStatusNames: Record<string, string> = {
  queued: "대기",
  running: "생성 중",
  cancelling: "중지 중",
  cancelled: "중지됨",
  done: "완료",
  failed: "오류",
};

export const isActiveJob = (j: Job) =>
  ["queued", "running", "cancelling"].includes(j.status);

export const historyLabel = (h: AppState["history"][number]) =>
  h.preset ||
  [h.base_preset, h.character_preset].filter(Boolean).join(" · ") ||
  "생성 기록";

/**
 * Mirrors the engine's `parse_artist_tags` for one chunk: strips a leading
 * `1.2::` weight and trailing `::`, and returns "" when there is no `artist:`.
 */
export function parseArtistTag(raw: string, underscoreSpaces = false) {
  const item = raw.trim().replace(/^[+-]?\d+(?:\.\d+)?\s*::\s*/, "");
  const start = item.toLowerCase().indexOf("artist:");
  if (start < 0) return "";
  let tag = item
    .slice(start)
    .trim()
    .replace(/\s*::\s*$/, "")
    .trim();
  if (underscoreSpaces && tag) {
    const prefix = tag.slice(0, 7);
    const body = tag.slice(7).trim();
    tag = body ? prefix + body.replace(/\s+/g, "_") : "";
  }
  return tag;
}

/** Splits pasted text the way the engine does (commas and line breaks). */
export function splitArtistText(text: string) {
  return text
    .split(/[,\r\n]+/)
    .map((t) => t.trim())
    .filter(Boolean);
}

/** Number of distinct artists the engine will draw from (disabled ones excluded). */
export function artistCount(
  tags: string[],
  disabled: string[] = [],
  underscoreSpaces = false,
) {
  const off = new Set(disabled.map((t) => parseArtistTag(t, underscoreSpaces)));
  return new Set(
    splitArtistText(tags.join("\n"))
      .map((t) => parseArtistTag(t, underscoreSpaces))
      .filter((t) => t && !off.has(t)),
  ).size;
}

/** False when any numeric field in the draft is NaN/Infinity (an emptied input). */
export function finiteDraft(value: unknown): boolean {
  if (typeof value === "number") return Number.isFinite(value);
  if (value && typeof value === "object")
    return Object.values(value).every(finiteDraft);
  return true;
}
