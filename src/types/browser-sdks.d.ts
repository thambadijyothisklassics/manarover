export {};

declare global {
  interface ManaRoverRazorpaySuccessResponse {
    razorpay_payment_id: string;
    razorpay_order_id: string;
    razorpay_signature: string;
  }

  interface ManaRoverRazorpayFailureResponse {
    error?: {
      description?: string;
      reason?: string;
      code?: string;
    };
  }

  interface ManaRoverRazorpayCheckoutOptions {
    key: string;
    amount: number;
    currency: string;
    name: string;
    description: string;
    order_id: string;
    prefill?: {
      name?: string;
      email?: string;
      contact?: string;
    };
    theme?: {
      color?: string;
    };
    handler: (response: ManaRoverRazorpaySuccessResponse) => void;
    modal?: {
      ondismiss?: () => void;
      escape?: boolean;
      backdropclose?: boolean;
    };
    retry?: {
      enabled: boolean;
      max_count?: number;
    };
    [key: string]: unknown;
  }

  interface ManaRoverRazorpayInstance {
    open: () => void;
    on: (
      event: "payment.failed",
      callback: (response: ManaRoverRazorpayFailureResponse) => void,
    ) => void;
  }

  interface ManaRoverDigiboostOptions {
    gateway: string;
    token: string;
    selector: string;
    style?: Record<string, string>;
    onSuccess?: (data?: Record<string, unknown>) => void;
    onFailure?: (error?: Record<string, unknown>) => void;
  }

  interface Window {
    Razorpay?: new (
      options: ManaRoverRazorpayCheckoutOptions,
    ) => ManaRoverRazorpayInstance;
    DigiboostSdk?: (options: ManaRoverDigiboostOptions) => void;
  }
}
