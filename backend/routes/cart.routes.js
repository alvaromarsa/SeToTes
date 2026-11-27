const express = require('express');

const pool = require('../db');
const { SHIPPING_COST } = require('../config/constants');
const { requireAuth } = require('../middleware/auth');
const storage = require('../storage');
const { fabricImageUrl, fabricIssueMessage, hasActiveFabrics, lineFabricIssue } = require('../utils/fabrics');
const { stockLeftText } = require('../utils/products');

// Montado en /api/cart. Cada LÍNEA es un producto con una tela (o sin tela): el mismo producto en
// dos telas son dos líneas (migración 012). Las líneas se identifican por lineId (cart_items.id):
//   POST   /items                 { productId, quantity, fabricId? }  añadir (suma si ya está)
//   PATCH  /lines/:lineId         { quantity }                         cambiar la cantidad
//   DELETE /lines/:lineId                                              quitar la línea
// Compatibilidad con la versión anterior de la web (una pestaña abierta desde antes del despliegue):
//   PATCH/DELETE /items/:productId actúan sobre la línea SIN tela de ese producto.
// El stock es del PRODUCTO, compartido entre telas: toda comprobación suma TODAS sus líneas, con
// la fila del producto bloqueada (FOR UPDATE) para que dos peticiones a la vez no lo superen.
const router = express.Router();

router.use(requireAuth);

const MAX_QUANTITY = 99;

const INVALID_CART_DATA = 'Los datos del carrito no son válidos';
// Solo hasta aplicar la migración 013: la clave primaria vieja (user_id, product_id) aún impide un
// mismo producto en dos telas
const SECOND_FABRIC_NOT_YET = 'Por ahora no se puede añadir este producto en otra tela. Inténtalo más tarde.';

class CartError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function isPositiveInteger(value) {
  return Number.isInteger(value) && value > 0;
}

function isValidQuantity(quantity) {
  return Number.isInteger(quantity) && quantity > 0 && quantity <= MAX_QUANTITY;
}

// Unidades del producto en TODAS las líneas del usuario (todas las telas)
async function quantityInCart(client, userId, productId) {
  const result = await client.query(
    'SELECT COALESCE(SUM(quantity), 0)::integer AS total FROM cart_items WHERE user_id = $1 AND product_id = $2',
    [userId, productId]
  );
  return result.rows[0].total;
}

function formatLine(row) {
  return {
    lineId: row.line_id,
    productId: row.product_id,
    fabricId: row.fabric_id,
    quantity: row.quantity,
  };
}

router.get('/', async (request, response) => {
  try {
    const [result, anyActiveFabric] = await Promise.all([
      pool.query(
        `SELECT ci.id AS line_id, p.id AS product_id, p.name, p.color, p.category,
                p.price, p.stock, ci.quantity, p.allows_fabric,
                (p.price * ci.quantity) AS line_total, p.is_visible,
                ci.fabric_id, f.name AS fabric_name, f.file_key AS fabric_file_key, f.is_active AS fabric_active,
                SUM(ci.quantity) OVER (PARTITION BY ci.product_id)::integer AS product_quantity,
                main_image.file_key AS main_image_key
         FROM cart_items ci
         JOIN products p ON p.id = ci.product_id
         LEFT JOIN fabrics f ON f.id = ci.fabric_id
         LEFT JOIN LATERAL (
           SELECT pi.file_key
           FROM product_images pi
           WHERE pi.product_id = p.id
           ORDER BY pi.position, pi.id
           LIMIT 1
         ) main_image ON true
         WHERE ci.user_id = $1
         ORDER BY ci.created_at, ci.id`,
        [request.authenticatedUserId]
      ),
      hasActiveFabrics(pool),
    ]);

    const items = result.rows.map((row) => {
      const fabricIssue = lineFabricIssue(
        { allowsFabric: row.allows_fabric, fabricId: row.fabric_id, fabricActive: row.fabric_active },
        anyActiveFabric
      );

      return {
        lineId: row.line_id,
        productId: row.product_id,
        name: row.name,
        color: row.color,
        category: row.category,
        price: Number(row.price),
        stock: row.stock,
        quantity: row.quantity,
        // Unidades de este producto en todo el carrito (todas sus telas): el stock es compartido
        productQuantity: row.product_quantity,
        lineTotal: Number(row.line_total),
        // Un producto ocultado tras añadirlo sigue en el carrito, pero no se puede pedir
        isAvailable: row.is_visible,
        fabric: row.fabric_id === null
          ? null
          : {
              id: row.fabric_id,
              name: row.fabric_name,
              imageUrl: fabricImageUrl(row.fabric_file_key),
              isActive: row.fabric_active,
            },
        // Problema de tela que impide pedir esta línea (null si no hay ninguno), con su mensaje
        fabricIssue,
        fabricIssueMessage: fabricIssue ? fabricIssueMessage(fabricIssue, row.name, row.fabric_name) : null,
        mainImage: row.main_image_key
          ? { cardUrl: storage.publicUrl(row.main_image_key, 'card') }
          : null,
      };
    });

    const total = Math.round(
      items.reduce((sum, item) => sum + item.lineTotal, 0) * 100
    ) / 100;

    return response.json({ items, total, shippingCost: SHIPPING_COST });
  } catch (error) {
    console.error('Error al consultar el carrito:', error.message);
    return response.status(500).json({
      message: 'No se pudo cargar el carrito',
    });
  }
});

