const storage = require('../storage');
const { FABRIC_VARIANT, FABRIC_VARIANTS, fabricStorageKey } = require('../storage/keys');
const { slugify } = require('./categories');
const { countCharacters, normalizePlainText } = require('./plain-text');

// Telas que el cliente puede elegir en algunos productos (tabla fabrics, migración 012).
// Mismas reglas de nombre que las categorías (texto plano de una línea, de 2 a 40 caracteres) y
// el mismo nombre normalizado (name_key, con slugify) para que «Lino», «LINO» y «lino!» choquen.

const FABRIC_NAME_MIN_LENGTH = 2;
const FABRIC_NAME_MAX_LENGTH = 40;

// Devuelve { name, nameKey } o { error } con un mensaje para el usuario
function parseFabricName(value) {
  const text = normalizePlainText(typeof value === 'string' ? value.replace(/ {2,}/g, ' ') : value, {
    maxLength: Number.POSITIVE_INFINITY,
    multiline: false,
  });

  if (text === null) {
    return { error: 'El nombre de la tela no es válido' };
  }

  const length = countCharacters(text);

  if (length < FABRIC_NAME_MIN_LENGTH || length > FABRIC_NAME_MAX_LENGTH) {
    return {
      error: `El nombre debe tener entre ${FABRIC_NAME_MIN_LENGTH} y ${FABRIC_NAME_MAX_LENGTH} caracteres`,
    };
  }

  const nameKey = slugify(text);

  if (nameKey === '') {
    return { error: 'El nombre debe incluir al menos una letra o un número' };
  }

  return { name: text, nameKey };
}

function fabricImageUrl(fileKey) {
  return storage.publicUrl(fabricStorageKey(fileKey), FABRIC_VARIANT);
}

// Guarda la foto (ya procesada) con su UUID; la BD guarda solo el UUID
function saveFabricPhoto(fileKey, buffer) {
  return storage.save(fabricStorageKey(fileKey), FABRIC_VARIANT, buffer);
}

// Borrado con «mejor esfuerzo» (tras un COMMIT o al deshacer una subida): un fallo solo se
// registra; un archivo huérfano no se ve y solo ocupa sitio
async function removeFabricPhoto(fileKey) {
  try {
    await storage.remove(fabricStorageKey(fileKey), FABRIC_VARIANTS);
  } catch (error) {
    console.error('No se pudo borrar la foto de una tela:', error.message);
  }
}

// Lista pública: solo lo que necesita la tienda
function formatPublicFabric(row) {
  return {
    id: row.id,
    name: row.name,
    imageUrl: fabricImageUrl(row.file_key),
  };
}

// Administración: también si está activa, su posición y en cuántos carritos está (los que
// impiden borrarla)
function formatAdminFabric(row) {
  return {
    ...formatPublicFabric(row),
    isActive: row.is_active,
    position: row.position,
    cartCount: row.cart_count ?? 0,
  };
}

module.exports = {
  FABRIC_NAME_MIN_LENGTH,
  FABRIC_NAME_MAX_LENGTH,
  parseFabricName,
  fabricImageUrl,
  saveFabricPhoto,
  removeFabricPhoto,
  formatPublicFabric,
  formatAdminFabric,
};
