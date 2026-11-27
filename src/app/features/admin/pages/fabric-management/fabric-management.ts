import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  signal,
  viewChild,
  viewChildren,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Observable } from 'rxjs';

import { type AdminFabric, FABRIC_PHOTO_MAX_MB, FABRIC_PHOTO_TYPES } from '@core/models/fabric.models';
import { FabricService } from '@core/services/fabric.service';
import { getErrorMessage } from '@core/utils/http-error-message';
import { ConfirmDialog } from '@shared/components/confirm-dialog/confirm-dialog';
import { focusAfterRender } from '@shared/utils/focus-after-render';
import { FormUtils } from '@shared/utils/form-utils';
import { plainTextLength } from '@shared/utils/plain-text';

// Mismos límites que el backend (utils/fabrics.js), que es quien manda y vuelve a validarlo
const NAME_MIN_LENGTH = 2;
const NAME_MAX_LENGTH = 40;

type LoadStatus = 'loading' | 'loaded' | 'error';

// Botón de una fila que recibe el foco tras una acción (por data-fabric-id)
type RowButton = 'rename' | 'photo' | 'toggle' | 'up' | 'down' | 'delete';

// Mismo recorte que el servidor: extremos y espacios repetidos
function normalizeName(value: string): string {
  return value.replace(/ {2,}/g, ' ').trim();
}

// Comprobación previa de una foto (tipo y tamaño). '' si vale; el servidor vuelve a validarla
function photoError(file: File): string {
  if (!(FABRIC_PHOTO_TYPES as readonly string[]).includes(file.type)) {
    return 'La foto debe ser JPEG, PNG o WebP.';
  }

  return file.size > FABRIC_PHOTO_MAX_MB * 1024 * 1024
    ? `La foto puede ocupar como máximo ${FABRIC_PHOTO_MAX_MB} MB.`
    : '';
}

