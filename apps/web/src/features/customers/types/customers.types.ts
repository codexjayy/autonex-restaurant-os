export interface CustomerProfileData {
  id: string;
  name: string;
  phone: string;
  visitsCount: number;
  totalSpendPaise: number;
  loyaltyPoints: number;
  lastVisitedAt: string;
}

export interface CustomerMetricsData {
  totalCustomers: number;
  repeatRatePercent: number;
  averageRating: number;
  activeCoupons: number;
}
