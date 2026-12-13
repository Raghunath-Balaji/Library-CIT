import type React from 'react';

/** A row on ExploreHome that opens a lane screen. */
export interface LaneRow {
  key: string;
  title: string;
  subtitle: string;
  testID: string;
}
export interface LaneRoute {
  title: string;
  /** Wrap heavy screens in React.lazy so students download them only when opened. */
  screen: React.ComponentType<any>;
}
export interface Lane {
  rows: LaneRow[];
  routes: Record<string, LaneRoute>;
}
