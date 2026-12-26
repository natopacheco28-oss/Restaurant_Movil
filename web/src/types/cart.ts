export interface CartModifier { group: string; option: string; priceDelta?: number; }
export interface CartItem {
  name: string;
  price: number; // unit price
  qty: number;
  modifiers?: CartModifier[];
  note?: string;
}