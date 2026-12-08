import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonModal,
  IonRadio,
  IonRadioGroup,
  IonRange,
  IonSegment,
  IonSegmentButton,
  IonSelect,
  IonSelectOption,
  IonText,
  IonTitle,
  IonToolbar,
  RangeCustomEvent,
  SelectCustomEvent,
  ToastController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  arrowBack,
  close,
  moonOutline,
  power,
  repeatOutline,
  thermometerOutline,
  timerOutline,
} from 'ionicons/icons';
import { PowerState, TempUnit } from '../data/sauna.model';
import { SaunaCommandAction } from '../data/sauna-command.model';
import { SaunaSchedule } from '../data/sauna-schedule.model';
import { SaunaPickerComponent } from '../sauna-picker/sauna-picker.component';
import { SaunaService } from '../services/sauna.service';
import { TimeDialComponent, formatDuration } from '../time-dial/time-dial.component';
import { TimeWheelComponent } from '../time-wheel/time-wheel.component';

const DEFAULT_MIN_C = 20;
const DEFAULT_MAX_C = 65;

/** Dny v týdnu od pondělí; value odpovídá Date.getDay() (0 = neděle). */
const WEEK_DAYS = [
  { value: 1, short: 'Mon', long: 'Monday' },
  { value: 2, short: 'Tue', long: 'Tuesday' },
  { value: 3, short: 'Wed', long: 'Wednesday' },
  { value: 4, short: 'Thu', long: 'Thursday' },
  { value: 5, short: 'Fri', long: 'Friday' },
  { value: 6, short: 'Sat', long: 'Saturday' },
  { value: 0, short: 'Sun', long: 'Sunday' },
];

@Component({
  selector: 'app-controls',
  templateUrl: 'controls.page.html',
  styleUrls: ['controls.page.scss'],
  imports: [
    IonButton,
    IonButtons,
    IonContent,
    IonHeader,
    IonIcon,
    IonItem,
    IonLabel,
    IonModal,
    IonRadio,
    IonRadioGroup,
    IonRange,
    IonSegment,
    IonSegmentButton,
    IonSelect,
    IonSelectOption,
    IonText,
    IonTitle,
    IonToolbar,
    SaunaPickerComponent,
    TimeDialComponent,
    TimeWheelComponent,
  ],
})
export class ControlsPage {
  readonly saunaService = inject(SaunaService);
  private readonly toastCtrl = inject(ToastController);

