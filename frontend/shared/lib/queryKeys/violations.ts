/**
 * Query keys for violation data exposed through the authenticated account.
 *
 * Keep each resource family explicit while sharing the same account-scoped
 * prefix for targeted invalidation.
 */
export const violationQueryKeys = {
  all: ['violations'] as const,
  forUser: (uid: string) => ['violations', uid] as const,
  table: (uid: string) => ['violations', uid, 'table'] as const,
  reviewQueue: (uid: string) => ['violations', uid, 'review-queue'] as const,
  reviewEmployees: (uid: string) => ['violations', uid, 'review-employees'] as const,
  reviewRentalPlates: (uid: string) => ['violations', uid, 'review-rental-plates'] as const,
  rentalCharges: (uid: string) => ['violations', uid, 'rental-charges'] as const,
};
