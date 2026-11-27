-- 012: telas que el cliente puede elegir en algunos productos (paso 1 de 2: SOLO AÑADE).
-- Sin BEGIN/COMMIT: se aplica en una sola transacción con psql -1.
-- Requiere PostgreSQL >= 15 (índice único NULLS NOT DISTINCT).
--
-- Las telas no son productos: tabla propia con nombre, una foto (círculo), activa o no y orden.
-- Cada producto dice si se puede elegir tela (allows_fabric, desactivado por defecto). La tela no
-- cambia precio ni stock: el stock sigue siendo del producto, compartido entre telas.
--
-- CARRITO: el mismo producto en dos telas son DOS líneas. La clave primaria actual de cart_items
-- (user_id, product_id) solo permite una línea por producto, y el backend que hay en producción
-- hace ON CONFLICT (user_id, product_id) sobre ella. Por eso el cambio va en dos pasos:
--   - 012 (esta, aditiva): añade cart_items.id (identidad), cart_items.fabric_id y el índice único
--     nuevo (user_id, product_id, fabric_id) NULLS NOT DISTINCT («sin tela» cuenta como un valor
--     más: una sola línea sin tela por producto). La clave primaria VIEJA SE QUEDA: el backend
--     anterior sigue funcionando igual (su ON CONFLICT encuentra la misma clave).
--   - 013 (limpieza, DESPUÉS de desplegar el backend nuevo): quita la clave vieja y pone
--     PRIMARY KEY (id). Hasta entonces, un mismo producto en dos telas chocaría con la clave vieja:
--     no marcar «Se puede elegir tela» en ningún producto hasta aplicar la 013.
--
-- PEDIDOS: order_items guarda una COPIA del nombre de la tela (fabric_name), como hace con el
-- producto, y una referencia opcional (fabric_id, ON DELETE SET NULL): si la tela se borra, el
-- pedido conserva su nombre.
--
-- BORRADO de una tela: cart_items.fabric_id es ON DELETE RESTRICT, así que no se puede borrar una
-- tela que está en algún carrito (23503 cart_items_fabric_id_fkey → la API responde 409 y pide
-- desactivarla). Desactivarla siempre se puede.
--
-- La foto se guarda en el almacenamiento de imágenes con la clave products/fabrics/<uuid>-swatch.webp
-- (dentro del prefijo products/, que ya es de lectura pública); la BD guarda solo el UUID.
--
-- Orden de despliegue: aplicar ANTES del backend que lee estas columnas. El backend anterior
-- funciona igual con ella aplicada (todo es nuevo, con valores por defecto o NULL).

CREATE TABLE fabrics (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL,
    -- Nombre normalizado (slugify, lo calcula el servidor): único, como en las categorías
    name_key text NOT NULL,
    file_key uuid NOT NULL,
    is_active boolean NOT NULL DEFAULT true,
    position integer NOT NULL,
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    CONSTRAINT fabrics_name_key_key UNIQUE (name_key),
    CONSTRAINT fabrics_file_key_key UNIQUE (file_key),
    CONSTRAINT fabrics_name_length_check CHECK (char_length(name) BETWEEN 2 AND 40),
    CONSTRAINT fabrics_name_key_format_check
        CHECK (name_key ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(name_key) <= 60)
);

-- Lista pública: las activas en su orden
CREATE INDEX fabrics_position_idx ON fabrics (position, id);

ALTER TABLE products ADD COLUMN allows_fabric boolean NOT NULL DEFAULT false;

-- Identidad: las filas que ya existen reciben su id al añadir la columna
ALTER TABLE cart_items ADD COLUMN id integer GENERATED ALWAYS AS IDENTITY;
ALTER TABLE cart_items ADD CONSTRAINT cart_items_id_key UNIQUE (id);

ALTER TABLE cart_items ADD COLUMN fabric_id integer
    REFERENCES fabrics (id) ON DELETE RESTRICT;

-- Una línea por usuario, producto y tela; NULLS NOT DISTINCT: también una sola SIN tela.
-- Es el destino del ON CONFLICT del backend nuevo
CREATE UNIQUE INDEX cart_items_user_product_fabric_key
    ON cart_items (user_id, product_id, fabric_id) NULLS NOT DISTINCT;

-- Para el borrado de una tela (comprobar si está en algún carrito)
CREATE INDEX cart_items_fabric_id_idx ON cart_items (fabric_id);

ALTER TABLE order_items ADD COLUMN fabric_id integer
    REFERENCES fabrics (id) ON DELETE SET NULL;
ALTER TABLE order_items ADD COLUMN fabric_name text;

-- La copia va con la referencia: o las dos (al crearse) o ninguna; tras borrar la tela queda solo
-- el nombre
ALTER TABLE order_items ADD CONSTRAINT order_items_fabric_copy_check
    CHECK (fabric_id IS NULL OR fabric_name IS NOT NULL);

CREATE INDEX order_items_fabric_id_idx ON order_items (fabric_id);
