import { Banknote, type LucideProps, Smartphone } from 'lucide-react';
import type { PaymentMethod } from '@/domain/orders/payment';

/** Cash is a bill; Yape and Plin are paid from a phone. */
export function MethodIcon({ method, ...props }: { method: PaymentMethod } & LucideProps) {
  return method === 'cash' ? <Banknote {...props} /> : <Smartphone {...props} />;
}
