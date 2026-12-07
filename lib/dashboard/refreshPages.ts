export const REFRESH_PAGES = ['/', '/about', '/support', '/schedule', '/skins', '/stages/browse', '/story'] as const;
export type RefreshPage = typeof REFRESH_PAGES[number];
export const PAGE_NAMES: Record<RefreshPage, string> = {
  '/': 'Home', '/about': 'About', '/support': 'Support', '/schedule': 'Schedule', '/skins': 'Skins', '/stages/browse': 'Stages', '/story': 'Story',
};

export interface MaintenanceStatus {
  published: string | null;
  checkedAt: string;
  historyAvailable: boolean;
  pages: {
    route: RefreshPage;
    href: string;
    served: string | null;
    lastRefresh: string | null;
  }[];
}
