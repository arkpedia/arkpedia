import { nextZurichNoon, type ShopReviewStatus } from '@/lib/skin-shop-review/model';
import sample from './skinShopReviewDemo.json';

const key = 'arkpedia-preview-skin-shop-review';
export function skinShopReviewDemo(init?: RequestInit) {
  const now = Date.now();
  const stored = sessionStorage.getItem(key);
  const initial: ShopReviewStatus = {
    candidate: { ...sample, preparedAt: new Date(now).toISOString() },
    liveId: null, held: false, publishAt: nextZurichNoon(now),
  };
  const state: ShopReviewStatus = stored ? JSON.parse(stored) : initial;
  if (!state.held && state.publishAt !== null && now >= state.publishAt) state.liveId = sample.id;
  if (init?.method === 'POST') {
    const { action, id } = JSON.parse(String(init.body));
    if (id !== sample.id || state.liveId === id) return Response.json({ error: 'This candidate changed.' }, { status: 409 });
    if (action === 'hold') state.held = true;
    else if (action === 'resume') { state.held = false; state.publishAt = nextZurichNoon(now); }
    else if (action === 'publish') { state.liveId = id; state.held = false; }
  }
  sessionStorage.setItem(key, JSON.stringify(state));
  return Response.json(state);
}
