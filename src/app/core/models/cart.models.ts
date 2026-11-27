// Tela de una línea del carrito (migración 012)
export interface CartFabric {
  id: number;
  name: string;
  imageUrl: string;
  // false si se desactivó después de añadirla: la línea no se puede pedir
  isActive: boolean;
}

// Problema de tela que impide pedir la línea (lo calcula el servidor con las mismas reglas que al
// crear el pedido): la tela está desactivada, el producto dejó de ofrecer telas o ahora la pide
export type CartFabricIssue = 'inactive' | 'not-allowed' | 'required';

// Una LÍNEA del carrito: un producto con una tela (o sin tela). El mismo producto en dos telas son
// dos líneas, cada una con su lineId (las rutas PATCH/DELETE /api/cart/lines/:lineId)
export interface CartItem {
  lineId: number;
  productId: number;
  name: string;
  color: string | null;
  category: string | null;
  price: number;
  // Stock del PRODUCTO, compartido entre todas sus líneas (telas)
  stock: number;
  quantity: number;
  // Unidades de este producto en todo el carrito (todas sus telas)
  productQuantity: number;
  lineTotal: number;
  mainImage: { cardUrl: string } | null;
  // false si el producto se ocultó después de añadirlo: no se puede pedir
  isAvailable: boolean;
  fabric: CartFabric | null;
  fabricIssue: CartFabricIssue | null;
  // Mensaje claro para el cliente cuando hay fabricIssue
  fabricIssueMessage: string | null;
}

export interface CartResponse {
  items: CartItem[];
  total: number;
  shippingCost: number;
}

export interface AddToCartResponse {
  lineId: number;
  productId: number;
  fabricId: number | null;
  quantity: number;
}
