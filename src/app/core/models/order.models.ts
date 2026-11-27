export const ORDER_STATUSES = [
  'pending',
  'paid',
  'shipped',
  'delivered',
  'cancelled',
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending: 'Pendiente de pago',
  paid: 'Pagado',
  shipped: 'Enviado',
  delivered: 'Entregado',
  cancelled: 'Cancelado',
};

export interface CreateOrderRequest {
  fullName: string;
  phone: string;
  address: string;
  city: string;
  postalCode: string;
  // El backend lo exige y guarda la fecha y la versión de las condiciones aceptadas
  acceptTerms: true;
}

export interface CheckoutSessionResponse {
  // Página de pago alojada por Stripe: los datos de tarjeta nunca pasan por la tienda
  url: string;
}

export interface OrderResponse {
  id: number;
  status: OrderStatus;
  subtotal: number;
  shippingCost: number;
  total: number;
  createdAt: string;
}

export interface OrderSummary extends OrderResponse {
  itemCount: number;
}

export interface OrderItem {
  productId: number;
  name: string;
  // Copia del nombre de la tela elegida al pedir (null si la línea no tenía tela)
  fabricName: string | null;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
}

export interface ShippingInfo {
  fullName: string;
  phone: string;
  address: string;
  city: string;
  postalCode: string;
}

export interface OrderDetail extends OrderResponse {
  shipping: ShippingInfo;
  items: OrderItem[];
}

export interface AdminOrderSummary extends OrderSummary {
  customerName: string;
  customerEmail: string;
}

export interface AdminOrderDetail extends OrderDetail {
  customerName: string;
  customerEmail: string;
  allowedStatuses: OrderStatus[];
}
