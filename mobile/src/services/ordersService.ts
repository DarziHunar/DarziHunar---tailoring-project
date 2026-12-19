import { apiRequest } from './api';
import type { Audience } from './stylesService';

export type DeliveryDetails = {
  fullName: string;
  phone: string;
  addressLine1: string;
  addressLine2?: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
};

export type CreateCustomerOrderPayload = {
  schedule?: import('../components/Dispatch').Schedule;
  tailorId: number;
  deliveryDetails: DeliveryDetails;
  items: {
    measurementProfileId?: number;
    garmentType: string;
    audience: Audience;
    fabric: string;
    sizeLabel: string;
    garmentColor?: string;
    designType?: string;
    measurementMethod: 'MANUAL' | 'CAMERA_ASSISTED';
    measurementUnit: 'cm' | 'in';
    measurements: Record<string, number>;
    notes?: string;
    referenceImages?: string[];
    quantity: number;
  }[];
};

export type CustomerOrder = import('../components/Dispatch').DispatchInfo & {
  id: number;
  status: string;
  totalAmount: number;
  createdAt: string;
  deliveryDetails?: DeliveryDetails | null;
  items: {
    id: number;
    garmentType: string;
    audience?: Audience;
    measurements: Record<string, number>;
    fabric?: string | null;
    sizeLabel?: string | null;
    garmentColor?: string;
    designType?: string | null;
    measurementUnit?: string;
    notes?: string | null;
    referenceImages?: string[];
  }[];
  tailor?: { id: number; shopName: string };
};

export const ordersService = {
  create(payload: CreateCustomerOrderPayload, token: string) {
    return apiRequest<CustomerOrder>('/orders', { method: 'POST', token, body: payload });
  },
  list(token: string) {
    return apiRequest<CustomerOrder[]>('/orders', { token });
  },
  pendingPayment(token: string) {
    return apiRequest<CustomerOrder[]>('/orders/pending-payment', { token });
  },
  setQuote(orderId: number, amount: number, token: string) {
    return apiRequest<CustomerOrder>(`/orders/${orderId}/quote`, {
      method: 'PATCH',
      token,
      body: { amount },
    });
  },
};