// Añadir: { productId, quantity, fabricId? }. Reglas de tela:
// - el producto ofrece telas y hay alguna activa → fabricId obligatorio (400 si falta);
// - el producto no las ofrece → fabricId no se admite (400);
// - tela inexistente → 400; desactivada → 409.
// La misma línea (producto + tela, o producto sin tela) suma la cantidad.
router.post('/items', async (request, response) => {
  const { productId, quantity, fabricId: rawFabricId } = request.body ?? {};
  const fabricId = rawFabricId ?? null;

  if (!isPositiveInteger(productId) || !isValidQuantity(quantity) || (fabricId !== null && !isPositiveInteger(fabricId))) {
    return response.status(400).json({ message: INVALID_CART_DATA });
  }

  const userId = request.authenticatedUserId;
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // Bloquea el producto: dos «añadir» a la vez (aunque sean telas distintas) van en orden y el
    // segundo ve las unidades del primero
    const productResult = await client.query(
      'SELECT stock, allows_fabric FROM products WHERE id = $1 AND is_visible FOR UPDATE',
      [productId]
    );

    if (productResult.rows.length === 0) {
      throw new CartError(404, 'No se encontró el producto');
    }

    const { stock, allows_fabric: allowsFabric } = productResult.rows[0];

    if (fabricId !== null) {
      if (!allowsFabric) {
        throw new CartError(400, 'Este producto no se vende con tela');
      }

      const fabric = await client.query('SELECT is_active FROM fabrics WHERE id = $1', [fabricId]);

      if (fabric.rows.length === 0) {
        throw new CartError(400, 'La tela no existe');
      }

      if (!fabric.rows[0].is_active) {
        throw new CartError(409, 'Esa tela ya no está disponible: elige otra');
      }
    } else if (allowsFabric && (await hasActiveFabrics(client))) {
      throw new CartError(400, 'Elige una tela');
    }

    const inCart = await quantityInCart(client, userId, productId);

    if (inCart + quantity > stock) {
      throw new CartError(409, `No hay stock suficiente: ${stockLeftText(stock)}`);
    }

    // Destino del ON CONFLICT: el índice único (user_id, product_id, fabric_id) NULLS NOT DISTINCT
    // (migración 012): «sin tela» también cuenta como un valor, una sola línea sin tela por producto
    const result = await client.query(
      `INSERT INTO cart_items (user_id, product_id, fabric_id, quantity)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id, product_id, fabric_id)
       DO UPDATE SET quantity = cart_items.quantity + EXCLUDED.quantity,
                     updated_at = now()
       RETURNING id AS line_id, product_id, fabric_id, quantity`,
      [userId, productId, fabricId, quantity]
    );

    await client.query('COMMIT');

    return response.status(201).json(formatLine(result.rows[0]));
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});

    if (error instanceof CartError) {
      return response.status(error.status).json({ message: error.message });
    }

    // Antes de la migración 013: el mismo producto ya está en otra tela (clave primaria vieja)
    if (error.code === '23505' && error.constraint === 'cart_items_pkey') {
      return response.status(409).json({ message: SECOND_FABRIC_NOT_YET });
    }

    console.error('Error al añadir al carrito:', error.message);
    return response.status(500).json({
      message: 'No se pudo añadir el producto al carrito',
    });
  } finally {
    client.release();
  }
});

