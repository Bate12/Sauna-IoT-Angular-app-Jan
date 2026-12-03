import { Component, ElementRef, computed, input, model, viewChild } from '@angular/core';

const SIZE = 240;
const CENTER = SIZE / 2;
const RADIUS = 100;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
/** Jedna celá otáčka = 60 minut; další otáčky přidávají hodiny. */
const MINUTES_PER_TURN = 60;

/**
 * Kruhový volič času: tažením prstu po kruhu po směru hodinových ručiček čas přibývá,
 * proti směru ubývá. Hodnota je v minutách (two-way binding přes [(value)]).
 */
@Component({
  selector: 'app-time-dial',
  templateUrl: 'time-dial.component.html',
  styleUrls: ['time-dial.component.scss'],
})
export class TimeDialComponent {
  /** Zvolená doba v minutách. */
  readonly value = model(30);
  /** Maximální doba v minutách (výchozí 12 h). */
  readonly max = input(12 * 60);

  readonly size = SIZE;
  readonly center = CENTER;
  readonly radius = RADIUS;
  readonly circumference = CIRCUMFERENCE;

  /** Značky po 5 minutách (12 kusů), delší každých 15 minut. */
  readonly ticks = Array.from({ length: 12 }, (_, i) => {
    const angle = (i / 12) * 2 * Math.PI;
    const outer = RADIUS - 16;
    const inner = outer - (i % 3 === 0 ? 10 : 5);
    return {
      x1: CENTER + inner * Math.sin(angle),
      y1: CENTER - inner * Math.cos(angle),
      x2: CENTER + outer * Math.sin(angle),
      y2: CENTER - outer * Math.cos(angle),
    };
  });

  /** Jak velká část aktuální otáčky je vyplněná (0–1). */
  private readonly fraction = computed(() => {
    const v = this.value();
    if (v <= 0) return 0;
    const rest = v % MINUTES_PER_TURN;
    return rest === 0 ? 1 : rest / MINUTES_PER_TURN;
  });

  readonly dashOffset = computed(() => CIRCUMFERENCE * (1 - this.fraction()));

  readonly knob = computed(() => {
    const angle = this.fraction() * 2 * Math.PI;
    return { x: CENTER + RADIUS * Math.sin(angle), y: CENTER - RADIUS * Math.cos(angle) };
  });

  readonly label = computed(() => formatDuration(this.value()));

  private readonly svg = viewChild.required<ElementRef<SVGSVGElement>>('svg');
  private dragging = false;
  private lastAngle = 0;
  /** Přesná (nezaokrouhlená) hodnota během tažení, aby se drobné pohyby neztrácely. */
  private exact = 0;

  onPointerDown(event: PointerEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.svg().nativeElement.setPointerCapture(event.pointerId);
    this.dragging = true;
    this.lastAngle = this.angleOf(event);
    this.exact = this.value();
  }

  onPointerMove(event: PointerEvent): void {
    if (!this.dragging) return;
    event.preventDefault();

    const angle = this.angleOf(event);
    let delta = angle - this.lastAngle;
    // Přechod přes „12 hodin“ – vezmeme kratší cestu, takže otáčky se sčítají.
    if (delta > Math.PI) delta -= 2 * Math.PI;
    if (delta < -Math.PI) delta += 2 * Math.PI;
    this.lastAngle = angle;

    this.exact = clamp(this.exact + (delta / (2 * Math.PI)) * MINUTES_PER_TURN, 0, this.max());
    this.value.set(Math.round(this.exact));
  }

  onPointerUp(): void {
    this.dragging = false;
  }

  /** Ovládání klávesnicí (přístupnost): šipky ±1 min, PageUp/PageDown ±15 min. */
  onKeyDown(event: KeyboardEvent): void {
    const step: Record<string, number> = {
      ArrowUp: 1,
      ArrowRight: 1,
      ArrowDown: -1,
      ArrowLeft: -1,
      PageUp: 15,
      PageDown: -15,
    };
    if (event.key in step) {
      event.preventDefault();
      this.value.set(clamp(this.value() + step[event.key], 0, this.max()));
    } else if (event.key === 'Home') {
      event.preventDefault();
      this.value.set(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      this.value.set(this.max());
    }
  }

  /** Úhel bodu dotyku od středu kruhu: 0 = nahoře, roste po směru hodinových ručiček. */
  private angleOf(event: PointerEvent): number {
    const rect = this.svg().nativeElement.getBoundingClientRect();
    const dx = event.clientX - (rect.left + rect.width / 2);
    const dy = event.clientY - (rect.top + rect.height / 2);
    const angle = Math.atan2(dx, -dy);
    return angle < 0 ? angle + 2 * Math.PI : angle;
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Doba v minutách jako text, např. „45 min“, „2 h“, „1 h 30 min“. */
export function formatDuration(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}
