import { useEffect, useMemo, useState } from 'react';
import { dayOf } from '../../../shared/writing/days';
import { type Progress, progressOf } from '../../../shared/writing/goals';
import type { App } from '../../app';
import { useStore } from '../../store';

/** Today, which changes by itself if the app's left open overnight. */
export function useToday(): string {
  const [today, setToday] = useState(() => dayOf(Date.now()));
  useEffect(() => {
    const timer = setInterval(() => setToday(dayOf(Date.now())), 60_000);
    return () => clearInterval(timer);
  }, []);
  return today;
}

/** How each of your goals is going. */
export function useGoals(app: App): Progress[] {
  const { goals } = useStore(app.preferences);
  const days = useStore(app.diary.days);
  const today = useToday();
  return useMemo(() => progressOf(goals, days, today), [goals, days, today]);
}
