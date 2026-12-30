// Generate the mock service response from the same pure resolver as the real API.
export async function accountFixture(resolveServerAccountCapabilities) {
  const ownerId = '00000000-0000-4000-8000-000000000001';
  const result = await resolveServerAccountCapabilities({
    actorId: ownerId, ownerId, nowMs: Date.now(),
    repository: { readForActor: async () => ({ access: 'allowed', account: {
      ownerId, planCode: 'team', planSource: 'admin', billingStatus: 'none',
      entitlementStatus: 'active', entitlementEndsAt: null, updatedAt: new Date().toISOString(),
    } }) },
  });
  if (result.outcome !== 'available' || !result.response.capabilities.features.basicAnalytics) {
    throw Error('synthetic_capabilities_unavailable');
  }
  return result.response;
}
