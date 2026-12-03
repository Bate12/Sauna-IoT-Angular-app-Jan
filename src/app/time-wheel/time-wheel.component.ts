import { Component, OnInit, model, signal } from '@angular/core';
import { IonPicker, IonPickerColumn, IonPickerColumnOption } from '@ionic/angular';

/**
 * Kolikrát se hodnoty v kolečku zopakují. Začíná se v prostřední kopii,
 * takže se dá točit oběma směry „dokola“ (00 → 23 → 00 …).
 */
const COPIES = 21;
const MIDDLE_COPY = Math.floor(COPIES / 2);

function repeatOptions(count: number): { value: number; label: string }[] {
  return Array.from({ length: count * COPIES }, (_, i) => ({
    value: i,
    label: String(i % count).padStart(2, '0'),
  }));
}

/**
 * Výběr času dne ve 24h formátu pomocí dvou scrollovacích koleček (hodiny : minuty).
 * Hodnota je v minutách od půlnoci (two-way binding přes [(value)]).
 */
@Component({
  selector: 'app-time-wheel',
  templateUrl: 'time-wheel.component.html',
  styleUrls: ['time-wheel.component.scss'],
  imports: [IonPicker, IonPickerColumn, IonPickerColumnOption],
})
export class TimeWheelComponent implements OnInit {
  /** Čas dne v minutách od půlnoci (výchozí 18:00). */
  readonly value = model(18 * 60);

  readonly hourOptions = repeatOptions(24);
  readonly minuteOptions = repeatOptions(60);

  /** Index vybrané položky v kolečku (ne hodnota) – aby kolečko neskákalo mezi kopiemi. */
  readonly hourIndex = signal(0);
  readonly minuteIndex = signal(0);

  ngOnInit(): void {
    const minutes = this.value();
    this.hourIndex.set(MIDDLE_COPY * 24 + Math.floor(minutes / 60));
    this.minuteIndex.set(MIDDLE_COPY * 60 + (minutes % 60));
  }

  onHourChange(index: unknown): void {
    this.hourIndex.set(Number(index));
    this.emit();
  }

  onMinuteChange(index: unknown): void {
    this.minuteIndex.set(Number(index));
    this.emit();
  }

  private emit(): void {
    this.value.set((this.hourIndex() % 24) * 60 + (this.minuteIndex() % 60));
  }
}
