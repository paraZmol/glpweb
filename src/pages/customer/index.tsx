import { AppShell } from '@/components/layout/app-shell';
import { RequireAccess } from '@/components/layout/require-access';

export { FocusShell } from '@/components/layout/focus-shell';
export { AccountPage } from './account';
export { AddressesPage } from './addresses';
export { CustomerHomePage } from './home';
export { JoinPage } from './join';
export { JoinShell } from './join-switch';
export { NewDistributorPage } from './new-distributor';
export { OrderDetailPage } from './order-detail';
export { CustomerOrdersPage } from './orders';

export const CustomerGate = () => <RequireAccess gate="customer" />;
export const CustomerShell = () => <AppShell area="customer" />;
