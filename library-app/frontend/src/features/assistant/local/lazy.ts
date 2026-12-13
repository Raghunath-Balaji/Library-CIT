// Dynamic imports live here so the engine (and the repositories only the free path needs) stay out of the entry chunk.
// Tests mock this module, like features/lazy.tsx.
export const loadEngine = () => import('./loader');
export const loadRequestRepository = () => import('../../../services/requestRepository');
export const loadRoadmapRepository = () => import('../../../services/roadmapRepository');
