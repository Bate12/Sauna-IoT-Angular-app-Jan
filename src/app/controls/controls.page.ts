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
import { power, timerOutline } from 'ionicons/icons';
import { PowerState, TempUnit } from '../data/sauna.model';
import { SaunaCommandAction } from '../data/sauna-command.model';
import { SaunaPickerComponent } from '../sauna-picker/sauna-picker.component';
import { SaunaService } from '../services/sauna.service';
import { TimeDialComponent } from '../time-dial/time-dial.component';

const DEFAULT_MIN_C = 20;
const DEFAULT_MAX_C = 65;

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
    IonSelect,
    IonSelectOption,
    IonText,
    IonTitle,
    IonToolbar,
    SaunaPickerComponent,
    TimeDialComponent,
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

  // --- Teplota (slider + jednotka) ---
  readonly tempUnit = computed<TempUnit>(() => this.sauna()?.tempUnit ?? 'c');

  readonly minTemp = computed(() =>
    this.tempUnit() === 'c' ? DEFAULT_MIN_C : this.celsiusToFahrenheit(DEFAULT_MIN_C),
  );

  readonly maxTemp = computed(() =>
    this.tempUnit() === 'c' ? DEFAULT_MAX_C : this.celsiusToFahrenheit(DEFAULT_MAX_C),
  );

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

  constructor() {
    addIcons({ power, timerOutline });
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
    const max = nextUnit === 'c' ? DEFAULT_MAX_C : this.celsiusToFahrenheit(DEFAULT_MAX_C);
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
    this.delay.set(30);
    this.action.set(this.isOn() ? 'turnOff' : 'turnOn');
    this.timerError.set(null);
    this.isTimerOpen.set(true);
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

  private formatTime(date: Date): string {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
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
