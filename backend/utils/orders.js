class OrderError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function formatOrder(row) {
  return {
    id: row.id,
    status: row.status,
    subtotal: Number(row.subtotal),
    shippingCost: Number(row.shipping_cost),
    total: Number(row.total),
    createdAt: row.created_at,
  };
}

// Cancela un pedido y devuelve su stock. Única implementación de la cancelación: la usan el
// admin, el webhook de Stripe (sesión caducada) y el job de pedidos abandonados.
// Quien la llama debe estar en una transacción, tener la fila del pedido bloqueada
// (FOR UPDATE) y haber comprobado que el pedido se puede cancelar.
//
// El stock se devuelve AGRUPADO por producto (SUM): un pedido puede tener el mismo producto en
// varias líneas (una por tela, migración 012), y un UPDATE ... FROM con varias filas para el mismo
// producto solo aplicaría UNA de ellas
async function cancelOrderAndRestock(client, orderId) {
  await client.query(
    `UPDATE products p
     SET stock = p.stock + t.quantity
     FROM (
       SELECT product_id, SUM(quantity)::integer AS quantity
       FROM order_items
       WHERE order_id = $1
       GROUP BY product_id
     ) t
     WHERE t.product_id = p.id`,
    [orderId]
  );

  const result = await client.query(
    `UPDATE orders
     SET status = 'cancelled'
     WHERE id = $1
     RETURNING id, status, subtotal, shipping_cost, total, created_at`,
    [orderId]
  );

  return result.rows[0];
}

// Nombre de una línea de pedido para Stripe y el email: «Tote roja — Tela: Lino crudo» (o solo
// el producto). Siempre por LÍNEA: el mismo producto en dos telas son dos líneas
function orderLineName(productName, fabricName) {
  return fabricName ? `${productName} — Tela: ${fabricName}` : productName;
}

// Línea de pedido para las respuestas de la API (Mis pedidos, detalle y admin). La fila debe traer
// product_id, product_name, fabric_name, unit_price, quantity y line_total
function formatOrderItem(item) {
  return {
    productId: item.product_id,
    name: item.product_name,
    // Copia guardada al pedir (null si la línea no tenía tela)
    fabricName: item.fabric_name,
    unitPrice: Number(item.unit_price),
    quantity: item.quantity,
    lineTotal: Number(item.line_total),
  };
}

module.exports = { OrderError, formatOrder, formatOrderItem, orderLineName, cancelOrderAndRestock };
