export const ONBOARDING_QUEUE = 'onboarding';
export const ONBOARDING_JOB_WELCOME = 'restaurant-welcome';

export const COMMUNICATION_QUEUE = 'communication';
export const COMMUNICATION_JOB_DISPATCH = 'communication-dispatch';

export interface OnboardingWelcomeJobPayload {
  tenantId: string;
  tenantName: string;
  outletId: string;
  ownerUserId: string;
  ownerEmail: string | null;
}

export interface CommunicationJobPayload {
  logId: string;
  tenantId: string;
  outletId?: string;
  channel: string;
  type: string;
  recipientPhone?: string;
  recipientEmail?: string;
  messageBody: string;
  templateName: string;
  provider: string;
  attemptNumber?: number;
}
