import React from 'react';
import type { AdminCmsHomeProps } from './AdminCmsHome';

/** The only way non-CMS code reaches the content screens: one lazy chunk, so students never download it. */
export const LazyAdminCmsHome: React.LazyExoticComponent<React.FC<AdminCmsHomeProps>> = React.lazy(() =>
  import('./AdminCmsHome').then((m) => ({ default: m.AdminCmsHome }))
);
