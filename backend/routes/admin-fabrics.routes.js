const crypto = require('node:crypto');
const express = require('express');

const pool = require('../db');
const { StorageError } = require('../storage/errors');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { uploadFabricPhoto } = require('../middleware/upload');
const { ImageError, processFabricPhoto } = require('../utils/images');
const {
  formatAdminFabric,
  parseFabricName,
  removeFabricPhoto,
  saveFabricPhoto,
} = require('../utils/fabrics');

// Montado en /api/admin/fabrics (solo admin): listar, crear con foto, renombrar,
// activar/desactivar, cambiar la foto, reordenar y borrar. La lista pública está en /api/fabrics.
//
// Coherencia BD ↔ almacenamiento, como las fotos de producto: al subir, primero el almacenamiento
// y después la BD (si la BD falla, se borra lo subido); al borrar o sustituir, primero la BD y
// después, tras el COMMIT y con mejor esfuerzo, el archivo.
const router = express.Router();

// Antes de multer: no se recibe ni procesa nada de quien no es admin
router.use(requireAuth, requireAdmin);

const FABRIC_COLUMNS = `f.id, f.name, f.file_key, f.is_active, f.position,
  (SELECT count(DISTINCT ci.user_id)::int FROM cart_items ci WHERE ci.fabric_id = f.id) AS cart_count`;

const DUPLICATE_NAME_MESSAGE = 'Ya existe una tela con ese nombre';

function parseFabricId(value) {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function isDuplicateName(error) {
  return error.code === '23505' && error.constraint === 'fabrics_name_key_key';
}

// Errores de la foto (formato, tamaño) y del almacenamiento: 400 o 502 con mensaje genérico
function photoErrorResponse(response, error, action) {
  if (error instanceof ImageError) {
    return response.status(error.status).json({ message: error.message });
  }

  if (error instanceof StorageError) {
    console.error(`Error del almacenamiento al ${action}:`, error.message);
    return response.status(502).json({ message: 'No se pudo guardar la foto. Inténtalo de nuevo más tarde.' });
  }

  return null;
}

async function selectFabric(db, fabricId) {
  const result = await db.query(`SELECT ${FABRIC_COLUMNS} FROM fabrics f WHERE f.id = $1`, [fabricId]);
  return result.rows[0] ?? null;
}

// Todas, también las desactivadas, en su orden
router.get('/', async (request, response) => {
  try {
    const result = await pool.query(`SELECT ${FABRIC_COLUMNS} FROM fabrics f ORDER BY f.position, f.id`);
    return response.json(result.rows.map(formatAdminFabric));
  } catch (error) {
    console.error('Error al consultar las telas (admin):', error.message);
    return response.status(500).json({ message: 'No se pudieron cargar las telas' });
  }
});

// Crear: multipart con el campo "name" y la foto en "photo" (obligatoria). Nace activa y al final
router.post('/', uploadFabricPhoto, async (request, response) => {
  const parsed = parseFabricName(request.body?.name);

  if (parsed.error) {
    return response.status(400).json({ message: parsed.error });
  }

  if (!request.file) {
    return response.status(400).json({ message: 'Elige una foto para la tela' });
  }

  const fileKey = crypto.randomUUID();
  let saved = false;

  try {
    const photo = await processFabricPhoto(request.file.buffer);
    await saveFabricPhoto(fileKey, photo);
    saved = true;

    // ON CONFLICT DO NOTHING: dos altas a la vez del mismo nombre → una crea y la otra no
    const inserted = await pool.query(
      `INSERT INTO fabrics (name, name_key, file_key, position)
       SELECT $1, $2, $3, COALESCE(MAX(position), 0) + 1 FROM fabrics
       ON CONFLICT (name_key) DO NOTHING
       RETURNING id`,
      [parsed.name, parsed.nameKey, fileKey]
    );

    if (inserted.rows.length === 0) {
      await removeFabricPhoto(fileKey);
      return response.status(409).json({ message: DUPLICATE_NAME_MESSAGE });
    }

    console.log(`Tela creada: ${inserted.rows[0].id}`);
    return response.status(201).json(formatAdminFabric(await selectFabric(pool, inserted.rows[0].id)));
  } catch (error) {
    if (saved) {
      await removeFabricPhoto(fileKey);
    }

    const photoError = photoErrorResponse(response, error, 'crear una tela');
    if (photoError) {
      return photoError;
    }

    console.error('Error al crear la tela:', error.message);
    return response.status(500).json({ message: 'No se pudo crear la tela' });
  }
});

// Reordenar: { ids } con TODAS las telas en el orden nuevo (ni una más ni una menos). Antes que
// las rutas con :id
router.put('/order', async (request, response) => {
  const ids = request.body?.ids;

  if (!Array.isArray(ids) || ids.length === 0 || !ids.every((id) => parseFabricId(id) === id) || new Set(ids).size !== ids.length) {
    return response.status(400).json({ message: 'El orden de las telas no es válido' });
  }

  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // Bloquea todas: dos reordenaciones (o un alta) a la vez no se mezclan
    const current = await client.query('SELECT id FROM fabrics ORDER BY id FOR UPDATE');
    const currentIds = current.rows.map((row) => row.id);

    if (currentIds.length !== ids.length || !currentIds.every((id) => ids.includes(id))) {
      await client.query('ROLLBACK');
      return response.status(409).json({ message: 'La lista de telas ha cambiado: recarga la página' });
    }

    await client.query(
      `UPDATE fabrics f
       SET position = t.ord
       FROM unnest($1::int[]) WITH ORDINALITY AS t(id, ord)
       WHERE f.id = t.id`,
      [ids]
    );

    const result = await client.query(`SELECT ${FABRIC_COLUMNS} FROM fabrics f ORDER BY f.position, f.id`);
    await client.query('COMMIT');

    return response.json(result.rows.map(formatAdminFabric));
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('Error al reordenar las telas:', error.message);
    return response.status(500).json({ message: 'No se pudo cambiar el orden' });
  } finally {
    client.release();
  }
});

