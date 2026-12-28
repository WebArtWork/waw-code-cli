/** 2026-12-28; an empty text when there is no date. */
export const formatDate = (date) => date?.toISOString().slice(0, 10) ?? '';
