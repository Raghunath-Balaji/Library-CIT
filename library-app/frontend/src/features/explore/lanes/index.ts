import type { Lane, LaneRoute, LaneRow } from './types';
import { LANE as V6 } from './v6';
import { LANE as V7 } from './v7';
import { LANE as V8 } from './v8';
import { LANE as V9 } from './v9';

/** Never edited again: lanes edit only their own vN.ts. Row order on ExploreHome: V7, V8 roadmaps, V6, V8 requests, V9. */
export const LANES: Lane[] = [V7, V8, V6, V9];

const order = ['reels', 'roadmaps', 'clubs', 'techweekly', 'requests', 'assistant'];
const rank = (k: string) => (order.indexOf(k) === -1 ? order.length : order.indexOf(k));

export const LANE_ROWS: LaneRow[] = LANES.flatMap((l) => l.rows).sort((a, b) => rank(a.key) - rank(b.key));
export const LANE_ROUTES: Record<string, LaneRoute> = Object.assign({}, ...LANES.map((l) => l.routes));
