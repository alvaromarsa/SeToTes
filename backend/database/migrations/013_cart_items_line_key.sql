-- 013: telas, paso 2 de 2 (LIMPIEZA del carrito). Sin BEGIN/COMMIT: se aplica con psql -1.
--
-- ¡NO APLICAR HASTA QUE EL BACKEND NUEVO ESTÉ DESPLEGADO Y LA INSTANCIA ANTERIOR APAGADA!
-- Orden: 012 en Neon → push (backend nuevo) → Render termina el despliegue → esta 013 en Neon →
-- regenerar schema.sql y commit → solo entonces crear telas y marcar productos.
--
-- Quita la clave primaria vieja de cart_items, (user_id, product_id), que solo permitía una línea
-- por producto, y pone PRIMARY KEY (id) (columna creada en la 012). La unicidad por usuario,
-- producto y tela la da el índice cart_items_user_product_fabric_key (012, NULLS NOT DISTINCT),
-- que es el destino del ON CONFLICT del backend nuevo.
--
-- Por qué después del push: el backend ANTERIOR hace ON CONFLICT (user_id, product_id); sin esa
-- clave, PostgreSQL rechaza su INSERT («there is no unique or exclusion constraint matching the
-- ON CONFLICT specification») y «Añadir al carrito» fallaría. El backend nuevo funciona antes y
-- después de esta migración.

ALTER TABLE cart_items DROP CONSTRAINT cart_items_pkey;

-- cart_items_id_key (UNIQUE de la 012) pasa a ser la clave primaria
ALTER TABLE cart_items DROP CONSTRAINT cart_items_id_key;
ALTER TABLE cart_items ADD CONSTRAINT cart_items_pkey PRIMARY KEY (id);

-- Las consultas del carrito por usuario ya no tienen la clave vieja como índice: el índice único
-- (user_id, product_id, fabric_id) empieza por user_id y las cubre.
