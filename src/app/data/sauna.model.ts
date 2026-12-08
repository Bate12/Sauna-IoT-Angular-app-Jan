export type PowerState = 'on' | 'off';
export type TempUnit = 'c' | 'f';
export type HistoryEventType = 'power' | 'temperature' | 'unit' | 'schedule';
export type HistoryTrigger = 'manual' | 'timer';

export interface SaunaHistoryRecord {
  id: string;
  timestamp: string;
  type: HistoryEventType;
  message: string;
  power: PowerState;
  targetTemp: number;
  tempUnit: TempUnit;
  /** Zda akci vyvolal uživatel ručně nebo časovač. */
  trigger?: HistoryTrigger;
  /** Upřesnění timeru (např. Once timer / Weekly routine / Auto turn off). */
  triggerDetail?: string;
}

export interface Sauna {
  id: string;
  name: string;
  createdAt: string;
  power?: PowerState;
  turnedOnAt?: string | null;
  tempUnit?: TempUnit;
  targetTemp?: number;
  /** Maximální nastavitelná teplota sauny ve °C (výchozí 65 °C). */
  maxTemp?: number;
  autoOffMinutes?: number | null;
  currentTemp?: number;
  history?: SaunaHistoryRecord[];
}

/** Data pro vytvoření sauny – zbytek (id, datum, stav) doplní repository. */
export type NewSauna = Pick<Sauna, 'name'> & Partial<Pick<Sauna, 'maxTemp'>>;