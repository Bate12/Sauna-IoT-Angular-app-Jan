/*
 * Model odpovídá JSONu budoucího API:
 * - id je string UUID (na backendu Guid)
 * - datum je ISO string (JSON.parse ani API nevrací objekty Date)
 */
export type PowerState = 'on' | 'off';
export type TempUnit = 'c' | 'f';
export type HistoryEventType = 'power' | 'temperature' | 'unit';

export interface SaunaHistoryRecord {
  id: string;
  timestamp: string;
  type: HistoryEventType;
  message: string;
  power: PowerState;
  targetTemp: number;
  tempUnit: TempUnit;
}

export interface Sauna {
  id: string;
  name: string;
  createdAt: string;
  power?: PowerState;
  /** Kdy byla sauna zapnuta (ISO string); null / chybí, když je vypnutá. Z toho se počítá timer. */
  turnedOnAt?: string | null;
  tempUnit?: TempUnit;
  targetTemp?: number;
  /** Po kolika minutách od zapnutí se sauna sama vypne; null / chybí = nevypíná se. */
  autoOffMinutes?: number | null;
  /** Skutečná teplota v sauně ve °C (z čidla / backendu); chybí, dokud ji nikdo nenahlásí. */
  currentTemp?: number;
  history?: SaunaHistoryRecord[];
}

/** Data pro vytvoření sauny – zbytek (id, datum, stav) doplní repository. */
export type NewSauna = Pick<Sauna, 'name'>;
