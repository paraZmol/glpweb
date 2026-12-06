import { useState } from 'react';
import { useNavigate } from 'react-router';
import type { Product } from '@/domain/catalog/product';
import type { Address, UserProfile } from '@/domain/tenancy/types';
import { rememberOrderDistributor } from '@/features/orders/last-distributor';
import { useOrderForm } from '@/features/orders/use-order-form';
import { customerOrderPath, distributorPath } from '@/lib/routes';
import { DeliverySection } from './delivery-section';
import { OrderLayout, type OrderBase } from './order-layout';
import { SubmitArea } from './submit-area';

type ReadyOrderProps = {
  base: OrderBase;
  uid: string;
  profile: UserProfile | null;
  addresses: readonly Address[];
  reloadAddresses: () => void;
  onCatalogChanged: (products: Product[]) => void;
};

/** The form with everything it needs loaded: choose, confirm who receives, and send. */
export function ReadyOrder({
  base,
  uid,
  profile,
  addresses,
  reloadAddresses,
  onCatalogChanged,
}: ReadyOrderProps) {
  const { distributor, products, cart } = base;
  const navigate = useNavigate();
  const [isAdding, setAdding] = useState(false);
  const form = useOrderForm({
    distributor,
    products,
    cart,
    uid,
    profile,
    addresses,
    onCatalogChanged,
    onPlaced: (orderId) => {
      rememberOrderDistributor(distributor.slug);
      void navigate(customerOrderPath(orderId, distributor.slug), {
        replace: true,
        state: { justPlaced: true },
      });
    },
  });
  return (
    <OrderLayout
      {...base}
      totalCents={form.totalCents}
      minutes={form.minutes}
      delivery={
        <DeliverySection
          form={form}
          uid={uid}
          distributorName={distributor.name}
          addresses={addresses}
          isAdding={isAdding}
          onAdd={() => setAdding(true)}
          onAdded={() => {
            setAdding(false);
            reloadAddresses();
          }}
          onStopAdding={() => setAdding(false)}
          onLeave={() => void navigate(distributorPath(distributor.slug))}
        />
      }
      action={
        <SubmitArea
          form={form}
          slug={distributor.slug}
          distributorName={distributor.name}
          contactPhone={distributor.contactPhone}
          maxCylinders={distributor.maxCylindersPerOrder}
          hasProducts={cart.length > 0}
        />
      }
    />
  );
}
