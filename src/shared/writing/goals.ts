import { hair, type Measure, measures, weekStart, writtenBetween, type WritingDays } from './days';

export const periods = ['day', 'week'] as const;
export type Period = (typeof periods)[number];

/** Something to aim for, such as 500 words each day. There's never more than one of each kind. */
export interface Goal {
  measure: Measure;
  period: Period;
  amount: number;
}

export interface Progress extends Goal {
  done: number;
  isReached: boolean;
}

/** The biggest goal that makes sense, so a slip of the keyboard can't fill the window with zeros. */
export const mostOf: Record<Measure, number> = { words: 100_000, pages: 1000, minutes: 7 * 24 * 60 };

export const isGoal = ({ measure, period, amount }: Partial<Goal>): boolean =>
  measures.includes(measure!) && periods.includes(period!) && typeof amount === 'number' && amount > 0 && amount <= mostOf[measure!];

/** Changes one goal, and keeps them in the same order. Null takes it away. */
export function withGoal(goals: Goal[], measure: Measure, period: Period, amount: number | null): Goal[] {
  const others = goals.filter((goal) => goal.measure !== measure || goal.period !== period);
  const all = amount === null ? others : [...others, { measure, period, amount }];
  const place = (goal: Goal) => periods.indexOf(goal.period) * measures.length + measures.indexOf(goal.measure);
  return all.sort((a, b) => place(a) - place(b));
}

/** How each goal's going. A week starts on Monday. */
export function progressOf(goals: Goal[], days: WritingDays, today: string): Progress[] {
  const written: Record<Period, ReturnType<typeof writtenBetween>> = {
    day: writtenBetween(days, today, today),
    week: writtenBetween(days, weekStart(today), today),
  };
  return goals.map((goal) => {
    const done = written[goal.period][goal.measure];
    return { ...goal, done, isReached: done >= goal.amount - hair };
  });
}
