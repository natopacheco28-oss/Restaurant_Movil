export type DeviceRole = 'CAJA' | 'MESERO' | 'COCINA';
export type KdsStatus = 'PENDIENTE' | 'RECIBIDO' | 'PREPARANDO' | 'LISTO' | 'ENTREGADO' | 'CANCELADO';
export type ServiceType = 'MESA' | 'LLEVAR' | 'DOMICILIO' | 'MOSTRADOR';

export interface LanConfig {
  role: DeviceRole;
  deviceId: string;
  deviceName: string;
  hostIp: string;
  port: number;
  pairingToken?: string;
}

export interface TableInfo {
  id: string;
  name: string;
}

export interface OrderItem {
  itemId: string;
  productId: string;
  name: string;
  qty: number;
  unitPrice: number;
  station: string;
  notes?: string;
  modifiers?: Record<string, string | string[]>;
}

export interface LanOrder {
  orderId: string;
  tableId: string;
  tableName: string;
  serviceType?: ServiceType;
  customerName?: string;
  customerPhone?: string;
  customerAddress?: string;
  accountClosed?: boolean;
  accountClosedAt?: number;
  createdByDeviceId: string;
  createdByName: string;
  items: OrderItem[];
  status: KdsStatus;
  charged?: boolean;
  chargedAt?: number;
  createdAt: number;
  updatedAt: number;
}

export interface Sale {
  saleId: string;
  orderIds: string[];
  tableId?: string;
  tableName?: string;
  serviceType?: ServiceType;
  customerName?: string;
  items: OrderItem[];
  subtotal: number;
  discountType?: 'PERCENT' | 'AMOUNT' | '';
  discountValue?: number;
  discountAmount: number;
  tipAmount: number;
  tipPercent?: number;
  total: number;
  paymentMethod: string;
  paymentReference?: string;
  receivedAmount?: number;
  changeAmount?: number;
  createdAt: number;
  createdByName: string;
}

export interface CatalogPayload {
  products: { name: string; price: number; icon: string }[];
  pastaConfig: unknown;
  tables?: TableInfo[];
}

export type LanEvent =
  | { eventId: string; type: 'SNAPSHOT'; payload: { orders: LanOrder[]; tables: unknown[]; catalog?: CatalogPayload; sales?: Sale[] } }
  | { eventId: string; type: 'ORDER_CREATED'; payload: LanOrder }
  | { eventId: string; type: 'KDS_STATUS_CHANGED'; payload: { orderId: string; status: KdsStatus; updatedAt: number } }
  | { eventId: string; type: 'TABLE_CLOSED'; payload: { tableId: string; closedAt: number } }
  | { eventId: string; type: 'TABLE_ACCOUNT_CLOSED'; payload: { tableId: string; orderIds: string[]; closedAt: number; mergedOrderId?: string; removedOrderIds?: string[]; mergedOrder?: LanOrder } }
  | { eventId: string; type: 'SALE_CREATED'; payload: { sale: Sale; orderIds: string[] } }
  | { eventId: string; type: 'CATALOG_UPDATED'; payload: CatalogPayload };

export interface OutboxEntry {
  eventId: string;
  endpoint: string;
  method: 'POST' | 'PATCH';
  body: unknown;
  createdAt: number;
}
