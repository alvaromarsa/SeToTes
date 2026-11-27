// Nombre de cada objeto, igual en los dos drivers: products/<uuid>-<variant>.webp.
// key es el UUID guardado en product_images.file_key; nunca un nombre elegido por el usuario.
const PRODUCTS_PREFIX = 'products';
const VARIANTS = ['large', 'card'];

// Fotos de las telas (migración 012): products/fabrics/<uuid>-swatch.webp, dentro del prefijo
// products/ que ya es de lectura pública (R2 y MinIO). Una sola variante, cuadrada.
// Ningún proceso lista ni limpia products/: el script de migración de imágenes solo lee los
// archivos de la raíz de uploads/products (no entra en subcarpetas) y su patrón exige
// <uuid>-(large|card).webp
const FABRICS_FOLDER = 'fabrics';
const FABRIC_VARIANT = 'swatch';
const FABRIC_VARIANTS = [FABRIC_VARIANT];

function objectKey(key, variant) {
  return `${PRODUCTS_PREFIX}/${key}-${variant}.webp`;
}

// Clave de almacenamiento de la foto de una tela (fabrics.file_key es solo el UUID)
function fabricStorageKey(fileKey) {
  return `${FABRICS_FOLDER}/${fileKey}`;
}

module.exports = { PRODUCTS_PREFIX, VARIANTS, FABRIC_VARIANT, FABRIC_VARIANTS, objectKey, fabricStorageKey };
