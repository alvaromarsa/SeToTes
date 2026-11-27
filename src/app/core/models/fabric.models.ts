// Tela que se puede elegir en algunos productos (tabla fabrics, migración 012).
// GET /api/fabrics: solo las activas, en su orden. imageUrl: foto cuadrada (la tienda la muestra
// en un círculo)
export interface Fabric {
  id: number;
  name: string;
  imageUrl: string;
}

// GET /api/admin/fabrics: todas, también las desactivadas, con su posición y en cuántos carritos
// está (si está en alguno, no se puede borrar: hay que desactivarla)
export interface AdminFabric extends Fabric {
  isActive: boolean;
  position: number;
  cartCount: number;
}

// PATCH /api/admin/fabrics/:id: al menos uno de los dos
export interface FabricChanges {
  name?: string;
  isActive?: boolean;
}

// Fotos que acepta el servidor (sharp detecta el formato por el contenido; esto es solo para
// avisar antes de enviar) y su tamaño máximo (middleware/upload.js)
export const FABRIC_PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const FABRIC_PHOTO_MAX_MB = 5;
