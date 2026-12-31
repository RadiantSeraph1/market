export const NEXT: Record<string, string> = { ready_for_pickup: "Ready to pick up", collected: "Collected", arranged: "Delivery agreed", packed: "Packed and waiting for the rider", dispatched: "On the way to you", delivered: "Delivered" };
/** Opens WhatsApp with the message typed in, ready to send. */
export const chat = (e164: string, message: string) => `https://wa.me/${e164.replace(/\D/g, "")}?text=${encodeURIComponent(message)}`;