// Renombrar y/o activar o desactivar: { name?, isActive? } (al menos uno). Desactivar siempre se
// puede: la tienda deja de ofrecerla; las líneas de carrito que la tengan ya no se pueden pedir
// (el pedido lo comprueba) y los pedidos conservan su nombre
router.patch('/:id', async (request, response) => {
  const fabricId = parseFabricId(request.params.id);

  if (fabricId === null) {
    return response.status(400).json({ message: 'La tela no es válida' });
  }

  const { name, isActive } = request.body ?? {};

  if ((name === undefined && isActive === undefined) || (isActive !== undefined && typeof isActive !== 'boolean')) {
    return response.status(400).json({ message: 'Los datos de la tela no son válidos' });
  }

  let parsed = null;

  if (name !== undefined) {
    parsed = parseFabricName(name);

    if (parsed.error) {
      return response.status(400).json({ message: parsed.error });
    }
  }

  try {
    const updated = await pool.query(
      `UPDATE fabrics
       SET name = COALESCE($1, name),
           name_key = COALESCE($2, name_key),
           is_active = COALESCE($3, is_active)
       WHERE id = $4
       RETURNING id`,
      [parsed?.name ?? null, parsed?.nameKey ?? null, isActive ?? null, fabricId]
    );

    if (updated.rows.length === 0) {
      return response.status(404).json({ message: 'No se encontró la tela' });
    }

    return response.json(formatAdminFabric(await selectFabric(pool, fabricId)));
  } catch (error) {
    if (isDuplicateName(error)) {
      return response.status(409).json({ message: DUPLICATE_NAME_MESSAGE });
    }

    console.error('Error al actualizar la tela:', error.message);
    return response.status(500).json({ message: 'No se pudo actualizar la tela' });
  }
});

// Cambiar la foto: multipart con la foto nueva en "photo". La anterior se borra tras el COMMIT
router.put('/:id/photo', uploadFabricPhoto, async (request, response) => {
  const fabricId = parseFabricId(request.params.id);

  if (fabricId === null) {
    return response.status(400).json({ message: 'La tela no es válida' });
  }

  if (!request.file) {
    return response.status(400).json({ message: 'Elige una foto para la tela' });
  }

  const fileKey = crypto.randomUUID();
  let saved = false;
  const client = await pool.connect();

  try {
    const photo = await processFabricPhoto(request.file.buffer);
    await saveFabricPhoto(fileKey, photo);
    saved = true;

    await client.query('BEGIN');
    const current = await client.query('SELECT file_key FROM fabrics WHERE id = $1 FOR UPDATE', [fabricId]);

    if (current.rows.length === 0) {
      await client.query('ROLLBACK');
      await removeFabricPhoto(fileKey);
      return response.status(404).json({ message: 'No se encontró la tela' });
    }

    await client.query('UPDATE fabrics SET file_key = $1 WHERE id = $2', [fileKey, fabricId]);
    await client.query('COMMIT');

    await removeFabricPhoto(current.rows[0].file_key);
    return response.json(formatAdminFabric(await selectFabric(pool, fabricId)));
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});

    if (saved) {
      await removeFabricPhoto(fileKey);
    }

    const photoError = photoErrorResponse(response, error, 'cambiar la foto de una tela');
    if (photoError) {
      return photoError;
    }

    console.error('Error al cambiar la foto de la tela:', error.message);
    return response.status(500).json({ message: 'No se pudo cambiar la foto' });
  } finally {
    client.release();
  }
});

// Borrar: solo si no está en ningún carrito. Sin carrera ni recuento previo: DELETE directo; la
// clave ajena cart_items_fabric_id_fkey (ON DELETE RESTRICT) lo impide con un 23503 → 409, que
// pide desactivarla. Los pedidos no lo impiden: conservan el nombre (order_items.fabric_id pasa a
// NULL). La foto se borra tras el borrado. 204 sin cuerpo
router.delete('/:id', async (request, response) => {
  const fabricId = parseFabricId(request.params.id);

  if (fabricId === null) {
    return response.status(400).json({ message: 'La tela no es válida' });
  }

  try {
    const deleted = await pool.query('DELETE FROM fabrics WHERE id = $1 RETURNING file_key', [fabricId]);

    if (deleted.rows.length === 0) {
      return response.status(404).json({ message: 'No se encontró la tela' });
    }

    await removeFabricPhoto(deleted.rows[0].file_key);
    console.log(`Tela borrada: ${fabricId}`);

    return response.status(204).send();
  } catch (error) {
    if (error.code === '23503' && error.constraint === 'cart_items_fabric_id_fkey') {
      const count = await pool.query('SELECT count(DISTINCT user_id)::int AS total FROM cart_items WHERE fabric_id = $1', [fabricId]);
      const cartCount = count.rows[0]?.total ?? 0;
      const carts = cartCount === 1 ? '1 carrito' : `${cartCount} carritos`;

      return response.status(409).json({
        message: `No se puede borrar: está en ${carts}. Desactívala para que deje de ofrecerse.`,
        cartCount,
      });
    }

    console.error('Error al borrar la tela:', error.message);
    return response.status(500).json({ message: 'No se pudo borrar la tela' });
  }
});

module.exports = router;