// Cambiar la cantidad de una línea. Bajar siempre se permite (aunque siga por encima del stock, o
// el producto esté oculto o su tela ya no valga: así se puede salir de ahí). Subir o dejarla igual
// exige que el producto se pueda pedir y que la suma de TODAS sus líneas no supere el stock
async function changeLineQuantity(response, userId, lineId, quantity) {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const lineResult = await client.query(
      `SELECT ci.id AS line_id, ci.product_id, ci.fabric_id, ci.quantity AS in_line,
              p.name, p.stock, p.is_visible, p.allows_fabric, f.name AS fabric_name, f.is_active AS fabric_active
       FROM cart_items ci
       JOIN products p ON p.id = ci.product_id
       LEFT JOIN fabrics f ON f.id = ci.fabric_id
       WHERE ci.id = $1 AND ci.user_id = $2
       FOR UPDATE OF ci, p`,
      [lineId, userId]
    );

    if (lineResult.rows.length === 0) {
      throw new CartError(404, 'Ese producto no está en tu carrito');
    }

    const line = lineResult.rows[0];
    const isIncrease = quantity > line.in_line;

    // Una línea que no se puede pedir (producto oculto o tela que ya no vale) solo baja o se quita
    if (isIncrease) {
      if (!line.is_visible) {
        throw new CartError(409, 'Este producto ya no está disponible: puedes quitarlo, pero no añadir más unidades');
      }

      const issue = lineFabricIssue(
        { allowsFabric: line.allows_fabric, fabricId: line.fabric_id, fabricActive: line.fabric_active },
        await hasActiveFabrics(client)
      );

      if (issue) {
        throw new CartError(409, fabricIssueMessage(issue, line.name, line.fabric_name));
      }
    }

    // Subir o dejarla igual: las demás líneas del producto (otras telas) + la cantidad nueva de esta
    if (quantity >= line.in_line) {
      const otherLines = (await quantityInCart(client, userId, line.product_id)) - line.in_line;

      if (otherLines + quantity > line.stock) {
        throw new CartError(409, `No hay stock suficiente: ${stockLeftText(line.stock)}`);
      }
    }

    const result = await client.query(
      `UPDATE cart_items
       SET quantity = $1, updated_at = now()
       WHERE id = $2
       RETURNING id AS line_id, product_id, fabric_id, quantity`,
      [quantity, lineId]
    );

    await client.query('COMMIT');
    return response.json(formatLine(result.rows[0]));
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});

    if (error instanceof CartError) {
      return response.status(error.status).json({ message: error.message });
    }

    console.error('Error al cambiar la cantidad:', error.message);
    return response.status(500).json({
      message: 'No se pudo cambiar la cantidad',
    });
  } finally {
    client.release();
  }
}

async function removeLine(response, userId, lineId) {
  try {
    const result = await pool.query('DELETE FROM cart_items WHERE id = $1 AND user_id = $2', [lineId, userId]);

    if (result.rowCount === 0) {
      return response.status(404).json({
        message: 'Ese producto no está en tu carrito',
      });
    }

    return response.status(204).send();
  } catch (error) {
    console.error('Error al quitar del carrito:', error.message);
    return response.status(500).json({
      message: 'No se pudo quitar el producto del carrito',
    });
  }
}

// Línea SIN tela de un producto (rutas de compatibilidad /items/:productId); null si no hay
async function lineWithoutFabric(userId, productId) {
  const result = await pool.query(
    'SELECT id FROM cart_items WHERE user_id = $1 AND product_id = $2 AND fabric_id IS NULL',
    [userId, productId]
  );
  return result.rows[0]?.id ?? null;
}

router.patch('/lines/:lineId', async (request, response) => {
  const lineId = Number(request.params.lineId);
  const { quantity } = request.body ?? {};

  if (!isPositiveInteger(lineId) || !isValidQuantity(quantity)) {
    return response.status(400).json({ message: INVALID_CART_DATA });
  }

  return changeLineQuantity(response, request.authenticatedUserId, lineId, quantity);
});

router.delete('/lines/:lineId', async (request, response) => {
  const lineId = Number(request.params.lineId);

  if (!isPositiveInteger(lineId)) {
    return response.status(400).json({ message: 'La línea no es válida' });
  }

  return removeLine(response, request.authenticatedUserId, lineId);
});

// Compatibilidad: la línea SIN tela del producto
router.patch('/items/:productId', async (request, response) => {
  const productId = Number(request.params.productId);
  const { quantity } = request.body ?? {};

  if (!isPositiveInteger(productId) || !isValidQuantity(quantity)) {
    return response.status(400).json({ message: INVALID_CART_DATA });
  }

  try {
    const lineId = await lineWithoutFabric(request.authenticatedUserId, productId);

    if (lineId === null) {
      return response.status(404).json({ message: 'Ese producto no está en tu carrito' });
    }

    return changeLineQuantity(response, request.authenticatedUserId, lineId, quantity);
  } catch (error) {
    console.error('Error al cambiar la cantidad:', error.message);
    return response.status(500).json({ message: 'No se pudo cambiar la cantidad' });
  }
});

router.delete('/items/:productId', async (request, response) => {
  const productId = Number(request.params.productId);

  if (!isPositiveInteger(productId)) {
    return response.status(400).json({
      message: 'El producto no es válido',
    });
  }

  try {
    const lineId = await lineWithoutFabric(request.authenticatedUserId, productId);

    if (lineId === null) {
      return response.status(404).json({ message: 'Ese producto no está en tu carrito' });
    }

    return removeLine(response, request.authenticatedUserId, lineId);
  } catch (error) {
    console.error('Error al quitar del carrito:', error.message);
    return response.status(500).json({ message: 'No se pudo quitar el producto del carrito' });
  }
});

module.exports = router;
