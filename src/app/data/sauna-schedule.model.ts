/*
 * Pravidelné zapínání sauny: ve vybrané dny v týdnu v daný čas.
 */
export interface SaunaSchedule {
  id: string;
  saunaId: string;
  /** Dny v týdnu jako v Date.getDay(): 0 = neděle, 1 = pondělí … 6 = sobota. */
  days: number[];
  /** Čas zapnutí ve formátu "HH:MM" (místní čas zařízení). */
  time: string;
  createdAt: string;
}

/** Data pro vytvoření rozvrhu – id a createdAt doplní repository. */
export type NewSaunaSchedule = Pick<SaunaSchedule, 'saunaId' | 'days' | 'time'>;
