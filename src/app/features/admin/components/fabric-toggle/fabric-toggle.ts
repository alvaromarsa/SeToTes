import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';

import { FabricService } from '@core/services/fabric.service';

// Casilla «Se puede elegir tela» del formulario de productos (products.allows_fabric, migración
// 012). Si se marca, la tienda ofrece todas las telas ACTIVAS en ese producto y elegir una es
// obligatorio. Si no hay ninguna activa, avisa de que el selector no se mostrará (y el producto se
// podrá comprar sin tela) hasta crear alguna. Componente aparte: product-management.css está al
// límite del presupuesto de CSS.
@Component({
  selector: 'app-fabric-toggle',
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './fabric-toggle.html',
  styleUrl: './fabric-toggle.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FabricToggle {
  private readonly fabricService = inject(FabricService);

  readonly control = input.required<FormControl<boolean>>();

  // Solo cuando ya se sabe (cargadas) que no hay ninguna activa
  readonly noActiveFabrics = computed(
    () => this.fabricService.status() === 'loaded' && this.fabricService.fabrics().length === 0,
  );

  constructor() {
    this.fabricService.load();
  }
}
