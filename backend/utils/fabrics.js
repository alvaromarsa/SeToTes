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

// ¿Puede pedirse esta línea de carrito tal como está? Reglas de tela (migración 012), las mismas
// en el carrito (para avisar) y al crear el pedido (para impedirlo):
// - 'not-allowed': la línea tiene tela y el producto ya no ofrece elegirla;
// - 'inactive':    la tela de la línea está desactivada;
// - 'required':    el producto ofrece telas, hay alguna activa y la línea no tiene;
// - null:          todo bien (también un producto con telas cuando no queda ninguna activa).
// line: { allowsFabric, fabricId, fabricActive }; hasActiveFabrics: si hay alguna tela activa
function lineFabricIssue(line, hasActiveFabrics) {
  if (line.fabricId !== null) {
    if (!line.allowsFabric) {
      return 'not-allowed';
    }

    return line.fabricActive ? null : 'inactive';
  }

  return line.allowsFabric && hasActiveFabrics ? 'required' : null;
}

// Mensaje claro para el cliente (409 al pedir; aviso en el carrito)
function fabricIssueMessage(issue, productName, fabricName) {
  switch (issue) {
    case 'not-allowed':
      return `"${productName}" ya no se vende con tela. Quítalo del carrito y vuelve a añadirlo.`;
    case 'inactive':
      return `La tela «${fabricName}» de "${productName}" ya no está disponible. Quítalo del carrito y vuelve a añadirlo con otra tela.`;
    case 'required':
      return `"${productName}" necesita una tela. Quítalo del carrito y vuelve a añadirlo eligiendo una.`;
    default:
      return '';
  }
}

// ¿Hay alguna tela activa? (db: el pool o el cliente de una transacción)
async function hasActiveFabrics(db) {
  const result = await db.query('SELECT EXISTS (SELECT 1 FROM fabrics WHERE is_active) AS has_active');
  return result.rows[0].has_active;
}

module.exports = {
  lineFabricIssue,
  fabricIssueMessage,
  hasActiveFabrics,
  FABRIC_NAME_MIN_LENGTH,
  FABRIC_NAME_MAX_LENGTH,
  parseFabricName,
  fabricImageUrl,
  saveFabricPhoto,
  removeFabricPhoto,
  formatPublicFabric,
  formatAdminFabric,
};
