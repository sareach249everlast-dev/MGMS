import type { CurrencyCode, GiftStatus, GiftType, RoleName } from "@wgms/contracts";

export interface SyntheticUserFixture {
  readonly id: string;
  readonly email: string;
  readonly displayName: string;
  readonly role: RoleName;
  readonly assignedEventIds: readonly string[];
}

export interface SyntheticEventFixture {
  readonly id: string;
  readonly ownerId: string;
  readonly title: string;
  readonly timezone: "Asia/Phnom_Penh";
}

export interface SyntheticGuestFixture {
  readonly id: string;
  readonly eventId: string;
  readonly name: string;
}

export interface SyntheticGiftFixture {
  readonly id: string;
  readonly eventId: string;
  readonly guestId: string;
  readonly sessionId: string;
  readonly collectorId: string;
  readonly reference: string;
  readonly type: GiftType;
  readonly status: GiftStatus;
  readonly version: number;
  readonly amount: string | null;
  readonly currency: CurrencyCode | null;
  readonly description: string | null;
  readonly estimateAmount: string | null;
  readonly estimateCurrency: CurrencyCode | null;
}

/**
 * Deterministic synthetic fixtures covering two isolated owners/events and five roles (Plan §6.3).
 * Never contains real guest data or real credentials.
 */
export function createSyntheticWgmsFixtures() {
  const eventAId = "00000000-0000-4000-8000-00000000e001";
  const eventBId = "00000000-0000-4000-8000-00000000e002";

  const ownerAId = "00000000-0000-4000-8000-00000000a001";
  const ownerBId = "00000000-0000-4000-8000-00000000a002";
  const adminAId = "00000000-0000-4000-8000-00000000a003";
  const collectorAId = "00000000-0000-4000-8000-00000000a004";
  const viewerAId = "00000000-0000-4000-8000-00000000a005";
  const platformAdminId = "00000000-0000-4000-8000-00000000a006";

  const sessionAId = "00000000-0000-4000-8000-00000000c001";
  const sessionBId = "00000000-0000-4000-8000-00000000c002";

  const guestA1Id = "00000000-0000-4000-8000-000000009001";
  const guestA2Id = "00000000-0000-4000-8000-000000009002";
  const guestB1Id = "00000000-0000-4000-8000-000000009003";

  const users: readonly SyntheticUserFixture[] = [
    {
      id: ownerAId,
      email: "owner-a@example.test",
      displayName: "Synthetic Owner A",
      role: "OWNER",
      assignedEventIds: [eventAId],
    },
    {
      id: ownerBId,
      email: "owner-b@example.test",
      displayName: "Synthetic Owner B",
      role: "OWNER",
      assignedEventIds: [eventBId],
    },
    {
      id: adminAId,
      email: "event-admin-a@example.test",
      displayName: "Synthetic Event Admin A",
      role: "EVENT_ADMIN",
      assignedEventIds: [eventAId],
    },
    {
      id: collectorAId,
      email: "collector-a@example.test",
      displayName: "Synthetic Collector A",
      role: "COLLECTOR",
      assignedEventIds: [eventAId],
    },
    {
      id: viewerAId,
      email: "viewer-a@example.test",
      displayName: "Synthetic Viewer A",
      role: "VIEWER",
      assignedEventIds: [eventAId],
    },
    {
      id: platformAdminId,
      email: "platform-admin@example.test",
      displayName: "Synthetic Platform Admin",
      role: "PLATFORM_ADMIN",
      assignedEventIds: [],
    },
  ];

  const events: readonly SyntheticEventFixture[] = [
    { id: eventAId, ownerId: ownerAId, title: "Synthetic Wedding A", timezone: "Asia/Phnom_Penh" },
    { id: eventBId, ownerId: ownerBId, title: "Synthetic Wedding B", timezone: "Asia/Phnom_Penh" },
  ];

  const guests: readonly SyntheticGuestFixture[] = [
    { id: guestA1Id, eventId: eventAId, name: "Synthetic Guest A1" },
    { id: guestA2Id, eventId: eventAId, name: "Synthetic Guest A2" },
    { id: guestB1Id, eventId: eventBId, name: "Synthetic Guest B1" },
  ];

  const gifts: readonly SyntheticGiftFixture[] = [
    {
      id: "00000000-0000-4000-8000-00000000f001",
      eventId: eventAId,
      guestId: guestA1Id,
      sessionId: sessionAId,
      collectorId: collectorAId,
      reference: "G-000001",
      type: "CASH",
      status: "VERIFIED",
      version: 1,
      amount: "100.00",
      currency: "USD",
      description: null,
      estimateAmount: null,
      estimateCurrency: null,
    },
    {
      id: "00000000-0000-4000-8000-00000000f002",
      eventId: eventAId,
      guestId: guestA2Id,
      sessionId: sessionAId,
      collectorId: collectorAId,
      reference: "G-000002",
      type: "CASH",
      status: "VERIFIED",
      version: 1,
      amount: "200000",
      currency: "KHR",
      description: null,
      estimateAmount: null,
      estimateCurrency: null,
    },
    {
      id: "00000000-0000-4000-8000-00000000f003",
      eventId: eventAId,
      guestId: guestA1Id,
      sessionId: sessionAId,
      collectorId: collectorAId,
      reference: "G-000003",
      type: "PHYSICAL",
      status: "PENDING",
      version: 1,
      amount: null,
      currency: null,
      description: "Synthetic silver tea set",
      estimateAmount: null,
      estimateCurrency: null,
    },
    {
      id: "00000000-0000-4000-8000-00000000f004",
      eventId: eventBId,
      guestId: guestB1Id,
      sessionId: sessionBId,
      collectorId: ownerBId,
      reference: "G-000001",
      type: "CASH",
      status: "VERIFIED",
      version: 1,
      amount: "50.00",
      currency: "USD",
      description: null,
      estimateAmount: null,
      estimateCurrency: null,
    },
  ];

  return {
    users,
    events,
    sessions: { sessionAId, sessionBId },
    guests,
    gifts,
  };
}