// /adminpanel/fabrics: telas que el cliente puede elegir en los productos marcados con «Se puede
// elegir tela» (migración 012). Crear con foto, renombrar en la fila, cambiar la foto, activar o
// desactivar, subir y bajar, y borrar (si está en algún carrito, el servidor responde 409 y pide
// desactivarla). Mismos patrones de foco y avisos que la pantalla de categorías.
@Component({
  selector: 'app-fabric-management',
  imports: [ReactiveFormsModule, RouterLink, ConfirmDialog],
  templateUrl: './fabric-management.html',
  styleUrl: './fabric-management.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FabricManagement {
  private readonly fabricService = inject(FabricService);
  private readonly fb = inject(FormBuilder);
  private readonly injector = inject(Injector);

  private readonly nameInput = viewChild.required<ElementRef<HTMLInputElement>>('nameInput');
  private readonly photoInput = viewChild.required<ElementRef<HTMLInputElement>>('photoInput');
  private readonly renameInput = viewChild<ElementRef<HTMLInputElement>>('renameInput');
  private readonly rowButtons = viewChildren<ElementRef<HTMLButtonElement>>('rowButton');
  private readonly rowPhotoInputs = viewChildren<ElementRef<HTMLInputElement>>('rowPhotoInput');
  private readonly listHeading = viewChild<ElementRef<HTMLElement>>('listHeading');
  private readonly deleteDialog = viewChild.required(ConfirmDialog);

  readonly formUtils = FormUtils;
  readonly nameMaxLength = NAME_MAX_LENGTH;
  readonly photoMaxMb = FABRIC_PHOTO_MAX_MB;
  readonly acceptedTypes = FABRIC_PHOTO_TYPES.join(',');

  readonly fabrics = signal<AdminFabric[]>([]);
  readonly status = signal<LoadStatus>('loading');

  // --- Crear ---
  readonly createForm = this.fb.nonNullable.group({
    name: ['', [plainTextLength({ min: NAME_MIN_LENGTH, max: NAME_MAX_LENGTH })]],
  });
  readonly photo = signal<File | null>(null);
  // Vista previa local (blob:); se libera con URL.revokeObjectURL al cambiarla, al crear y al salir
  readonly previewUrl = signal<string | null>(null);
  readonly photoErrorMessage = signal('');
  readonly isCreating = signal(false);
  readonly createError = signal('');
  readonly createMessage = signal('');

  // --- Renombrar (una fila a la vez) ---
  readonly editingId = signal<number | null>(null);
  readonly renameForm = this.fb.nonNullable.group({
    name: ['', [plainTextLength({ min: NAME_MIN_LENGTH, max: NAME_MAX_LENGTH })]],
  });
  readonly renameError = signal('');

  // --- Acciones de fila ---
  // Tela con una petición en curso (todos los botones de la lista se desactivan mientras tanto)
  readonly busyId = signal<number | null>(null);
  readonly isBusy = computed(() => this.busyId() !== null);
  // Qué acción está en curso (para el texto «Guardando…» del botón que la lanzó)
  readonly busyAction = signal<RowButton | null>(null);
  // Aviso de error de una fila (409 al borrar, foto no válida…), con role="alert"
  readonly rowNotice = signal<{ fabricId: number; message: string } | null>(null);
  readonly listMessage = signal('');
  readonly pendingDelete = signal<AdminFabric | null>(null);
  readonly deleteDialogTitle = computed(() => `¿Borrar la tela «${this.pendingDelete()?.name ?? ''}»?`);

  constructor() {
    this.load();

    this.createForm.controls.name.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.createError.set(''));
    this.renameForm.controls.name.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.renameError.set(''));

    inject(DestroyRef).onDestroy(() => this.setPreview(null));
  }

  cartCountLabel(count: number): string {
    return count === 1 ? 'En 1 carrito' : `En ${count} carritos`;
  }

  // --- Crear ---

  onPhotoSelected(input: HTMLInputElement): void {
    const file = input.files?.[0] ?? null;
    this.createError.set('');

    if (!file) {
      this.photo.set(null);
      this.setPreview(null);
      return;
    }

    const error = photoError(file);
    this.photoErrorMessage.set(error);

    if (error) {
      // Se descarta: el campo vuelve a estar vacío
      input.value = '';
      this.photo.set(null);
      this.setPreview(null);
      return;
    }

    this.photo.set(file);
    this.setPreview(URL.createObjectURL(file));
  }

  onCreate(): void {
    if (this.isCreating()) {
      return;
    }

    if (this.createForm.invalid) {
      this.createForm.markAllAsTouched();
      focusAfterRender(this.injector, () => this.nameInput().nativeElement);
      return;
    }

    const photo = this.photo();

    if (!photo) {
      this.photoErrorMessage.set('Elige una foto para la tela.');
      focusAfterRender(this.injector, () => this.photoInput().nativeElement);
      return;
    }

    this.isCreating.set(true);
    this.createError.set('');
    this.createMessage.set('');

    this.fabricService.create(normalizeName(this.createForm.controls.name.value), photo).subscribe({
      next: (created) => {
        this.fabrics.update((fabrics) => [...fabrics, created]);
        this.createForm.reset();
        this.photo.set(null);
        this.setPreview(null);
        this.photoInput().nativeElement.value = '';
        this.isCreating.set(false);
        this.createMessage.set(`Tela «${created.name}» creada. Ya se ofrece en los productos que admiten tela.`);
      },
      error: (error: unknown) => {
        console.error('No se pudo crear la tela:', error);
        this.createError.set(getErrorMessage(error, 'No se pudo crear la tela.'));
        this.isCreating.set(false);
        focusAfterRender(this.injector, () => this.nameInput().nativeElement);
      },
    });
  }

  // --- Renombrar ---

  startRename(fabric: AdminFabric): void {
    if (this.isBusy()) {
      return;
    }

    this.editingId.set(fabric.id);
    this.renameForm.reset({ name: fabric.name });
    this.renameError.set('');
    this.listMessage.set('');
    this.rowNotice.set(null);
    focusAfterRender(this.injector, () => {
      const input = this.renameInput()?.nativeElement;
      input?.select();
      return input;
    });
  }

  cancelRename(fabric: AdminFabric): void {
    if (this.isBusy()) {
      return;
    }

    this.editingId.set(null);
    this.focusRowButton(fabric.id, 'rename');
  }

  saveRename(fabric: AdminFabric): void {
    if (this.isBusy()) {
      return;
    }

    const control = this.renameForm.controls.name;

    if (control.invalid) {
      this.renameError.set(`El nombre debe tener entre ${NAME_MIN_LENGTH} y ${NAME_MAX_LENGTH} caracteres.`);
      focusAfterRender(this.injector, () => this.renameInput()?.nativeElement);
      return;
    }

    const name = normalizeName(control.value);

    // Sin cambios: no se llama al servidor
    if (name === fabric.name) {
      this.editingId.set(null);
      this.focusRowButton(fabric.id, 'rename');
      return;
    }

    this.busyId.set(fabric.id);
    this.fabricService.update(fabric.id, { name }).subscribe({
      next: (updated) => {
        this.replace(updated);
        this.busyId.set(null);
        this.editingId.set(null);
        this.listMessage.set(`Tela renombrada a «${updated.name}».`);
        this.focusRowButton(fabric.id, 'rename');
      },
      error: (error: unknown) => {
        console.error('No se pudo renombrar la tela:', error);
        this.renameError.set(getErrorMessage(error, 'No se pudo renombrar la tela.'));
        this.busyId.set(null);
        focusAfterRender(this.injector, () => this.renameInput()?.nativeElement);
      },
    });
  }

  // --- Foto, activar/desactivar, orden ---

  pickPhoto(fabric: AdminFabric): void {
    this.rowPhotoInputs()
      .map((input) => input.nativeElement)
      .find((input) => input.dataset['fabricId'] === String(fabric.id))
      ?.click();
  }

  onRowPhotoSelected(fabric: AdminFabric, input: HTMLInputElement): void {
    const file = input.files?.[0];
    input.value = '';

    if (!file) {
      return;
    }

    const error = photoError(file);

    if (error) {
      this.rowNotice.set({ fabricId: fabric.id, message: error });
      this.focusRowButton(fabric.id, 'photo');
      return;
    }

    this.run(fabric, 'photo', this.fabricService.changePhoto(fabric.id, file), (updated) => {
      this.replace(updated);
      return `Foto de «${updated.name}» cambiada.`;
    });
  }

  toggleActive(fabric: AdminFabric): void {
    this.run(fabric, 'toggle', this.fabricService.update(fabric.id, { isActive: !fabric.isActive }), (updated) => {
      this.replace(updated);
      return updated.isActive
        ? `Tela «${updated.name}» activada: vuelve a ofrecerse.`
        : `Tela «${updated.name}» desactivada: ya no se ofrece.`;
    });
  }

  move(fabric: AdminFabric, offset: -1 | 1): void {
    const ids = this.fabrics().map((item) => item.id);
    const index = ids.indexOf(fabric.id);
    const target = index + offset;

    if (target < 0 || target >= ids.length) {
      return;
    }

    [ids[index], ids[target]] = [ids[target], ids[index]];

    this.run(fabric, offset < 0 ? 'up' : 'down', this.fabricService.reorder(ids), (fabrics) => {
      this.fabrics.set(fabrics);
      return `«${fabric.name}» ${offset < 0 ? 'sube' : 'baja'} a la posición ${target + 1} de ${ids.length}.`;
    }, () => {
      // En los extremos el botón queda desactivado: el foco pasa al otro de la pareja
      const atEdge = target === 0 || target === ids.length - 1;
      return atEdge ? (offset < 0 ? 'down' : 'up') : offset < 0 ? 'up' : 'down';
    });
  }

  // --- Borrar ---

  askDelete(fabric: AdminFabric, origin: HTMLElement): void {
    if (this.isBusy()) {
      return;
    }

    this.listMessage.set('');
    this.rowNotice.set(null);
    this.pendingDelete.set(fabric);
    afterNextRender(() => this.deleteDialog().open(origin), { injector: this.injector });
  }

  onDeleteCancelled(): void {
    this.pendingDelete.set(null);
  }

  onDeleteConfirmed(): void {
    const fabric = this.pendingDelete();
    this.pendingDelete.set(null);

    if (!fabric || this.isBusy()) {
      return;
    }

    const index = this.fabrics().findIndex((item) => item.id === fabric.id);
    this.busyId.set(fabric.id);

    this.fabricService.delete(fabric.id).subscribe({
      next: () => {
        this.busyId.set(null);
        this.fabrics.update((fabrics) => fabrics.filter((item) => item.id !== fabric.id));
        this.listMessage.set(`Tela «${fabric.name}» borrada.`);

        focusAfterRender(this.injector, () => {
          const fabrics = this.fabrics();
          const neighbour = fabrics[index] ?? fabrics[index - 1];
          return neighbour ? this.rowButton(neighbour.id, 'delete') : this.listHeading()?.nativeElement;
        });
      },
      error: (error: unknown) => {
        console.error('No se pudo borrar la tela:', error);
        this.busyId.set(null);
        // 409: está en carritos. El mensaje del servidor dice en cuántos y pide desactivarla; el
        // contador de la fila se pone al día
        const cartCount = error instanceof HttpErrorResponse ? error.error?.cartCount : undefined;
        if (typeof cartCount === 'number') {
          this.fabrics.update((fabrics) => fabrics.map((item) => (item.id === fabric.id ? { ...item, cartCount } : item)));
        }
        this.rowNotice.set({ fabricId: fabric.id, message: getErrorMessage(error, 'No se pudo borrar la tela.') });
        this.focusRowButton(fabric.id, 'delete');
      },
    });
  }

  // --- Utilidades ---

  // Acción de fila con una petición: botones desactivados mientras tanto, mensaje de éxito en la
  // zona role="status" y error en la fila; el foco vuelve al botón que la lanzó (o al que diga focusOn)
  private run<T>(
    fabric: AdminFabric,
    button: RowButton,
    request$: Observable<T>,
    onSuccess: (result: T) => string,
    focusOn: () => RowButton = () => button,
  ): void {
    if (this.isBusy()) {
      return;
    }

    this.busyId.set(fabric.id);
    this.busyAction.set(button);
    this.listMessage.set('');
    this.rowNotice.set(null);

    request$.subscribe({
      next: (result) => {
        this.busyId.set(null);
        this.busyAction.set(null);
        this.listMessage.set(onSuccess(result));
        this.focusRowButton(fabric.id, focusOn());
      },
      error: (error: unknown) => {
        console.error('No se pudo actualizar la tela:', error);
        this.busyId.set(null);
        this.busyAction.set(null);
        this.rowNotice.set({ fabricId: fabric.id, message: getErrorMessage(error, 'No se pudo actualizar la tela.') });
        this.focusRowButton(fabric.id, button);
      },
    });
  }

  private replace(updated: AdminFabric): void {
    this.fabrics.update((fabrics) => fabrics.map((item) => (item.id === updated.id ? updated : item)));
  }

  private rowButton(fabricId: number, button: RowButton): HTMLButtonElement | undefined {
    return this.rowButtons()
      .map((item) => item.nativeElement)
      .find((item) => item.dataset['fabricId'] === String(fabricId) && item.dataset['action'] === button);
  }

  private focusRowButton(fabricId: number, button: RowButton): void {
    focusAfterRender(this.injector, () => this.rowButton(fabricId, button));
  }

  private setPreview(url: string | null): void {
    const previous = this.previewUrl();

    if (previous) {
      URL.revokeObjectURL(previous);
    }

    this.previewUrl.set(url);
  }

  private load(): void {
    this.fabricService.loadAdmin().subscribe({
      next: (fabrics) => {
        this.fabrics.set(fabrics);
        this.status.set('loaded');
      },
      error: (error: unknown) => {
        console.error('No se pudieron cargar las telas:', error);
        this.status.set('error');
      },
    });
  }
}
