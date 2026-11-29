// Hypergryph's 2026 Thanksgiving announcement links this CN pool to the
// event. Prefer a future explicit link from the official Global catalogue.
export function linkedBannerEvent(banner) {
  return banner.linked_event ?? (banner.cnPoolId === 'LIMITED_79_0_1' ? "[Side Story – Celebration] Vremya, v Put'!" : null);
}
