import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  model,
  viewChild,
} from '@angular/core';

import { FabricService } from '@core/services/fabric.service';

// Selector de tela del detalle de producto (migración 012). Un <fieldset> con su <legend> «Tela» y
// radios NATIVOS (las flechas del teclado cambian de tela solas) con aspecto de círculo con la
// foto; el nombre de la elegida se ve en texto. Si se pulsa «Añadir» sin elegir, el detalle muestra
// el error (showError) y llama a focusGroup(). Mientras cargan las telas, «Cargando telas…»; si
// falla la carga, un aviso con «Reintentar». Si el producto ofrece telas pero no hay ninguna
// activa, no se muestra nada (se compra sin tela). Componente aparte: product-detail.css va justo.
@Component({
  selector: 'app-fabric-picker',
  templateUrl: './fabric-picker.html',
  styleUrl: './fabric-picker.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FabricPicker {
  private readonly fabricService = inject(FabricService);
  private readonly group = viewChild<ElementRef<HTMLFieldSetElement>>('group');

  // id de la tela elegida (null: ninguna)
  readonly selected = model<number | null>(null);
  readonly showError = input(false);

  readonly fabrics = this.fabricService.fabrics;
  readonly status = this.fabricService.status;
  readonly selectedName = computed(
    () => this.fabrics().find((fabric) => fabric.id === this.selected())?.name ?? null,
  );

  constructor() {
    this.fabricService.load();
  }

  select(id: number): void {
    this.selected.set(id);
  }

  retry(): void {
    this.fabricService.retry();
  }

  // Lleva el foco a la tela elegida o, si no hay, a la primera (así las flechas ya funcionan)
  focusGroup(): void {
    const group = this.group()?.nativeElement;
    const radio = group?.querySelector<HTMLInputElement>('input:checked') ?? group?.querySelector<HTMLInputElement>('input');
    radio?.focus();
  }
}
