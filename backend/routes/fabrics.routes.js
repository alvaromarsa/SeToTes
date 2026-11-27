const express = require('express');

const pool = require('../db');
const { formatPublicFabric } = require('../utils/fabrics');

// Montado en /api/fabrics. Lista pública (sin autenticación) de las telas ACTIVAS, en su orden,
// con la URL de su foto. La administración está en /api/admin/fabrics.
const router = express.Router();

// Caché como la de categorías: no-cache + ETag (revalida en cada uso, 304 si no ha cambiado):
// una tela nueva o desactivada se ve al recargar
router.get('/', async (request, response) => {
  try {
    const result = await pool.query(
      `SELECT id, name, file_key
       FROM fabrics
       WHERE is_active
       ORDER BY position, id`
    );

    response.set('Cache-Control', 'no-cache');
    return response.json(result.rows.map(formatPublicFabric));
  } catch (error) {
    console.error('Error al consultar las telas:', error.message);
    // Un error nunca se cachea: la siguiente petición vuelve a intentarlo
    response.set('Cache-Control', 'no-store');
    return response.status(500).json({
      message: 'No se pudieron cargar las telas',
    });
  }
});

module.exports = router;
