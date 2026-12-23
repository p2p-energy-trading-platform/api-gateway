export const DEFAULT_GRPC_TIMEOUT_MS = 5000;

export const grpcDeadlinesMs = {
  authRegister: 3_000,
  authVerifyEmail: 3_000,
  authResendOtp: 3_000,
  authLogin: 3_000,
  authRefresh: 3_000,
  authLogout: 3_000,
  authGetUser: 3_000,
  authGetProfile: 3_000,
  authUpdateProfile: 3_000,
  authChangePassword: 3_000,
  authRequestEmailChange: 3_000,
  authVerifyEmailChange: 3_000,
  authPasswordReset: 3_000,
  authResetPassword: 3_000,
  authSubmitKyc: 5_000,
  authGetKycSubmission: 3_000,
  authCreateKycUploadUrl: 3_000,
  authKycNicOcr: 35_000,
  authLoginWithGoogle: 8_000,
  iotListHouses: 3_000,
  iotGetHouse: 3_000,
  iotGetLatestReading: 3_000,
  iotGetEnergySeries: 8_000,
  iotGetEnergySummary: 8_000,
  registrationInitiateMeterClaim: 5_000,
  registrationGetStatus: 3_000,
  registrationValidateAssociation: 3_000,
  registrationReverify: 5_000,
  registrationGetByUser: 3_000,
  walletGetWallet: 3_000,
  walletCreateDeposit: 10_000,
  walletGetDeposit: 3_000,
  walletRequestWithdrawal: 3_000,
  walletListWithdrawals: 3_000,
  walletListTransactions: 3_000,
  walletCancelWithdrawal: 3_000,
  // These call Stripe, sometimes twice.
  walletListPaymentMethods: 8_000,
  walletCreateCardSetupSession: 10_000,
  walletRemovePaymentMethod: 10_000,
  walletSetDefaultPaymentMethod: 10_000,
  // Billing verifies the signature and credits the wallet in one transaction.
  walletConfirmDeposit: 10_000,
  notificationList: 3_000,
  notificationUnreadCount: 3_000,
  notificationMarkAsRead: 3_000,
  notificationMarkAllAsRead: 3_000,
  notificationArchive: 3_000,
  notificationUnsubscribe: 3_000,
} as const;

export function getTimeoutOptions(timeoutMs: number = DEFAULT_GRPC_TIMEOUT_MS) {
  return {
    timeoutMs,
  };
}