  readonly sauna = this.saunaService.selected;
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);

  // --- Zapnutí / vypnutí (velké tlačítko) ---
  readonly powerState = computed<PowerState>(() => this.sauna()?.power ?? 'off');
  readonly isOn = computed(() => this.powerState() === 'on');

  /** Aktuální čas, tiká každou sekundu → přepočítá timer. */
  private readonly now = signal(Date.now());

  /** Jak dlouho je sauna zapnutá (HH:MM:SS); null, když čas zapnutí neznáme. */
  readonly elapsed = computed(() => {
    const turnedOnAt = this.sauna()?.turnedOnAt;
    if (!this.isOn() || !turnedOnAt) return null;
    const seconds = Math.max(0, Math.floor((this.now() - Date.parse(turnedOnAt)) / 1000));
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    return [h, m, s].map((n) => String(n).padStart(2, '0')).join(':');
  });

  // --- Auto turn off (sauna se sama vypne X minut po zapnutí) ---
  readonly formatDuration = formatDuration;
  readonly isAutoOffOpen = signal(false);
  /** Hodnota na kolečku, než ji uživatel uloží. */
  readonly autoOffDraft = signal(60);

  readonly autoOffLabel = computed(() => {
    const minutes = this.sauna()?.autoOffMinutes;
    return minutes ? formatDuration(minutes) : 'Never';
  });

  /** Kdy se právě zapnutá sauna vypne (HH:MM); null, když se nevypne. */
  readonly autoOffAtLabel = computed(() => {
    const sauna = this.sauna();
    const offAt = sauna ? this.saunaService.autoOffAt(sauna) : null;
    return offAt === null ? null : this.formatTime(new Date(offAt));
  });

  // --- Teplota (slider + jednotka) ---
  readonly tempUnit = computed<TempUnit>(() => this.sauna()?.tempUnit ?? 'c');

  readonly maxTempC = computed(() => this.sauna()?.maxTemp ?? DEFAULT_MAX_C);

  readonly minTemp = computed(() =>
    this.tempUnit() === 'c' ? DEFAULT_MIN_C : this.celsiusToFahrenheit(DEFAULT_MIN_C),
  );

  readonly maxTemp = computed(() =>
    this.tempUnit() === 'c' ? this.maxTempC() : this.celsiusToFahrenheit(this.maxTempC()),
  );

  /** Skutečná teplota v aktuální jednotce; null, když ji zatím neznáme. */
  readonly actualTemp = computed(() => {
    const celsius = this.sauna()?.currentTemp;
    if (celsius == null) return null;
    return this.tempUnit() === 'c' ? Math.round(celsius) : this.celsiusToFahrenheit(celsius);
  });

  readonly tempValue = computed(() => {
    const fallback = this.tempUnit() === 'c' ? 40 : 104;
    return this.clampTemp(this.sauna()?.targetTemp ?? fallback);
  });

  // --- Timer (otočný volič + volba zapnout / vypnout) ---
  readonly isTimerOpen = signal(false);
  readonly scheduling = signal(false);
  readonly timerError = signal<string | null>(null);
  /** Za kolik minut se má příkaz provést. */
  readonly delay = signal(30);
  /** Co se má v daný čas stát – při otevření se předvybere opak aktuálního stavu. */
  readonly action = signal<SaunaCommandAction>('turnOn');

  readonly canSchedule = computed(() => this.delay() > 0 && !this.scheduling());

  /** Kdy se příkaz provede (HH:MM) – pro náhled ve formuláři. */
  readonly executeAtLabel = computed(() =>
    this.formatTime(new Date(this.now() + this.delay() * 60_000)),
  );

  // --- Pravidelné zapínání (Weekly) ---
  /** Režim okna Timer: jednorázově za určitou dobu / pravidelně v týdnu. */
  readonly timerMode = signal<'once' | 'weekly'>('once');
  readonly weekDays = WEEK_DAYS;
  readonly scheduleDays = signal<number[]>([]);
  /** Čas zapnutí v minutách od půlnoci (nastavuje se otočným kolečkem). */
  readonly scheduleMinutes = signal(18 * 60);
  /** Čas zapnutí ve 24h formátu "HH:MM". */
  readonly scheduleTime = computed(() => {
    const m = this.scheduleMinutes();
    return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  });
  readonly schedules = this.saunaService.selectedSchedules;

  readonly canSaveSchedule = computed(() => this.scheduleDays().length > 0 && !this.scheduling());

  constructor() {
    addIcons({
      arrowBack,
      close,
      moonOutline,
      power,
      repeatOutline,
      thermometerOutline,
      timerOutline,
    });
    const timer = setInterval(() => this.now.set(Date.now()), 1000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  /** Přepne saunu přes SaunaService.updateControls (zapíše se i do historie). */
  async toggle(): Promise<void> {
    const sauna = this.sauna();
    if (!sauna || this.busy()) return;

    const wasOn = this.isOn();
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.saunaService.updateControls(sauna.id, { power: wasOn ? 'off' : 'on' });
      this.now.set(Date.now());
    } catch (e) {
      console.error(e);
      this.error.set(wasOn ? 'Failed to turn the sauna off.' : 'Failed to turn the sauna on.');
    } finally {
      this.busy.set(false);
    }
  }

  openAutoOff(): void {
    this.autoOffDraft.set(this.sauna()?.autoOffMinutes ?? 60);
    this.isAutoOffOpen.set(true);
  }

  closeAutoOff(): void {
    this.isAutoOffOpen.set(false);
  }

  /** Uloží dobu auto vypnutí; null = sauna se sama nevypíná. */
  async saveAutoOff(minutes: number | null): Promise<void> {
    const sauna = this.sauna();
    if (!sauna) return;
    try {
      await this.saunaService.updateControls(sauna.id, { autoOffMinutes: minutes });
      this.closeAutoOff();
    } catch (e) {
      console.error(e);
      this.error.set('Failed to save auto turn off.');
      this.closeAutoOff();
    }
  }

  async onUnitChange(event: SelectCustomEvent): Promise<void> {
    const sauna = this.sauna();
    const nextUnit = event.detail.value;
    if (!sauna || (nextUnit !== 'c' && nextUnit !== 'f') || nextUnit === this.tempUnit()) {
      return;
    }

    const converted =
      nextUnit === 'f'
        ? this.celsiusToFahrenheit(this.tempValue())
        : this.fahrenheitToCelsius(this.tempValue());

    const min = nextUnit === 'c' ? DEFAULT_MIN_C : this.celsiusToFahrenheit(DEFAULT_MIN_C);
    const max = nextUnit === 'c' ? this.maxTempC() : this.celsiusToFahrenheit(this.maxTempC());
    const clamped = Math.min(max, Math.max(min, Math.round(converted)));

    await this.saunaService.updateControls(sauna.id, {
      tempUnit: nextUnit,
      targetTemp: clamped,
    });
  }

  async onTempChange(event: RangeCustomEvent): Promise<void> {
    const sauna = this.sauna();
    const value = event.detail.value;
    if (!sauna || typeof value !== 'number') return;

    const clamped = this.clampTemp(value);
    if (clamped !== this.tempValue()) {
      await this.saunaService.updateControls(sauna.id, { targetTemp: clamped });
    }
  }

  openTimer(): void {
    this.timerMode.set('once');
    this.delay.set(30);
    this.action.set(this.isOn() ? 'turnOff' : 'turnOn');
    this.scheduleDays.set([]);
    this.scheduleMinutes.set(18 * 60);
    this.timerError.set(null);
    this.isTimerOpen.set(true);
  }

  toggleDay(day: number): void {
    this.scheduleDays.update((days) =>
      days.includes(day) ? days.filter((d) => d !== day) : [...days, day],
    );
  }

  async saveSchedule(): Promise<void> {
    const sauna = this.sauna();
    if (!sauna || !this.canSaveSchedule()) return;

    this.scheduling.set(true);
    this.timerError.set(null);
    try {
      const schedule = await this.saunaService.addSchedule(
        sauna.id,
        this.scheduleDays(),
        this.scheduleTime(),
      );
      this.closeTimer();
      const toast = await this.toastCtrl.create({
        message: `${sauna.name} will turn on ${this.scheduleLabel(schedule)}.`,
        duration: 3000,
        position: 'top',
      });
      await toast.present();
    } catch (e) {
      this.timerError.set(e instanceof Error ? e.message : 'Failed to save the schedule.');
    } finally {
      this.scheduling.set(false);
    }
  }

  /** Zastaví (smaže) pravidelnou rutinu. */
  async removeSchedule(schedule: SaunaSchedule): Promise<void> {
    try {
      await this.saunaService.removeSchedule(schedule.id);
    } catch (e) {
      console.error(e);
      this.error.set('Failed to stop the routine.');
    }
  }

  /** Např. "every Mon, Wed, Fri at 18:00" nebo "every day at 07:30". */
  scheduleLabel(schedule: Pick<SaunaSchedule, 'days' | 'time'>): string {
    const days =
      schedule.days.length === 7
        ? 'day'
        : WEEK_DAYS.filter((d) => schedule.days.includes(d.value))
            .map((d) => d.short)
            .join(', ');
    return `every ${days} at ${schedule.time}`;
  }

  closeTimer(): void {
    this.isTimerOpen.set(false);
  }

  async schedule(): Promise<void> {
    const sauna = this.sauna();
    if (!sauna || !this.canSchedule()) return;

    this.scheduling.set(true);
    this.timerError.set(null);
    try {
      const command = await this.saunaService.scheduleCommand(
        sauna.id,
        this.action(),
        this.delay(),
      );
      this.closeTimer();
      const verb = command.action === 'turnOn' ? 'turn on' : 'turn off';
      const toast = await this.toastCtrl.create({
        message: `${sauna.name} will ${verb} at ${this.formatTime(new Date(command.executeAt))}.`,
        duration: 3000,
        position: 'top',
      });
      await toast.present();
    } catch (e) {
      this.timerError.set(e instanceof Error ? e.message : 'Failed to set the timer.');
    } finally {
      this.scheduling.set(false);
    }
  }

  /** Čas ve 24h formátu (HH:MM). */
  private formatTime(date: Date): string {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  }

  private clampTemp(value: number): number {
    return Math.min(this.maxTemp(), Math.max(this.minTemp(), Math.round(value)));
  }

  private celsiusToFahrenheit(celsius: number): number {
    return Math.round((celsius * 9) / 5 + 32);
  }

  private fahrenheitToCelsius(fahrenheit: number): number {
    return Math.round(((fahrenheit - 32) * 5) / 9);
  }
}
