/*
 * Naplánovaný příkaz pro saunu: zapnout nebo vypnout ji v určitý čas.
 * Ukládá se absolutní čas provedení (executeAt), ne „za kolik minut“ –
 * je to nezávislé na tom, kdy se data načtou, a backend s tím umí pracovat stejně.
 */
export type SaunaCommandAction = 'turnOn' | 'turnOff';

export interface SaunaCommand {
  id: string;
  saunaId: string;
  action: SaunaCommandAction;
  /** Kdy se má příkaz provést (ISO string). */
  executeAt: string;
  createdAt: string;
}

/** Data pro vytvoření příkazu – id a createdAt doplní repository. */
export type NewSaunaCommand = Pick<SaunaCommand, 'saunaId' | 'action' | 'executeAt'>;
